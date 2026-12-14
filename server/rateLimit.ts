import type { Request, Response } from 'express';
import { Redis } from '@upstash/redis';
import { Ratelimit } from '@upstash/ratelimit';

/**
 * Distributed Production Rate Limiter for JurisConnect via Upstash Redis & @upstash/ratelimit,
 * with seamless in-memory fallback for local development and mock support for automated tests.
 */

export interface RateLimitTierConfig {
  id: 'standard' | 'officer' | 'heavy' | 'evalCatalog' | 'evalRun';
  label: string;
  windowMs: number;
  maxPerUid: number;
  maxPerIp: number;
}

export const AI_RATE_LIMIT_TIERS: Record<RateLimitTierConfig['id'], RateLimitTierConfig> = {
  standard: {
    id: 'standard',
    label: 'Standard AI',
    windowMs: 60_000,
    maxPerUid: 15,
    maxPerIp: 30,
  },
  officer: {
    id: 'officer',
    label: 'Officer AI',
    windowMs: 60_000,
    maxPerUid: 12,
    maxPerIp: 25,
  },
  heavy: {
    id: 'heavy',
    label: 'Heavy Media / OCR AI',
    windowMs: 60_000,
    maxPerUid: 6,
    maxPerIp: 12,
  },
  evalCatalog: {
    id: 'evalCatalog',
    label: 'Evaluation Catalog',
    windowMs: 60_000,
    maxPerUid: 20,
    maxPerIp: 40,
  },
  evalRun: {
    id: 'evalRun',
    label: 'Evaluation Runner',
    windowMs: 300_000,
    maxPerUid: 8,
    maxPerIp: 16,
  },
};

export interface PublicIpRateLimitTierConfig {
  id: 'publicHelpline';
  label: string;
  windowMs: number;
  maxPerIp: number;
}

export const PUBLIC_IP_RATE_LIMIT_TIERS: Record<
  PublicIpRateLimitTierConfig['id'],
  PublicIpRateLimitTierConfig
> = {
  publicHelpline: {
    id: 'publicHelpline',
    label: 'Public 16699 Helpline Preview',
    windowMs: 60_000,
    maxPerIp: 8,
  },
};

export interface BucketCheckResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

// In-Memory Fallback Limiter (for development & offline testing)
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxBuckets: number;
  private opsSinceSweep = 0;

  constructor(maxBuckets = 10_000) {
    this.maxBuckets = maxBuckets;
  }

  private pruneKey(key: string, windowMs: number, now: number): number[] {
    const existing = this.buckets.get(key);
    if (!existing || existing.length === 0) return [];
    const cutoff = now - windowMs;
    const valid = existing.filter((ts) => ts > cutoff);
    if (valid.length === 0) {
      this.buckets.delete(key);
    } else if (valid.length !== existing.length) {
      this.buckets.set(key, valid);
    }
    return valid;
  }

  private maybeSweep(now: number, maxWindowMs: number) {
    this.opsSinceSweep += 1;
    if (this.opsSinceSweep < 200 && this.buckets.size < this.maxBuckets) return;
    this.opsSinceSweep = 0;
    const cutoff = now - maxWindowMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const valid = timestamps.filter((ts) => ts > cutoff);
      if (valid.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, valid);
      }
    }
    while (this.buckets.size > this.maxBuckets) {
      const oldestKey = this.buckets.keys().next().value;
      if (!oldestKey) break;
      this.buckets.delete(oldestKey);
    }
  }

  peek(key: string, maxRequests: number, windowMs: number, now = Date.now()): BucketCheckResult {
    const valid = this.pruneKey(key, windowMs, now);
    if (valid.length >= maxRequests) {
      const oldestTs = valid[0] ?? now;
      const retryMs = Math.max(1000, oldestTs + windowMs - now);
      return {
        allowed: false,
        limit: maxRequests,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryMs / 1000),
      };
    }
    return {
      allowed: true,
      limit: maxRequests,
      remaining: Math.max(0, maxRequests - valid.length),
      retryAfterSeconds: 0,
    };
  }

  consume(key: string, maxRequests: number, windowMs: number, now = Date.now()): BucketCheckResult {
    const status = this.peek(key, maxRequests, windowMs, now);
    if (!status.allowed) return status;

    const existing = this.buckets.get(key) || [];
    existing.push(now);
    this.buckets.set(key, existing);
    this.maybeSweep(now, 300_000);

    return {
      allowed: true,
      limit: maxRequests,
      remaining: Math.max(0, maxRequests - existing.length),
      retryAfterSeconds: 0,
    };
  }

  checkAndConsumePair(
    uidKey: string,
    maxPerUid: number,
    ipKey: string,
    maxPerIp: number,
    windowMs: number,
    now = Date.now()
  ): { ok: true; remainingUid: number } | { ok: false; scope: 'uid' | 'ip'; result: BucketCheckResult } {
    const uidPeek = this.peek(uidKey, maxPerUid, windowMs, now);
    if (!uidPeek.allowed) {
      return { ok: false, scope: 'uid', result: uidPeek };
    }
    const ipPeek = this.peek(ipKey, maxPerIp, windowMs, now);
    if (!ipPeek.allowed) {
      return { ok: false, scope: 'ip', result: ipPeek };
    }

    const uidAfter = this.consume(uidKey, maxPerUid, windowMs, now);
    this.consume(ipKey, maxPerIp, windowMs, now);
    return { ok: true, remainingUid: uidAfter.remaining };
  }

  clear() {
    this.buckets.clear();
  }
}

