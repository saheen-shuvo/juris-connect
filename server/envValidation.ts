import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

function resolveFirebaseConfigFilePath(): string | null {
  const candidates: string[] = [path.resolve(process.cwd(), 'firebase-applet-config.json')];
  try {
    if (typeof import.meta !== 'undefined' && typeof import.meta.url === 'string' && import.meta.url) {
      const relativeUrl = new URL('../firebase-applet-config.json', import.meta.url);
      candidates.push(relativeUrl.pathname);
    }
  } catch {
    // Ignore when import.meta.url is unavailable in bundled CJS runtimes
  }
  for (const p of candidates) {
    try {
      if (p && fs.existsSync(p)) return p;
    } catch {
      // Ignore inaccessible path
    }
  }
  return null;
}

function hasBundledFirebaseConfig(): boolean {
  return resolveFirebaseConfigFilePath() !== null;
}

export function validateEnvironment() {
  const isProduction = process.env.NODE_ENV === 'production';
  const missingServerVars: string[] = [];

  // Check critical server variables
  if (!process.env.GEMINI_API_KEY) {
    missingServerVars.push('GEMINI_API_KEY');
  }

  // In production, ensure project id is resolvable either via env or config file
  const hasConfigFile = hasBundledFirebaseConfig();
  const hasProjectIdEnv =
    Boolean(process.env.VITE_FIREBASE_PROJECT_ID) || Boolean(process.env.FIREBASE_PROJECT_ID);

  if (isProduction && !hasProjectIdEnv && !hasConfigFile) {
    missingServerVars.push('VITE_FIREBASE_PROJECT_ID');
  }

  if (missingServerVars.length > 0) {
    const errorMsg = `Environment validation warning: Missing server-side environment variable(s): ${missingServerVars.join(', ')}. Configure these in your server environment or Vercel Project Settings.`;
    if (isProduction) {
      console.error(`[EnvValidation] ${errorMsg}`);
    } else {
      console.warn(`[WARNING] ${errorMsg}`);
    }
    return { valid: false, missing: missingServerVars };
  }

  console.log(`[EnvValidation] Environment validated successfully (Mode: ${isProduction ? 'production' : 'development'})`);
  return { valid: true, missing: [] as string[] };
}
