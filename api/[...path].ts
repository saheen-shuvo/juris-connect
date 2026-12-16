import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApiApp } from '../server/apiApp.ts';

export const maxDuration = 60;
export const config = {
  maxDuration: 60,
};

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}