export const defaultAiRateLimiter = new SlidingWindowRateLimiter();

// Redis Client & Ratelimit Manager Singleton
let redisClientInstance: Redis | null = null;
const ratelimitCache = new Map<string, Ratelimit>();

export interface RedisMockClient {
  eval?: (...args: unknown[]) => Promise<unknown>;
  [key: string]: unknown;
}

let injectedMockRedis: RedisMockClient | null = null;
let injectedMockRatelimit: { limit(key: string): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> } | null = null;

export function setInjectedMockRedisForTest(mock: RedisMockClient | null) {
  injectedMockRedis = mock;
  ratelimitCache.clear();
  redisClientInstance = null;
}

export function setInjectedMockRatelimitForTest(mock: { limit(key: string): Promise<{ success: boolean; limit: number; remaining: number; reset: number }> } | null) {
  injectedMockRatelimit = mock;
}

export function getUpstashRedisClient(): Redis | RedisMockClient {
  if (injectedMockRedis) return injectedMockRedis;
  if (redisClientInstance) return redisClientInstance;

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const isProduction = process.env.NODE_ENV === 'production';

  if (!url || !token) {
    if (isProduction) {
      throw new Error(
        'Production Rate Limiting Error: UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must be configured in production.'
      );
    }
    throw new Error('Upstash Redis not configured (development mode fallback active).');
  }

  redisClientInstance = new Redis({ url, token });
  return redisClientInstance;
}

export function getRatelimitInstance(maxRequests: number, windowMs: number, prefix: string): Ratelimit {
  const cacheKey = `${prefix}:${maxRequests}:${windowMs}`;
  const existing = ratelimitCache.get(cacheKey);
  if (existing) return existing;

  const redis = getUpstashRedisClient();
  const limiter = new Ratelimit({
    redis: redis as unknown as Redis,
    limiter: Ratelimit.slidingWindow(maxRequests, `${windowMs} ms`),
    prefix: `jurisconnect:${prefix}`,
    analytics: false,
  });

  ratelimitCache.set(cacheKey, limiter);
  return limiter;
}

export async function consumeDistributedLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  prefix: string
): Promise<BucketCheckResult> {
  try {
    if (injectedMockRatelimit) {
      const result = await injectedMockRatelimit.limit(key);
      const retryAfterSeconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
      return {
        allowed: result.success,
        limit: result.limit,
        remaining: result.remaining,
        retryAfterSeconds: result.success ? 0 : retryAfterSeconds,
      };
    }

    const ratelimit = getRatelimitInstance(maxRequests, windowMs, prefix);
    const result = await ratelimit.limit(key);
    const retryAfterSeconds = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
    return {
      allowed: result.success,
      limit: result.limit,
      remaining: result.remaining,
      retryAfterSeconds: result.success ? 0 : retryAfterSeconds,
    };
  } catch (err) {
    console.error(`[UpstashRatelimit] Error enforcing distributed limit for key ${key}:`, err);
    // Fail closed on Redis outage for security & protection
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      retryAfterSeconds: 15,
    };
  }
}

