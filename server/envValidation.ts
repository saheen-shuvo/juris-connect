import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

export function validateEnvironment() {
  const isProduction = process.env.NODE_ENV === 'production';
  const missingServerVars: string[] = [];

  // Check critical server variables
  if (!process.env.GEMINI_API_KEY) {
    missingServerVars.push('GEMINI_API_KEY');
  }

  // In production, ensure project id is resolvable either via env or config file
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const hasConfigFile = fs.existsSync(configPath);
  const hasProjectIdEnv =
    Boolean(process.env.VITE_FIREBASE_PROJECT_ID) || Boolean(process.env.FIREBASE_PROJECT_ID);

  if (isProduction && !hasProjectIdEnv && !hasConfigFile) {
    missingServerVars.push('VITE_FIREBASE_PROJECT_ID');
  }

  if (missingServerVars.length > 0) {
    const errorMsg = `Environment validation failed: Missing required server-side environment variable(s): ${missingServerVars.join(', ')}. Please configure these in your environment or Vercel Project Settings.`;
    if (isProduction) {
      throw new Error(errorMsg);
    } else {
      console.warn(`[WARNING] ${errorMsg}`);
    }
  }

  console.log(`[EnvValidation] Environment validated successfully (Mode: ${isProduction ? 'production' : 'development'})`);
}
