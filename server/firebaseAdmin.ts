import { initializeApp, getApps, getApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';

export { FieldValue };

let adminApp: ReturnType<typeof initializeApp> | null = null;
let adminDbInstance: ReturnType<typeof getFirestore> | null = null;
let adminAuthInstance: ReturnType<typeof getAuth> | null = null;

function resolveAdminConfig() {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  let fileConfig: { projectId?: string; firestoreDatabaseId?: string } = {};

  if (fs.existsSync(configPath)) {
    fileConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
  }

  const projectId = (process.env.VITE_FIREBASE_PROJECT_ID || fileConfig.projectId || '').trim();
  const databaseId = (
    process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
    fileConfig.firestoreDatabaseId ||
    '(default)'
  ).trim();

  if (!projectId) {
    throw new Error('Firebase Admin SDK initialization failed: projectId is missing.');
  }

  return { projectId, databaseId };
}

export function getAdminApp() {
  if (adminApp) return adminApp;

  const { projectId } = resolveAdminConfig();
  const existingApps = getApps();
  if (existingApps.length > 0) {
    adminApp = getApp();
    return adminApp;
  }

  const serviceAccountRaw =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountRaw) {
    let parsed: Record<string, unknown>;
    try {
      const cleaned = serviceAccountRaw.replace(/\\n/g, '\n');
      parsed = JSON.parse(cleaned) as Record<string, unknown>;
    } catch (err) {
      throw new Error(
        `Invalid FIREBASE_SERVICE_ACCOUNT_KEY configuration: ${err instanceof Error ? err.message : 'parse error'}`
      );
    }
    adminApp = initializeApp({
      credential: cert(parsed),
      projectId,
    });
    return adminApp;
  }

  adminApp = initializeApp({
    credential: applicationDefault(),
    projectId,
  });
  return adminApp;
}

export function getAdminFirestore() {
  if (adminDbInstance) return adminDbInstance;
  const { databaseId } = resolveAdminConfig();
  const app = getAdminApp();

  adminDbInstance =
    databaseId && databaseId !== '(default)'
      ? getFirestore(app, databaseId)
      : getFirestore(app);

  return adminDbInstance;
}

export function getAdminAuth() {
  if (adminAuthInstance) return adminAuthInstance;
  adminAuthInstance = getAuth(getAdminApp());
  return adminAuthInstance;
}
