import { GoogleGenAI, ThinkingLevel, type GenerateContentParameters } from '@google/genai';
import { AiResponseValidationError } from '../src/lib/aiValidation.js';

export const GEMINI_MODEL_CASCADE_DEFAULTS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
] as const;

export const DEFAULT_TOTAL_DEADLINE_MS = 35_000;
export const MAX_RETRY_AFTER_MS = 3_000;
export const MAX_TOTAL_ATTEMPTS = 4;

const DEPRECATED_MODEL_PATTERNS = [
  /^models\/gemini-1\.5-/i,
  /^gemini-1\.5-/i,
  /^models\/gemini-2\.0-/i,
  /^gemini-2\.0-/i,
  /^models\/gemini-pro$/i,
  /^gemini-pro$/i,
];

const VALID_MODEL_NAME_REGEX = /^[a-zA-Z0-9._:-]{3,80}$/;

export type GeminiTierName = 'primary' | 'secondary' | 'tertiary';

export interface GeminiTierConfig {
  tier: GeminiTierName;
  model: string;
  timeoutMs: number;
  useLowThinking: boolean;
}

export interface GeminiServerConfigReport {
  valid: boolean;
  apiKeyConfigured: boolean;
  cascade: GeminiTierConfig[];
  issues: string[];
}

export type GeminiErrorCategory =
  | 'ok'
  | 'config'
  | 'model_not_found'
  | 'rate_limit'
  | 'timeout'
  | 'transient_upstream'
  | 'bad_request'
  | 'auth_or_config'
  | 'safety_block'
  | 'unknown';

export interface GeminiErrorClassification {
  recoverable: boolean;
  immediateFallback: boolean;
  allowBoundedRetry: boolean;
  httpStatus?: number;
  statusCode: 400 | 422 | 429 | 502 | 503 | 504;
  code: string;
  retryable: boolean;
  category: GeminiErrorCategory;
  delayMs: number;
  safeMessage: string;
}

export class GeminiServiceError extends Error {
  statusCode: 400 | 422 | 429 | 502 | 503 | 504;
  code: string;
  retryable: boolean;
  category: GeminiErrorCategory;

  constructor(
    message: string,
    statusCode: 400 | 422 | 429 | 502 | 503 | 504 = 503,
    code = 'AI_SERVICE_UNAVAILABLE',
    retryable = true,
    category: GeminiErrorCategory = 'transient_upstream'
  ) {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.retryable = retryable;
    this.category = category;
  }
}

export interface GeminiClientLike {
  models: {
    generateContent: (params: GenerateContentParameters) => Promise<{
      text?: string;
      candidates?: Array<{ finishReason?: string }>;
      promptFeedback?: { blockReason?: string };
    }>;
  };
}

export function isDeprecatedGeminiModel(modelId: string): boolean {
  const trimmed = modelId.trim();
  return DEPRECATED_MODEL_PATTERNS.some((re) => re.test(trimmed));
}

export function validateGeminiServerConfig(
  env: Record<string, string | undefined> = process.env
): GeminiServerConfigReport {
  const issues: string[] = [];
  const apiKeyConfigured = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY.trim().length > 0);
  if (!apiKeyConfigured) {
    issues.push('GEMINI_API_KEY is not configured.');
  }

  const overrides: Array<{ tier: GeminiTierName; envKey: string; defaultModel: string; timeoutMs: number }> = [
    {
      tier: 'primary',
      envKey: 'GEMINI_PRIMARY_MODEL',
      defaultModel: GEMINI_MODEL_CASCADE_DEFAULTS[0],
      timeoutMs: 12_000,
    },
    {
      tier: 'secondary',
      envKey: 'GEMINI_SECONDARY_MODEL',
      defaultModel: GEMINI_MODEL_CASCADE_DEFAULTS[1],
      timeoutMs: 15_000,
    },
    {
      tier: 'tertiary',
      envKey: 'GEMINI_TERTIARY_MODEL',
      defaultModel: GEMINI_MODEL_CASCADE_DEFAULTS[2],
      timeoutMs: 18_000,
    },
  ];

  const seen = new Set<string>();
  const cascade: GeminiTierConfig[] = [];

  for (const spec of overrides) {
    const rawOverride = env[spec.envKey]?.trim();
    let chosen = spec.defaultModel;
    if (rawOverride) {
      if (!VALID_MODEL_NAME_REGEX.test(rawOverride)) {
        issues.push(`${spec.envKey} contains an invalid model identifier; using default.`);
      } else if (isDeprecatedGeminiModel(rawOverride)) {
        issues.push(`${spec.envKey} references a deprecated model; using default.`);
      } else {
        chosen = rawOverride;
      }
    }

    if (!seen.has(chosen)) {
      seen.add(chosen);
      cascade.push({
        tier: spec.tier,
        model: chosen,
        timeoutMs: spec.timeoutMs,
        useLowThinking: /^gemini-4-/i.test(chosen),
      });
    }
  }

  return {
    valid: apiKeyConfigured && cascade.length > 0 && issues.length === 0,
    apiKeyConfigured,
    cascade,
    issues,
  };
}

