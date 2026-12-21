import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';

export const maxDuration = 60;
export const config = {
  maxDuration: 60,
};

let cachedApp: Express | null = null;
let cachedAppPromise: Promise<Express> | null = null;

async function getApp(): Promise<Express> {
  if (cachedApp) return cachedApp;
  if (!cachedAppPromise) {
    cachedAppPromise = (async () => {
      const { createApiApp } = await import('../server/apiApp.js');
      const app = createApiApp();
      cachedApp = app;
      return app;
    })().catch((err) => {
      cachedAppPromise = null;
      throw err;
    });
  }
  return cachedAppPromise;
}

function sendJsonError(res: ServerResponse, status: number, message: string, code = 'SERVER_ERROR') {
  if (res.headersSent) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(
    JSON.stringify({
      error: message,
      code,
      retryable: status >= 500,
    })
  );
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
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

    const app = await getApp();
    return await new Promise<void>((resolve) => {
      res.once('finish', resolve);
      res.once('close', resolve);
      app(
        req as Parameters<Express>[0],
        res as Parameters<Express>[1],
        (err?: unknown) => {
          if (err) {
            console.error('[VercelApiHandler] Express next(err):', err);
            const msg = err instanceof Error && err.message ? err.message : 'Server error.';
            sendJsonError(res, 500, msg, 'EXPRESS_ERROR');
          }
          resolve();
        }
      );
    });
  } catch (err) {
    console.error('[VercelApiHandler] Unhandled error:', err);
    const errObj = err as { code?: string; message?: string };
    const msg =
      errObj && typeof errObj.message === 'string' && errObj.message
        ? errObj.message
        : 'Serverless API initialization failed.';
    sendJsonError(res, 500, msg, errObj?.code || 'API_INIT_ERROR');
  }
}
