import express from 'express';
import path from 'path';
import { register } from 'node:module';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Allow Node.js native TypeScript execution (`node server.ts` on Cloud Run) to resolve
// TypeScript-standard `.js` relative import specifiers to sibling `.ts` source files
// while keeping Vercel's `tsc`-transpiled `api/index.ts` ESM imports working identically.
const tsExtResolverSource = `
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
export async function resolve(specifier, context, nextResolve) {
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    specifier.endsWith('.js') &&
    context.parentURL &&
    context.parentURL.startsWith('file:') &&
    !context.parentURL.includes('/node_modules/')
  ) {
    try {
      return await nextResolve(specifier, context);
    } catch (err) {
      if (err && err.code === 'ERR_MODULE_NOT_FOUND') {
        const tsSpecifier = specifier.slice(0, -3) + '.ts';
        const tsUrl = new URL(tsSpecifier, context.parentURL);
        if (fs.existsSync(fileURLToPath(tsUrl))) {
          return nextResolve(tsSpecifier, context);
        }
      }
      throw err;
    }
  }
  return nextResolve(specifier, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(tsExtResolverSource, 'utf8').toString('base64')}`);

async function startServer() {
  const { createApiApp } = await import('./server/apiApp.js');
  const app = createApiApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JurisConnect server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