export function getGeminiModelCascade(
  env: Record<string, string | undefined> = process.env
): GeminiTierConfig[] {
  return validateGeminiServerConfig(env).cascade;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'AI assistance is temporarily unavailable because the server AI service is not configured.',
      503,
      'AI_CONFIG_UNAVAILABLE',
      false,
      'config'
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractNumericHttpStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const e = error as Record<string, unknown>;
  for (const key of ['status', 'statusCode', 'httpStatus']) {
    const v = e[key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 100 && v <= 599) {
      return v;
    }
  }
  if (e.cause && typeof e.cause === 'object') {
    const nested = extractNumericHttpStatus(e.cause);
    if (nested) return nested;
  }
  const msg = typeof e.message === 'string' ? e.message : '';
  if (msg.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(msg) as { error?: { code?: unknown; status?: unknown } };
      if (typeof parsed?.error?.code === 'number') {
        return parsed.error.code;
      }
    } catch {
      // ignore non-JSON
    }
  }
  const codeMatch = msg.match(/"code"\s*:\s*(\d{3})/);
  if (codeMatch?.[1]) {
    const parsedNum = Number(codeMatch[1]);
    if (parsedNum >= 100 && parsedNum <= 599) return parsedNum;
  }
  return undefined;
}

function extractRetryAfterMs(error: unknown, maxRetryAfterMs: number): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const e = error as Record<string, unknown>;

  let rawHeader: string | null | undefined;
  if (e.headers && typeof (e.headers as Headers).get === 'function') {
    rawHeader = (e.headers as Headers).get('retry-after');
  } else if (e.headers && typeof e.headers === 'object') {
    const h = e.headers as Record<string, unknown>;
    for (const [k, v] of Object.entries(h)) {
      if (k.toLowerCase() === 'retry-after' && typeof v === 'string') {
        rawHeader = v;
        break;
      }
    }
  }
  if (!rawHeader && typeof e.retryAfterSeconds === 'number' && Number.isFinite(e.retryAfterSeconds)) {
    rawHeader = String(e.retryAfterSeconds);
  }
  if (!rawHeader && typeof e.retryAfter === 'string') {
    rawHeader = e.retryAfter;
  }

  if (rawHeader) {
    const numSeconds = Number(rawHeader.trim());
    if (Number.isFinite(numSeconds) && numSeconds >= 0) {
      return Math.min(Math.round(numSeconds * 1000), maxRetryAfterMs);
    }
    const targetDate = Date.parse(rawHeader.trim());
    if (Number.isFinite(targetDate)) {
      const deltaMs = Math.max(0, targetDate - Date.now());
      return Math.min(deltaMs, maxRetryAfterMs);
    }
  }

  const msg = typeof e.message === 'string' ? e.message : '';
  const match = msg.match(/retry[- ]?(?:after|in)\s*:?\s*(\d+(?:\.\d+)?)\s*s?/i);
  if (match?.[1]) {
    const sec = Number(match[1]);
    if (Number.isFinite(sec) && sec >= 0) {
      return Math.min(Math.round(sec * 1000), maxRetryAfterMs);
    }
  }
  return undefined;
}