export function extractClientIp(req: Request): string {
  const vercelForwarded = req.headers['x-vercel-forwarded-for'];
  if (typeof vercelForwarded === 'string' && vercelForwarded.trim().length > 0) {
    const first = vercelForwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.trim().slice(0, 64);
  }
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export async function enforceAiRateLimitAsync(
  req: Request,
  res: Response,
  uid: string,
  tierId: RateLimitTierConfig['id'],
  fallbackLimiter: SlidingWindowRateLimiter = defaultAiRateLimiter
): Promise<boolean> {
  const tier = AI_RATE_LIMIT_TIERS[tierId];
  const clientIp = extractClientIp(req);
  const uidKey = `uid:${uid}:${tier.id}`;
  const ipKey = `ip:${clientIp}:${tier.id}`;

  let uidRes: BucketCheckResult;
  let ipRes: BucketCheckResult;

  try {
    const redis = getUpstashRedisClient();
    if (!redis) throw new Error('No redis client');

    const [uRes, iRes] = await Promise.all([
      consumeDistributedLimit(uidKey, tier.maxPerUid, tier.windowMs, `ai:uid:${tier.id}`),
      consumeDistributedLimit(ipKey, tier.maxPerIp, tier.windowMs, `ai:ip:${tier.id}`),
    ]);
    uidRes = uRes;
    ipRes = iRes;
  } catch {
    // Development fallback to in-memory limiter when Redis is unconfigured
    const outcome = fallbackLimiter.checkAndConsumePair(
      uidKey,
      tier.maxPerUid,
      ipKey,
      tier.maxPerIp,
      tier.windowMs
    );
    if (!outcome.ok) {
      const retryAfter = String(outcome.result.retryAfterSeconds);
      res.setHeader('Retry-After', retryAfter);
      res.setHeader('X-RateLimit-Limit', String(outcome.result.limit));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: `Too many ${tier.label} requests. Please wait ${retryAfter} seconds before trying again.`,
        code: 'RATE_LIMIT_EXCEEDED',
        scope: outcome.scope,
        retryAfterSeconds: outcome.result.retryAfterSeconds,
      });
      return false;
    }
    res.setHeader('X-RateLimit-Limit', String(tier.maxPerUid));
    res.setHeader('X-RateLimit-Remaining', String(outcome.remainingUid));
    return true;
  }

  if (!uidRes.allowed) {
    const retryAfter = String(uidRes.retryAfterSeconds);
    res.setHeader('Retry-After', retryAfter);
    res.setHeader('X-RateLimit-Limit', String(uidRes.limit));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.status(429).json({
      error: `Too many ${tier.label} requests. Please wait ${retryAfter} seconds before trying again.`,
      code: 'RATE_LIMIT_EXCEEDED',
      scope: 'uid',
      retryAfterSeconds: uidRes.retryAfterSeconds,
    });
    return false;
  }

  if (!ipRes.allowed) {
    const retryAfter = String(ipRes.retryAfterSeconds);
    res.setHeader('Retry-After', retryAfter);
    res.setHeader('X-RateLimit-Limit', String(ipRes.limit));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.status(429).json({
      error: `Too many ${tier.label} requests. Please wait ${retryAfter} seconds before trying again.`,
      code: 'RATE_LIMIT_EXCEEDED',
      scope: 'ip',
      retryAfterSeconds: ipRes.retryAfterSeconds,
    });
    return false;
  }

  res.setHeader('X-RateLimit-Limit', String(tier.maxPerUid));
  res.setHeader('X-RateLimit-Remaining', String(uidRes.remaining));
  return true;
}

// Synchronous wrapper for backwards compatibility with existing call sites if needed
export function enforceAiRateLimit(
  req: Request,
  res: Response,
  uid: string,
  tierId: RateLimitTierConfig['id'],
  limiter: SlidingWindowRateLimiter = defaultAiRateLimiter
): boolean {
  // If Redis is configured, we can also check synchronously via fallback or run async.
  // To keep express middleware synchronous where expected, if Redis is configured we check if we can run sync or fallback.
  // Actually, let's update express routes to support async rate limiting or invoke async.
  // Let's provide a sync fallback that uses fallbackLimiter when called synchronously.
  const tier = AI_RATE_LIMIT_TIERS[tierId];
  const clientIp = extractClientIp(req);
  const uidKey = `uid:${uid}:${tier.id}`;
  const ipKey = `ip:${clientIp}:${tier.id}`;

  const outcome = limiter.checkAndConsumePair(
    uidKey,
    tier.maxPerUid,
    ipKey,
    tier.maxPerIp,
    tier.windowMs
  );

  if (!outcome.ok) {
    const retryAfter = String(outcome.result.retryAfterSeconds);
    res.setHeader('Retry-After', retryAfter);
    res.setHeader('X-RateLimit-Limit', String(outcome.result.limit));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.status(429).json({
      error: `Too many ${tier.label} requests. Please wait ${retryAfter} seconds before trying again.`,
      code: 'RATE_LIMIT_EXCEEDED',
      scope: outcome.scope,
      retryAfterSeconds: outcome.result.retryAfterSeconds,
    });
    return false;
  }

  res.setHeader('X-RateLimit-Limit', String(tier.maxPerUid));
  res.setHeader('X-RateLimit-Remaining', String(outcome.remainingUid));
  return true;
}

