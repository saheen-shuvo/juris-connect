import type { App } from 'firebase-admin/app';
import type { Firestore, FieldValue as AdminFieldValue } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import fs from 'fs';
import appletConfig from '../firebase-applet-config.json' with { type: 'json' };

let adminApp: App | null = null;
let adminDbInstance: Firestore | null = null;
let adminAuthInstance: Auth | null = null;

function resolveAdminConfig() {
  const fileConfig: { projectId?: string; firestoreDatabaseId?: string } = appletConfig || {};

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

export async function getAdminAppAsync(): Promise<App> {
  if (adminApp) return adminApp;

  const { initializeApp, getApps, getApp, cert, applicationDefault } = await import(
    'firebase-admin/app'
  );
  const { projectId } = resolveAdminConfig();
  const existingApps = getApps();
  if (existingApps.length > 0) {
    adminApp = getApp();
    return adminApp;
  }

  const serviceAccountRaw =
    process.env.FIREBASE_SERVICE_ACCOUNT_KEY || process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountRaw && serviceAccountRaw.trim().length > 0) {
    let jsonStr = serviceAccountRaw.trim();
    try {
      if (fs.existsSync(jsonStr)) {
        jsonStr = fs.readFileSync(jsonStr, 'utf8');
      }
      if (jsonStr.startsWith('{')) {
        const cleaned = jsonStr.replace(/\\n/g, '\n');
        const parsed = JSON.parse(cleaned) as Record<string, unknown>;
        adminApp = initializeApp({
          credential: cert(parsed),
          projectId,
        });
        return adminApp;
      } else {
        console.warn(
          '[FirebaseAdmin] Warning: FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON or file path. Falling back to applicationDefault().'
        );
      }
    } catch (err) {
      console.error(
        '[FirebaseAdmin] Error parsing service account credential, falling back to applicationDefault():',
        err instanceof Error ? err.message : err
      );
    }
  }

  adminApp = initializeApp({
    credential: applicationDefault(),
    projectId,
  });
  return adminApp;
}

export async function getAdminFirestoreAsync(): Promise<Firestore> {
  if (adminDbInstance) return adminDbInstance;
  const { databaseId } = resolveAdminConfig();
  const [app, { getFirestore }] = await Promise.all([
    getAdminAppAsync(),
    import('firebase-admin/firestore'),
  ]);

  adminDbInstance =
    databaseId && databaseId !== '(default)'
      ? getFirestore(app, databaseId)
      : getFirestore(app);

  return adminDbInstance;
}

export async function getAdminAuthAsync(): Promise<Auth> {
  if (adminAuthInstance) return adminAuthInstance;
  const [app, { getAuth }] = await Promise.all([
    getAdminAppAsync(),
    import('firebase-admin/auth'),
  ]);
  adminAuthInstance = getAuth(app);
  return adminAuthInstance;
}

export async function getFieldValueAsync(): Promise<typeof AdminFieldValue> {
  const { FieldValue } = await import('firebase-admin/firestore');
  return FieldValue;
}

// Type-only compatibility exports for test harnesses
export type { Firestore as AdminFirestore, Auth as AdminAuth };
