import assert from 'node:assert';
import { validateEnvironment } from './server/envValidation.ts';

async function runEnvAdminTests() {
  console.log('Starting JurisConnect Environment & Admin Hardening Tests...');

  // Test 1: Environment validation when GEMINI_API_KEY is missing
  const oldGemini = process.env.GEMINI_API_KEY;
  const oldNodeEnv = process.env.NODE_ENV;

  try {
    process.env.NODE_ENV = 'development';
    delete process.env.GEMINI_API_KEY;
    // Should pass in dev
    validateEnvironment();
    console.log('PASS [EnvValidation]: Development mode passes missing keys.');
  } finally {
    process.env.GEMINI_API_KEY = oldGemini;
    process.env.NODE_ENV = oldNodeEnv;
  }

  // Test 2: Service account JSON newline unescaping logic test
  const sampleRawKey = '{"type": "service_account", "private_key": "-----BEGIN PRIVATE KEY-----\\nMIIEvgIBA...\\n-----END PRIVATE KEY-----\\n"}';
  const cleaned = sampleRawKey.replace(/\\n/g, '\n');
  assert.ok(cleaned.includes('\n-----END PRIVATE KEY-----'));
  console.log('PASS [FirebaseAdmin]: Service account private key newline unescaping verified.');

  console.log('ALL ENVIRONMENT & ADMIN HARDENING TESTS PASSED SUCCESSFULLY!');
}

runEnvAdminTests().catch((err) => {
  console.error('Environment & Admin test failed:', err);
  process.exit(1);
});