export async function enforcePublicIpRateLimitAsync(
  req: Request,
  res: Response,
  tierId: PublicIpRateLimitTierConfig['id'] = 'publicHelpline',
  fallbackLimiter: SlidingWindowRateLimiter = defaultAiRateLimiter
): Promise<boolean> {
  const tier = PUBLIC_IP_RATE_LIMIT_TIERS[tierId];
  const clientIp = extractClientIp(req);
  const ipKey = `public-ip:${clientIp}:${tier.id}`;

  let outcome: BucketCheckResult;
  try {
    const redis = getUpstashRedisClient();
    if (!redis) throw new Error('No redis client');
    outcome = await consumeDistributedLimit(ipKey, tier.maxPerIp, tier.windowMs, `public:${tier.id}`);
  } catch {
    outcome = fallbackLimiter.consume(ipKey, tier.maxPerIp, tier.windowMs);
  }

  if (!outcome.allowed) {
    const retryAfter = String(outcome.retryAfterSeconds);
    res.setHeader('Retry-After', retryAfter);
    res.setHeader('X-RateLimit-Limit', String(outcome.limit));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.status(429).json({
      error: `Too many ${tier.label} requests from this network address. Please wait ${retryAfter} seconds before trying again.`,
      code: 'RATE_LIMIT_EXCEEDED',
      scope: 'ip',
      retryAfterSeconds: outcome.retryAfterSeconds,
    });
    return false;
  }

  res.setHeader('X-RateLimit-Limit', String(tier.maxPerIp));
  res.setHeader('X-RateLimit-Remaining', String(outcome.remaining));
  return true;
}

export function enforcePublicIpRateLimit(
  req: Request,
  res: Response,
  tierId: PublicIpRateLimitTierConfig['id'] = 'publicHelpline',
  limiter: SlidingWindowRateLimiter = defaultAiRateLimiter
): boolean {
  const tier = PUBLIC_IP_RATE_LIMIT_TIERS[tierId];
  const clientIp = extractClientIp(req);
  const ipKey = `public-ip:${clientIp}:${tier.id}`;
  const outcome = limiter.consume(ipKey, tier.maxPerIp, tier.windowMs);

  if (!outcome.allowed) {
    const retryAfter = String(outcome.retryAfterSeconds);
    res.setHeader('Retry-After', retryAfter);
    res.setHeader('X-RateLimit-Limit', String(outcome.limit));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.status(429).json({
      error: `Too many ${tier.label} requests from this network address. Please wait ${retryAfter} seconds before trying again.`,
      code: 'RATE_LIMIT_EXCEEDED',
      scope: 'ip',
      retryAfterSeconds: outcome.retryAfterSeconds,
    });
    return false;
  }

  res.setHeader('X-RateLimit-Limit', String(tier.maxPerIp));
  res.setHeader('X-RateLimit-Remaining', String(outcome.remaining));
  return true;
}

const activeEvalRuns = new Set<string>();

export function acquireEvalConcurrencyLock(uid: string): boolean {
  if (activeEvalRuns.has(uid)) return false;
  activeEvalRuns.add(uid);
  return true;
}

export function releaseEvalConcurrencyLock(uid: string): void {
  activeEvalRuns.delete(uid);
}

export function validateAllowedBodyKeys(
  body: unknown,
  allowedKeys: readonly string[]
): { ok: true; obj: Record<string, unknown> } | { ok: false; error: string } {
  if (body === undefined || body === null) {
    return { ok: true, obj: {} };
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = body as Record<string, unknown>;
  const allowedSet = new Set(allowedKeys);
  const unexpected = Object.keys(obj).filter((k) => !allowedSet.has(k));
  if (unexpected.length > 0) {
    return {
      ok: false,
      error: `Unexpected request field(s): ${unexpected.slice(0, 6).join(', ')}.`,
    };
  }
  return { ok: true, obj };
}

export function validateLanguageField(val: unknown): { ok: true; value: 'en' | 'bn' | undefined } | { ok: false; error: string } {
  if (val === undefined) return { ok: true, value: undefined };
  if (val === 'en' || val === 'bn') return { ok: true, value: val };
  return { ok: false, error: 'language must be either "en" or "bn".' };
}

export function validateOptionalStringField(
  val: unknown,
  label: string,
  maxLen: number
): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (val === undefined || val === null) return { ok: true, value: undefined };
  if (typeof val !== 'string') {
    return { ok: false, error: `${label} must be a string.` };
  }
  if (val.length > maxLen) {
    return { ok: false, error: `${label} exceeds the maximum allowed length (${maxLen} characters).` };
  }
  return { ok: true, value: val };
}
