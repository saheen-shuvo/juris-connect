import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';

dotenv.config();

const require = createRequire(import.meta.url);

function hasBundledFirebaseConfig(): boolean {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) return true;
  try {
    const loaded = require('../firebase-applet-config.json') as { projectId?: string };
    return Boolean(loaded?.projectId);
  } catch {
    return false;
  }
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