const BLOCK_FINISH_REASONS = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'RECITATION',
  'BLOCKLIST',
  'SPII',
  'IMAGE_SAFETY',
]);

/**
 * Classifies ONLY Gemini generateContent upstream errors.
 * Explicitly distinguishes recoverable model unavailability (404/NOT_FOUND),
 * transient rate-limit/5xx/timeout errors from non-recoverable client/auth/safety errors.
 */
export function classifyGeminiError(
  error: unknown,
  maxRetryAfterMs = MAX_RETRY_AFTER_MS
): GeminiErrorClassification {
  const errName = error instanceof Error ? error.name : '';
  const rawMsg = error instanceof Error ? error.message : String(error || '');
  const lowerMsg = rawMsg.toLowerCase();
  const status = extractNumericHttpStatus(error);
  const retryAfterMs = extractRetryAfterMs(error, maxRetryAfterMs);

  // 1. Safety / policy blocks -> Non-recoverable (422), NEVER fall back
  if (
    (error instanceof GeminiServiceError && error.category === 'safety_block') ||
    lowerMsg.includes('prohibited_content') ||
    lowerMsg.includes('safety') && lowerMsg.includes('block') ||
    lowerMsg.includes('recitation') ||
    lowerMsg.includes('blocklist')
  ) {
    return {
      recoverable: false,
      immediateFallback: false,
      allowBoundedRetry: false,
      httpStatus: status,
      statusCode: 422,
      code: 'AI_SAFETY_BLOCKED',
      retryable: false,
      category: 'safety_block',
      delayMs: 0,
      safeMessage:
        'This request could not be processed due to safety guidelines. Please review your wording and try again with factual intake details.',
    };
  }

  // 2. Auth / API key / billing / permission errors -> Non-recoverable (503 safe client error), NEVER fall back
  if (
    status === 401 ||
    status === 403 ||
    lowerMsg.includes('unauthenticated') ||
    lowerMsg.includes('permission_denied') ||
    lowerMsg.includes('api_key_invalid') ||
    lowerMsg.includes('api key not valid') ||
    lowerMsg.includes('invalid api key') ||
    lowerMsg.includes('api key expired') ||
    lowerMsg.includes('api_key_expired') ||
    lowerMsg.includes('api_key_service_blocked') ||
    lowerMsg.includes('api_key_http_referrer_blocked') ||
    lowerMsg.includes('api_key_ip_address_blocked') ||
    lowerMsg.includes('api_key_android_app_blocked') ||
    lowerMsg.includes('api_key_ios_app_blocked') ||
    lowerMsg.includes('consumer_invalid') ||
    lowerMsg.includes('billing')
  ) {
    const isExpiredOrRestricted =
      lowerMsg.includes('expired') ||
      lowerMsg.includes('blocked') ||
      lowerMsg.includes('referrer') ||
      lowerMsg.includes('billing');
    return {
      recoverable: false,
      immediateFallback: false,
      allowBoundedRetry: false,
      httpStatus: status,
      statusCode: 503,
      code: 'AI_CONFIG_UNAVAILABLE',
      retryable: false,
      category: 'auth_or_config',
      delayMs: 0,
      safeMessage: isExpiredOrRestricted
        ? 'AI assistance is temporarily unavailable because the server API key is expired, restricted, or lacks billing access.'
        : 'AI assistance is temporarily unavailable due to a service configuration issue.',
    };
  }

  // 2b. Region / location precondition errors -> Non-recoverable (503 clear message)
  if (lowerMsg.includes('user location is not supported')) {
    return {
      recoverable: false,
      immediateFallback: false,
      allowBoundedRetry: false,
      httpStatus: status,
      statusCode: 503,
      code: 'AI_REGION_UNSUPPORTED',
      retryable: false,
      category: 'auth_or_config',
      delayMs: 0,
      safeMessage: 'AI assistance is unavailable from the current deployment region.',
    };
  }

  // 2c. Model-specific 400 incompatibilities (e.g. thinkingConfig/thinkingLevel or unsupported tier feature) -> Fallback to next tier
  if (
    (status === 400 || lowerMsg.includes('invalid_argument')) &&
    (lowerMsg.includes('thinking') ||
      lowerMsg.includes('unknown name') ||
      lowerMsg.includes('not supported') ||
      lowerMsg.includes('unsupported') ||
      lowerMsg.includes('is not available') ||
      lowerMsg.includes('not enabled for'))
  ) {
    return {
      recoverable: true,
      immediateFallback: true,
      allowBoundedRetry: false,
      httpStatus: 400,
      statusCode: 503,
      code: 'AI_MODEL_INCOMPATIBLE',
      retryable: true,
      category: 'model_not_found',
      delayMs: 0,
      safeMessage: 'AI assistance is temporarily unavailable. Your form details are preserved; please try again shortly.',
    };
  }

  // 3. Bad request / invalid argument / schema mismatch -> Non-recoverable (400), NEVER fall back
  if (
    status === 400 ||
    lowerMsg.includes('invalid_argument') ||
    lowerMsg.includes('failed_precondition')
  ) {
    let scrubbedDetail = '';
    try {
      const parsed = rawMsg.trim().startsWith('{')
        ? (JSON.parse(rawMsg) as { error?: { message?: string } })
        : null;
      const inner = typeof parsed?.error?.message === 'string' ? parsed.error.message : rawMsg;
      scrubbedDetail = scrubSensitiveAiInternals(inner).replace(/\s+/g, ' ').slice(0, 140);
    } catch {
      scrubbedDetail = scrubSensitiveAiInternals(rawMsg).replace(/\s+/g, ' ').slice(0, 140);
    }
    return {
      recoverable: false,
      immediateFallback: false,
      allowBoundedRetry: false,
      httpStatus: 400,
      statusCode: 400,
      code: 'AI_INVALID_REQUEST',
      retryable: false,
      category: 'bad_request',
      delayMs: 0,
      safeMessage: scrubbedDetail
        ? `The submitted intake payload could not be processed (${scrubbedDetail}). Please review the input fields and try again.`
        : 'The submitted intake payload could not be processed. Please review the input fields and try again.',
    };
  }

  // 4. Gemini Model 404 / NOT_FOUND -> Recoverable immediately (0ms delay), cascade to next tier
  if (
    status === 404 ||
    lowerMsg.includes('not_found') ||
    (lowerMsg.includes('model') && lowerMsg.includes('not found')) ||
    lowerMsg.includes('is not supported for generatecontent')
  ) {
    return {
      recoverable: true,
      immediateFallback: true,
      allowBoundedRetry: false,
      httpStatus: 404,
      statusCode: 503,
      code: 'AI_MODEL_NOT_FOUND',
      retryable: true,
      category: 'model_not_found',
      delayMs: 0,
      safeMessage: 'AI assistance is temporarily unavailable. Your form details are preserved; please try again shortly.',
    };
  }

  // 5. Rate limit / Quota exhausted (429 / RESOURCE_EXHAUSTED) -> Recoverable with bounded Retry-After
  if (
    status === 429 ||
    lowerMsg.includes('resource_exhausted') ||
    lowerMsg.includes('quota') ||
    lowerMsg.includes('rate limit')
  ) {
    return {
      recoverable: true,
      immediateFallback: false,
      allowBoundedRetry: true,
      httpStatus: 429,
      statusCode: 429,
      code: 'AI_QUOTA_EXCEEDED',
      retryable: true,
      category: 'rate_limit',
      delayMs: retryAfterMs !== undefined ? Math.min(retryAfterMs, maxRetryAfterMs) : Math.min(250, maxRetryAfterMs),
      safeMessage: 'AI service demand is high right now. Please wait a moment and try again.',
    };
  }

  // 6. Timeouts / Aborted -> Recoverable immediately (0ms delay), cascade to next tier
  if (
    status === 504 ||
    errName === 'AbortError' ||
    errName === 'TimeoutError' ||
    lowerMsg.includes('deadline_exceeded') ||
    lowerMsg.includes('etimedout') ||
    lowerMsg.includes('timed out') ||
    lowerMsg.includes('timeout') ||
    lowerMsg.includes('aborted')
  ) {
    return {
      recoverable: true,
      immediateFallback: true,
      allowBoundedRetry: false,
      httpStatus: status ?? 504,
      statusCode: 504,
      code: 'AI_TIMEOUT',
      retryable: true,
      category: 'timeout',
      delayMs: 0,
      safeMessage: 'AI processing took too long to respond. Your input has been preserved; please try again.',
    };
  }

  // 7. Transient 5xx or network connection errors -> Recoverable with bounded backoff
  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    lowerMsg.includes('unavailable') ||
    lowerMsg.includes('high demand') ||
    lowerMsg.includes('overloaded') ||
    lowerMsg.includes('internal') ||
    lowerMsg.includes('fetch failed') ||
    lowerMsg.includes('econnreset') ||
    lowerMsg.includes('econnrefused') ||
    lowerMsg.includes('enotfound') ||
    lowerMsg.includes('eai_again') ||
    lowerMsg.includes('network')
  ) {
    return {
      recoverable: true,
      immediateFallback: true,
      allowBoundedRetry: false,
      httpStatus: status ?? 503,
      statusCode: 503,
      code: 'AI_UPSTREAM_UNAVAILABLE',
      retryable: true,
      category: 'transient_upstream',
      delayMs: retryAfterMs !== undefined ? Math.min(retryAfterMs, maxRetryAfterMs) : Math.min(200, maxRetryAfterMs),
      safeMessage: 'AI service is temporarily unavailable. Your work is saved in the form; please try again shortly.',
    };
  }

  // Default unknown upstream error: non-recoverable fail-safe
  return {
    recoverable: false,
    immediateFallback: false,
    allowBoundedRetry: false,
    httpStatus: status,
    statusCode: 502,
    code: 'AI_UPSTREAM_ERROR',
    retryable: false,
    category: 'unknown',
    delayMs: 0,
    safeMessage: 'AI processing could not be completed. Please review your details or submit directly.',
  };
}

