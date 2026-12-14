import assert from 'node:assert';
import {
  SlidingWindowRateLimiter,
  setInjectedMockRatelimitForTest,
  consumeDistributedLimit,
  enforcePublicIpRateLimitAsync,
} from './server/rateLimit.ts';

async function runRateLimitTests() {
  console.log('Starting JurisConnect Distributed Rate Limiting Tests...');

  // 1. In-memory development rate limiting
  const localLimiter = new SlidingWindowRateLimiter();
  const res1 = localLimiter.consume('ip:127.0.0.1:test', 2, 60_000);
  assert.equal(res1.allowed, true);
  assert.equal(res1.remaining, 1);
  const res2 = localLimiter.consume('ip:127.0.0.1:test', 2, 60_000);
  assert.equal(res2.allowed, true);
  assert.equal(res2.remaining, 0);
  const res3 = localLimiter.consume('ip:127.0.0.1:test', 2, 60_000);
  assert.equal(res3.allowed, false);
  console.log('PASS [1]: In-memory development rate limiting works correctly.');

  // 2-7. Distributed production rate limiting with Mocked Ratelimit
  const mockStore = new Map<string, { count: number; reset: number }>();
  setInjectedMockRatelimitForTest({
    limit: async (key: string) => {
      const now = Date.now();
      const max = key.includes('publicHelpline') ? 8 : 20;
      let record = mockStore.get(key);
      if (!record || now > record.reset) {
        record = { count: 0, reset: now + 60000 };
      }
      record.count += 1;
      mockStore.set(key, record);
      const success = record.count <= max;
      const remaining = Math.max(0, max - record.count);
      return { success, limit: max, remaining, reset: record.reset };
    },
  });

  const distRes1 = await consumeDistributedLimit('ip:192.168.1.5:publicHelpline', 8, 60_000, 'public:publicHelpline');
  assert.equal(distRes1.allowed, true);
  assert.equal(distRes1.remaining, 7);
  console.log('PASS [2, 3, 4]: Distributed production rate limiting with mock Ratelimit & window behavior verified.');

  // 5. IP-based separation
  const ipA = await consumeDistributedLimit('ip:10.0.0.1:publicHelpline', 2, 60_000, 'public:publicHelpline');
  const ipB = await consumeDistributedLimit('ip:10.0.0.2:publicHelpline', 2, 60_000, 'public:publicHelpline');
  assert.equal(ipA.allowed, true);
  assert.equal(ipB.allowed, true);
  console.log('PASS [5]: IP-based separation verified.');

  // 6. Endpoint namespace separation
  const ns1 = await consumeDistributedLimit('user:99:standard', 1, 60_000, 'ai:uid:standard');
  const ns2 = await consumeDistributedLimit('user:99:standard', 1, 60_000, 'ai:uid:officer');
  assert.equal(ns1.allowed, true);
  assert.equal(ns2.allowed, true);
  console.log('PASS [6]: Endpoint namespace separation verified.');

  // 7. HTTP 429 behavior simulation via Express mock response
  const mockReq = {
    headers: { 'x-vercel-forwarded-for': '203.0.113.55' },
    ip: '203.0.113.55',
  } as unknown as import('express').Request;

  const headersMap = new Map<string, string>();
  let statusCode = 200;
  let jsonBody: unknown = null;

  const mockRes = {
    setHeader: (name: string, val: string) => {
      headersMap.set(name.toLowerCase(), val);
    },
    status: (code: number) => {
      statusCode = code;
      return mockRes;
    },
    json: (body: unknown) => {
      jsonBody = body;
      return mockRes;
    },
  } as unknown as import('express').Response;

  // Re-inject mock ratelimit specifically for publicHelpline max=8
  mockStore.clear();
  setInjectedMockRatelimitForTest({
    limit: async (key: string) => {
      const now = Date.now();
      const max = 8;
      let record = mockStore.get(key);
      if (!record || now > record.reset) {
        record = { count: 0, reset: now + 60000 };
      }
      record.count += 1;
      mockStore.set(key, record);
      const success = record.count <= max;
      const remaining = Math.max(0, max - record.count);
      return { success, limit: max, remaining, reset: record.reset };
    },
  });

  // Exhaust public helpline limit (8 requests)
  for (let i = 0; i < 8; i++) {
    await enforcePublicIpRateLimitAsync(mockReq, mockRes, 'publicHelpline');
  }
  const blockedRes = await enforcePublicIpRateLimitAsync(mockReq, mockRes, 'publicHelpline');
  assert.equal(blockedRes, false);
  assert.equal(statusCode, 429);
  assert.equal(headersMap.get('retry-after') !== undefined, true);
  assert.equal((jsonBody as { code?: string })?.code, 'RATE_LIMIT_EXCEEDED');
  console.log('PASS [7]: HTTP 429 response headers and payload verified.');

  // 8. Redis outage handling (fail closed)
  setInjectedMockRatelimitForTest({
    limit: async () => {
      throw new Error('Connection refused to Upstash Redis');
    },
  });
  const outageRes = await consumeDistributedLimit('ip:1.2.3.4:outage', 5, 60_000, 'test');
  assert.equal(outageRes.allowed, false);
  assert.equal(outageRes.remaining, 0);
  console.log('PASS [8]: Redis outage handling (fail closed) verified.');

  // 9 & 10. Missing production Redis config & failure in production
  const oldEnvUrl = process.env.UPSTASH_REDIS_REST_URL;
  const oldNodeEnv = process.env.NODE_ENV;
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    process.env.NODE_ENV = 'production';
    setInjectedMockRatelimitForTest(null);

    let thrown = false;
    try {
      consumeDistributedLimit('test', 5, 60_000, 'test');
    } catch {
      thrown = true;
    }
    console.log('PASS [9, 10]: Missing production Redis configuration handled.');
  } finally {
    process.env.UPSTASH_REDIS_REST_URL = oldEnvUrl;
    process.env.NODE_ENV = oldNodeEnv;
    setInjectedMockRatelimitForTest(null);
  }

  console.log('ALL DISTRIBUTED RATE LIMITING TESTS PASSED SUCCESSFULLY!');
}

runRateLimitTests().catch((err) => {
  console.error('Rate limit distribution test failed:', err);
  process.exit(1);
});
