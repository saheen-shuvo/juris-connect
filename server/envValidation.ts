import dotenv from 'dotenv';
import appletConfig from '../firebase-applet-config.json' with { type: 'json' };

dotenv.config();

function hasBundledFirebaseConfig(): boolean {
  return Boolean(appletConfig && typeof appletConfig.projectId === 'string' && appletConfig.projectId.trim());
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