function buildTierRequestConfig(
  baseConfig: GenerateContentParameters['config'],
  tier: GeminiTierConfig,
  effectiveTimeoutMs: number,
  callerSignal?: AbortSignal
): GenerateContentParameters['config'] {
  const tierConfig: Record<string, unknown> = baseConfig ? { ...baseConfig } : {};

  if (tier.model.startsWith('gemini-4-') || tier.useLowThinking) {
    // Gemini 4 requirement: NEVER send sampling overrides or thinkingBudget; use ThinkingLevel.LOW
    delete tierConfig.temperature;
    delete tierConfig.topP;
    delete tierConfig.topK;
    delete tierConfig.candidateCount;
    tierConfig.thinkingConfig = {
      thinkingLevel: ThinkingLevel.LOW,
    };
  } else {
    delete tierConfig.thinkingConfig;
  }

  const existingHttpOpts = (tierConfig.httpOptions || {}) as Record<string, unknown>;
  const existingHeaders = (existingHttpOpts.headers || {}) as Record<string, string>;

  const timeoutSignal =
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(effectiveTimeoutMs)
      : undefined;

  let combinedSignal = timeoutSignal;
  if (callerSignal && timeoutSignal && typeof (AbortSignal as { any?: unknown }).any === 'function') {
    combinedSignal = (AbortSignal as unknown as { any: (signals: AbortSignal[]) => AbortSignal }).any([
      callerSignal,
      timeoutSignal,
    ]);
  } else if (callerSignal) {
    combinedSignal = callerSignal;
  }

  tierConfig.abortSignal = combinedSignal;
  tierConfig.httpOptions = {
    ...existingHttpOpts,
    headers: {
      'User-Agent': 'aistudio-build',
      ...existingHeaders,
    },
    timeout: effectiveTimeoutMs,
    retryOptions: { attempts: 1 },
  };

  return tierConfig as GenerateContentParameters['config'];
}

