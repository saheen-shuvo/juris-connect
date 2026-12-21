import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server/apiApp.ts';

export const maxDuration = 60;
export const config = {
  maxDuration: 60,
};

let cachedApp: ReturnType<typeof createApiApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

function sendJsonError(res: ServerResponse, status: number, message: string) {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(
    JSON.stringify({
      error: message,
      code: 'SERVER_ERROR',
      retryable: true,
    })
  );
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (req.url) {
      const parsed = new URL(req.url, 'http://localhost');
      const vercelPath = parsed.searchParams.get('__vercel_path');
      if (vercelPath !== null) {
        parsed.searchParams.delete('__vercel_path');
        const cleanSubPath = vercelPath.replace(/^\/+/, '');
        if (
          parsed.pathname === '/api/index' ||
          parsed.pathname === '/api/index.js' ||
          parsed.pathname === '/api/index.ts' ||
          parsed.pathname === '/api' ||
          parsed.pathname === '/index' ||
          parsed.pathname === '/index.js' ||
          parsed.pathname === '/index.ts' ||
          parsed.pathname === '/'
        ) {
          parsed.pathname = cleanSubPath ? `/api/${cleanSubPath}` : '/api';
        }
        const qs = parsed.searchParams.toString();
        const rebuilt = qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
        req.url = rebuilt;
        (req as IncomingMessage & { originalUrl?: string }).originalUrl = rebuilt;
      } else if (
        parsed.pathname === '/index' ||
        parsed.pathname === '/index.js' ||
        parsed.pathname === '/index.ts' ||
        parsed.pathname === '/'
      ) {
        parsed.pathname = '/api';
        const qs = parsed.searchParams.toString();
        const rebuilt = qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
        req.url = rebuilt;
        (req as IncomingMessage & { originalUrl?: string }).originalUrl = rebuilt;
      } else if (!parsed.pathname.startsWith('/api')) {
        parsed.pathname = `/api${parsed.pathname.startsWith('/') ? parsed.pathname : `/${parsed.pathname}`}`;
        const qs = parsed.searchParams.toString();
        const rebuilt = qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
        req.url = rebuilt;
        (req as IncomingMessage & { originalUrl?: string }).originalUrl = rebuilt;
      }
    }

    const app = getApp();
    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    console.error('[VercelApiHandler] Unhandled error:', err);
    const msg =
      err instanceof Error && err.message
        ? err.message
        : 'Serverless API initialization failed.';
    sendJsonError(res, 500, msg);
  }
}
