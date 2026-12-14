import { auth } from './firebase.ts';
import type { PublicHelplineAssistResult } from '../types/legalbd.ts';

export class AiClientError extends Error {
  status: number;
  retryAfterSeconds?: number;
  retryable: boolean;
  code?: string;

  constructor(
    status: number,
    message: string,
    optionsOrRetryAfter?:
      | number
      | { retryAfterSeconds?: number; retryable?: boolean; code?: string }
  ) {
    super(message);
    this.name = 'AiClientError';
    this.status = status;
    if (typeof optionsOrRetryAfter === 'number') {
      this.retryAfterSeconds = optionsOrRetryAfter;
      this.retryable = status === 429 || status >= 500;
    } else {
      this.retryAfterSeconds = optionsOrRetryAfter?.retryAfterSeconds;
      this.retryable = optionsOrRetryAfter?.retryable ?? (status === 429 || status >= 500);
      this.code = optionsOrRetryAfter?.code;
    }
  }
}

function scrubClientErrorMessage(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]')
    .replace(/models\/gemini-[a-zA-Z0-9._-]+/gi, 'AI service')
    .replace(/gemini-[0-9]+(?:\.[0-9]+)?-[a-zA-Z0-9._-]+/gi, 'AI service')
    .trim();
}

export async function getRequiredFirebaseIdToken(onAuthRequired?: () => void): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    onAuthRequired?.();
    throw new AiClientError(401, 'Please sign in to use JurisConnect AI features.', {
      retryable: false,
      code: 'AUTH_REQUIRED',
    });
  }
  try {
    const token = await currentUser.getIdToken();
    if (!token) {
      onAuthRequired?.();
      throw new AiClientError(401, 'Authentication session is missing. Please sign in again.', {
        retryable: false,
        code: 'AUTH_REQUIRED',
      });
    }
    return token;
  } catch (err) {
    if (err instanceof AiClientError) throw err;
    onAuthRequired?.();
    throw new AiClientError(401, 'Unable to verify your Firebase session. Please sign in again.', {
      retryable: false,
      code: 'AUTH_REQUIRED',
    });
  }
}

export async function requestAiJson<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST';
    body?: unknown;
    fallbackError?: string;
    timeoutMs?: number;
    onAuthRequired?: () => void;
  } = {}
): Promise<T> {
  const token = await getRequiredFirebaseIdToken(options.onAuthRequired);
  const method = options.method ?? (options.body !== undefined ? 'POST' : 'GET');
  const timeoutMs = options.timeoutMs ?? 30_000;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutHandle);
    if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      throw new AiClientError(
        504,
        'AI processing timed out. Your details have been preserved — please retry or submit directly for DLAO review.',
        { retryable: true, code: 'AI_TIMEOUT' }
      );
    }
    throw new AiClientError(
      503,
      'Unable to reach the AI service right now. Your details are preserved; please check your connection and try again.',
      { retryable: true, code: 'NETWORK_ERROR' }
    );
  } finally {
    clearTimeout(timeoutHandle);
  }

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    if (!res.ok) {
      throw new AiClientError(
        res.status,
        `${options.fallbackError || 'AI request failed'} (${res.status}).`,
        { retryable: res.status >= 500 || res.status === 429 }
      );
    }
    throw new AiClientError(502, 'AI service returned an unreadable response. Please retry.', {
      retryable: true,
      code: 'AI_INVALID_RESPONSE',
    });
  }

  if (!res.ok) {
    const rawServerMsg = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
    const serverMsg = rawServerMsg ? scrubClientErrorMessage(rawServerMsg) : '';
    const serverCode = typeof data.code === 'string' ? data.code : undefined;
    const serverRetryable = typeof data.retryable === 'boolean' ? data.retryable : undefined;

    if (res.status === 401) {
      options.onAuthRequired?.();
      throw new AiClientError(401, serverMsg || 'Authentication required. Please sign in again.', {
        retryable: false,
        code: serverCode || 'AUTH_REQUIRED',
      });
    }
    if (res.status === 429) {
      const headerRetry = Number(res.headers.get('Retry-After'));
      const bodyRetry = typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined;
      const retrySeconds = Number.isFinite(headerRetry) && headerRetry > 0 ? headerRetry : bodyRetry;
      const fallbackRateMsg = retrySeconds
        ? `Rate limit reached. Please wait ${retrySeconds} seconds before trying again.`
        : 'Rate limit reached. Please wait a moment before trying again.';
      throw new AiClientError(429, serverMsg || fallbackRateMsg, {
        retryAfterSeconds: retrySeconds,
        retryable: true,
        code: serverCode || 'AI_QUOTA_EXCEEDED',
      });
    }
    throw new AiClientError(
      res.status,
      serverMsg || options.fallbackError || `AI request failed (${res.status}).`,
      {
        retryable: serverRetryable ?? (res.status >= 500),
        code: serverCode,
      }
    );
  }

  return data as T;
}

export interface PublicHelplineAssistPayload {
  narrative: string;
  title?: string;
  district?: string;
  category?: string;
  channel?: 'Helpline-16699' | 'USSD-*16699#';
  language?: 'en' | 'bn';
  ivrTopic?: string;
}

export async function requestPublicHelplineAssist(
  payload: PublicHelplineAssistPayload,
  options: { timeoutMs?: number } = {}
): Promise<PublicHelplineAssistResult> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch('/api/public/helpline-assist', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeoutHandle);
    if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
      throw new AiClientError(
        504,
        'Helpline AI guidance timed out. Your narrative is preserved — please retry or sign in to submit directly.',
        { retryable: true, code: 'AI_TIMEOUT' }
      );
    }
    throw new AiClientError(
      503,
      'Unable to reach the Helpline AI service right now. Your details are preserved; please try again shortly.',
      { retryable: true, code: 'NETWORK_ERROR' }
    );
  } finally {
    clearTimeout(timeoutHandle);
  }

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    if (!res.ok) {
      throw new AiClientError(
        res.status,
        `Helpline AI guidance failed (${res.status}).`,
        { retryable: res.status >= 500 || res.status === 429 }
      );
    }
    throw new AiClientError(502, 'Helpline AI service returned an unreadable response. Please retry.', {
      retryable: true,
      code: 'AI_INVALID_RESPONSE',
    });
  }

  if (!res.ok) {
    const rawServerMsg = typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
    const serverMsg = rawServerMsg ? scrubClientErrorMessage(rawServerMsg) : '';
    const serverCode = typeof data.code === 'string' ? data.code : undefined;
    const serverRetryable = typeof data.retryable === 'boolean' ? data.retryable : undefined;

    if (res.status === 429) {
      const headerRetry = Number(res.headers.get('Retry-After'));
      const bodyRetry = typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined;
      const retrySeconds = Number.isFinite(headerRetry) && headerRetry > 0 ? headerRetry : bodyRetry;
      const fallbackRateMsg = retrySeconds
        ? `Public helpline rate limit reached. Please wait ${retrySeconds} seconds before trying again.`
        : 'Public helpline rate limit reached. Please wait a moment before trying again.';
      throw new AiClientError(429, serverMsg || fallbackRateMsg, {
        retryAfterSeconds: retrySeconds,
        retryable: true,
        code: serverCode || 'RATE_LIMIT_EXCEEDED',
      });
    }

    throw new AiClientError(
      res.status,
      serverMsg || `Helpline AI guidance failed (${res.status}).`,
      {
        retryable: serverRetryable ?? res.status >= 500,
        code: serverCode,
      }
    );
  }

  return data as unknown as PublicHelplineAssistResult;
}