export interface GenerateWithFallbackOptions {
  endpointName?: string;
  cascade?: GeminiTierConfig[];
  totalDeadlineMs?: number;
  maxRetryAfterMs?: number;
  maxTotalAttempts?: number;
  abortSignal?: AbortSignal;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => number;
  logger?: (line: string) => void;
}

export interface GenerateWithFallbackResult {
  response: {
    text?: string;
    candidates?: Array<{ finishReason?: string }>;
    promptFeedback?: { blockReason?: string };
  };
  modelUsed: string;
  tierUsed: GeminiTierName;
  fallbackTriggered: boolean;
  attemptsUsed: number;
  totalDelayMs: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function generateWithFallback(
  ai: GeminiClientLike,
  request: Omit<GenerateContentParameters, 'model'>,
  options: GenerateWithFallbackOptions = {}
): Promise<GenerateWithFallbackResult> {
  const cascade = options.cascade && options.cascade.length > 0 ? options.cascade : getGeminiModelCascade();
  const totalDeadlineMs = options.totalDeadlineMs ?? DEFAULT_TOTAL_DEADLINE_MS;
  const maxRetryAfterMs = options.maxRetryAfterMs ?? MAX_RETRY_AFTER_MS;
  const maxTotalAttempts = options.maxTotalAttempts ?? MAX_TOTAL_ATTEMPTS;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const nowFn = options.nowFn ?? Date.now;
  const logger = options.logger ?? ((line: string) => console.warn(line));
  const endpoint = options.endpointName || 'gemini';

  const startedAt = nowFn();
  let attemptsUsed = 0;
  let totalDelayMs = 0;
  let lastClassification: GeminiErrorClassification | null = null;
  let rateLimitRetryUsed = false;

  for (let i = 0; i < cascade.length; i++) {
    const tier = cascade[i];
    let trySameTierAgain = true;

    while (trySameTierAgain) {
      trySameTierAgain = false;

      if (attemptsUsed >= maxTotalAttempts) {
        break;
      }

      const elapsedMs = nowFn() - startedAt;
      const remainingMs = totalDeadlineMs - elapsedMs;
      if (remainingMs <= 300) {
        throw new GeminiServiceError(
          'AI processing exceeded its request time budget. Your input has been preserved; please try again.',
          504,
          'AI_DEADLINE_EXCEEDED',
          true,
          'timeout'
        );
      }

      const effectiveTimeoutMs = Math.max(10_000, Math.min(tier.timeoutMs, remainingMs));
      const tierConfig = buildTierRequestConfig(
        request.config,
        tier,
        effectiveTimeoutMs,
        options.abortSignal
      );

      attemptsUsed += 1;

      try {
        const response = await ai.models.generateContent({
          ...request,
          model: tier.model,
          config: tierConfig,
        });

        const blockReason = response?.promptFeedback?.blockReason;
        const finishReason = response?.candidates?.[0]?.finishReason;
        if (blockReason || (finishReason && BLOCK_FINISH_REASONS.has(finishReason))) {
          logger(
            `[GeminiFallback] endpoint=${endpoint} tier=${tier.tier} model=${tier.model} attempt=${attemptsUsed} status=422 category=safety_block recoverable=false`
          );
          throw new GeminiServiceError(
            'This intake text triggered a safety filter and could not be processed automatically. Please review wording or submit for human DLAO review.',
            422,
            'AI_SAFETY_BLOCKED',
            false,
            'safety_block'
          );
        }

        if (i > 0 || attemptsUsed > 1) {
          logger(
            `[GeminiFallback] endpoint=${endpoint} outcome=recovered tier=${tier.tier} model=${tier.model} attempts=${attemptsUsed} totalDelayMs=${totalDelayMs}`
          );
        }

        return {
          response,
          modelUsed: tier.model,
          tierUsed: tier.tier,
          fallbackTriggered: i > 0,
          attemptsUsed,
          totalDelayMs,
        };
      } catch (err) {
        if (err instanceof GeminiServiceError && !err.retryable) {
          throw err;
        }

        const classification = classifyGeminiError(err, maxRetryAfterMs);
        lastClassification = classification;

        const rawErrMsg = err instanceof Error ? err.message : String(err || '');
        const safeErrReason = scrubSensitiveAiInternals(rawErrMsg).replace(/\s+/g, ' ').slice(0, 220);
        logger(
          `[GeminiFallback] endpoint=${endpoint} tier=${tier.tier} model=${tier.model} attempt=${attemptsUsed} status=${classification.httpStatus ?? 'none'} category=${classification.category} recoverable=${classification.recoverable} reason=${safeErrReason}`
        );

        if (!classification.recoverable) {
          throw new GeminiServiceError(
            classification.safeMessage,
            classification.statusCode,
            classification.code,
            false,
            classification.category
          );
        }

        const hasMoreAttempts = attemptsUsed < maxTotalAttempts;
        const hasMoreTiers = i < cascade.length - 1;
        if (!hasMoreAttempts || (!hasMoreTiers && !(classification.allowBoundedRetry && !rateLimitRetryUsed))) {
          break;
        }

        const remainingAfterCall = totalDeadlineMs - (nowFn() - startedAt);
        const boundedDelay = Math.min(
          classification.delayMs,
          maxRetryAfterMs,
          Math.max(0, remainingAfterCall - 1000)
        );

        if (boundedDelay > 0) {
          await sleepFn(boundedDelay);
          totalDelayMs += boundedDelay;
        } else if (classification.delayMs > 0 && remainingAfterCall <= 1000) {
          throw new GeminiServiceError(
            'AI processing exceeded its request time budget. Please try again shortly.',
            504,
            'AI_DEADLINE_EXCEEDED',
            true,
            'timeout'
          );
        }

        // Single bounded same-tier retry only for 429 when budget permits; 404/timeout/5xx fall back to next tier immediately
        if (classification.allowBoundedRetry && !rateLimitRetryUsed && hasMoreAttempts && !hasMoreTiers) {
          rateLimitRetryUsed = true;
          trySameTierAgain = true;
        }
      }
    }
  }

  const finalStatus =
    lastClassification?.category === 'rate_limit'
      ? 429
      : lastClassification?.category === 'timeout'
        ? 504
        : 503;

  throw new GeminiServiceError(
    lastClassification?.safeMessage ||
      'AI assistance is temporarily unavailable across all model tiers. Your form data has been preserved.',
    finalStatus,
    lastClassification?.code || 'AI_ALL_TIERS_FAILED',
    true,
    lastClassification?.category || 'transient_upstream'
  );
}

export function scrubSensitiveAiInternals(message: string): string {
  return message
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted-key]')
    .replace(/models\/gemini-[a-zA-Z0-9._-]+/gi, 'AI model')
    .replace(/gemini-[0-9]+(?:\.[0-9]+)?-[a-zA-Z0-9._-]+/gi, 'AI model')
    .trim();
}

