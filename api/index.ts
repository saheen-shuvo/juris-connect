import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server/apiApp.ts';

export const maxDuration = 60;
export const config = {
  maxDuration: 60,
};

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url) {
    const parsed = new URL(req.url, 'http://localhost');
    const vercelPath = parsed.searchParams.get('__vercel_path');
    if (vercelPath !== null) {
      parsed.searchParams.delete('__vercel_path');
      const cleanSubPath = vercelPath.replace(/^\/+/, '');
      if (parsed.pathname === '/api/index' || parsed.pathname === '/api') {
        parsed.pathname = cleanSubPath ? `/api/${cleanSubPath}` : '/api';
      }
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
    } else if (!parsed.pathname.startsWith('/api')) {
      parsed.pathname = `/api${parsed.pathname.startsWith('/') ? parsed.pathname : `/${parsed.pathname}`}`;
      const qs = parsed.searchParams.toString();
      req.url = qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
    }
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
