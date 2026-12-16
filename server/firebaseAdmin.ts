import { initializeApp, getApps, getApp, cert, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';

export { FieldValue };

const require = createRequire(import.meta.url);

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
  } else {
    try {
      fileConfig = require('../firebase-applet-config.json') as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
    } catch {
      // Fallback to env vars
    }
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