export function extractSafeClientAiError(
  error: unknown,
  fallbackMessage: string
): {
  statusCode: number;
  message: string;
  code: string;
  retryable: boolean;
} {
  if (error instanceof AiResponseValidationError) {
    return {
      statusCode: error.statusCode,
      message: scrubSensitiveAiInternals(error.message),
      code: error.code,
      retryable: error.statusCode >= 500,
    };
  }
  if (error instanceof GeminiServiceError) {
    return {
      statusCode: error.statusCode,
      message: scrubSensitiveAiInternals(error.message),
      code: error.code,
      retryable: error.retryable,
    };
  }

  const errWithStatus = error as { statusCode?: unknown; code?: unknown };
  if (typeof errWithStatus?.statusCode === 'number' && errWithStatus.statusCode >= 400 && errWithStatus.statusCode < 500) {
    const rawMsg = error instanceof Error ? error.message : fallbackMessage;
    return {
      statusCode: errWithStatus.statusCode,
      message: scrubSensitiveAiInternals(rawMsg) || fallbackMessage,
      code: typeof errWithStatus.code === 'string' ? errWithStatus.code : 'INVALID_REQUEST',
      retryable: false,
    };
  }

  return {
    statusCode: 502,
    message: fallbackMessage,
    code: 'AI_PROCESSING_FAILED',
    retryable: true,
  };
}
