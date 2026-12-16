import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import type { Request } from 'express';

const require = createRequire(import.meta.url);

export const BOOTSTRAPPED_ADMIN_EMAIL = 'saheenshuvo182@gmail.com';

export function getBootstrappedAdminEmail(): string {
  return (process.env.VITE_ADMIN_EMAIL || BOOTSTRAPPED_ADMIN_EMAIL).trim().toLowerCase();
}

export const ALL_AUTHENTICATED_ROLES = [
  'citizen',
  'dlao',
  'udc',
  'lawyer',
  'chairman',
  'case_support',
  'mediator',
  'admin',
] as const;

export const EVAL_AUTHORIZED_ROLES = [
  'admin',
  'chairman',
  'dlao',
  'case_support',
  'lawyer',
] as const;

export interface PublicFirebaseConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
  storageBucket: string;
}

let cachedConfig: PublicFirebaseConfig | null = null;

export function getPublicFirebaseConfig(): PublicFirebaseConfig {
  if (cachedConfig) return cachedConfig;

  let fileConfig: Partial<PublicFirebaseConfig> = {};
  try {
    const urlPath = new URL('../firebase-applet-config.json', import.meta.url);
    if (fs.existsSync(urlPath)) {
      fileConfig = JSON.parse(fs.readFileSync(urlPath, 'utf8')) as Partial<PublicFirebaseConfig>;
    } else {
      const cwdPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(cwdPath)) {
        fileConfig = JSON.parse(fs.readFileSync(cwdPath, 'utf8')) as Partial<PublicFirebaseConfig>;
      } else {
        fileConfig = require('../firebase-applet-config.json') as Partial<PublicFirebaseConfig>;
      }
    }
  } catch {
    try {
      fileConfig = require('../firebase-applet-config.json') as Partial<PublicFirebaseConfig>;
    } catch {
      // Fallback to environment variables if local JSON file is unavailable
    }
  }

  cachedConfig = {
    apiKey: process.env.VITE_FIREBASE_API_KEY || fileConfig.apiKey || '',
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || fileConfig.projectId || '',
    firestoreDatabaseId:
      process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID ||
      fileConfig.firestoreDatabaseId ||
      '(default)',
    storageBucket:
      process.env.VITE_FIREBASE_STORAGE_BUCKET || fileConfig.storageBucket || '',
  };

  return cachedConfig;
}

export interface VerifiedFirebaseCaller {
  ok: true;
  uid: string;
  email: string;
  emailVerified: boolean;
  role: string;
  district: string;
  displayName: string;
  idToken: string;
}

export interface FailedFirebaseCaller {
  ok: false;
  status: 401 | 403 | 500;
  error: string;
}

export type FirebaseAuthVerificationResult = VerifiedFirebaseCaller | FailedFirebaseCaller;

export async function verifyFirebaseUserRequest(
  req: Request,
  allowedRoles: readonly string[],
  forbiddenMessage = 'Forbidden: Your account role is not authorized for this AI capability.'
): Promise<FirebaseAuthVerificationResult> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Please sign in to access JurisConnect AI services.',
    };
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or missing Firebase ID token.',
    };
  }

  const cfg = getPublicFirebaseConfig();
  if (!cfg.apiKey || !cfg.projectId) {
    return {
      ok: false,
      status: 500,
      error: 'Firebase server verification configuration is incomplete.',
    };
  }

  let uid = '';
  let email = '';
  let emailVerified = false;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!lookupRes.ok) {
      if (lookupRes.status >= 500) {
        return {
          ok: false,
          status: 500,
          error: 'Firebase authentication service is temporarily unavailable.',
        };
      }
      return {
        ok: false,
        status: 401,
        error: 'Session expired or invalid authentication token. Please sign in again.',
      };
    }

    const lookupData = (await lookupRes.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        disabled?: boolean;
      }>;
    };

    const userRecord = lookupData.users?.[0];
    if (!userRecord?.localId || userRecord.disabled) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid or disabled user account.',
      };
    }

    uid = userRecord.localId;
    email = String(userRecord.email || '').trim().toLowerCase();
    emailVerified = Boolean(userRecord.emailVerified);
  } catch {
    return {
      ok: false,
      status: 500,
      error: 'Unable to reach Firebase authentication service to verify session.',
    };
  }

  // Bootstrapped supervisory administrator (trusted email match, independent of Firestore profile completeness)
  const bootstrappedEmail = getBootstrappedAdminEmail();
  const isBootstrappedMatch = Boolean(bootstrappedEmail && email === bootstrappedEmail);
  const maskedEmail = email ? email.replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.max(1, b.length))}${c}`) : 'none';
  const maskedAdminEmail = bootstrappedEmail ? bootstrappedEmail.replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => `${a}${'*'.repeat(Math.max(1, b.length))}${c}`) : 'none';

  if (isBootstrappedMatch) {
    if (!allowedRoles.includes('admin')) {
      console.info(JSON.stringify({
        event: 'auth_verification_diagnostic',
        stage: 'bootstrap_admin_check',
        uid,
        maskedEmail,
        emailVerified,
        isBootstrappedMatch: true,
        decision: 'deny',
        status: 403,
        reason: 'Role not authorized for allowedRoles',
      }));
      return {
        ok: false,
        status: 403,
        error: forbiddenMessage,
      };
    }
    console.info(JSON.stringify({
      event: 'auth_verification_diagnostic',
      stage: 'bootstrap_admin_check',
      uid,
      maskedEmail,
      emailVerified,
      isBootstrappedMatch: true,
      decision: 'allow',
      status: 200,
      resolvedRole: 'admin',
    }));
    return {
      ok: true,
      uid,
      email,
      emailVerified,
      role: 'admin',
      district: 'Dhaka',
      displayName: email.split('@')[0] || 'Administrator',
      idToken,
    };
  }

  // Fetch caller's own Firestore profile using the caller's own ID token (no Admin IAM needed)
  let resolvedRole = '';
  let resolvedDisplayName = '';
  let resolvedDistrict = 'Dhaka';
  try {
    const profileUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/users/${encodeURIComponent(
      uid
    )}`;

    const profileRes = await fetch(profileUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(5000),
    });

    if (profileRes.status === 401) {
      return {
        ok: false,
        status: 401,
        error: 'Session expired or invalid authentication token. Please sign in again.',
      };
    }
    if (profileRes.status >= 500 || (!profileRes.ok && profileRes.status !== 404 && profileRes.status !== 403)) {
      return {
        ok: false,
        status: 500,
        error: 'Unable to retrieve user profile from Firestore.',
      };
    }

    if (profileRes.ok) {
      const docJson = (await profileRes.json()) as {
        fields?: {
          role?: { stringValue?: string };
          displayName?: { stringValue?: string };
          district?: { stringValue?: string };
        };
      };
      resolvedRole = String(docJson.fields?.role?.stringValue || '').trim();
      resolvedDisplayName = String(docJson.fields?.displayName?.stringValue || '').trim();
      const dVal = String(docJson.fields?.district?.stringValue || '').trim();
      if (dVal) resolvedDistrict = dVal;
    }

    if (!resolvedRole || !allowedRoles.includes(resolvedRole)) {
      // Also check dedicated /admins/{uid} collection if present
      const adminUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        cfg.projectId
      )}/databases/${encodeURIComponent(
        cfg.firestoreDatabaseId
      )}/documents/admins/${encodeURIComponent(uid)}`;
      const adminRes = await fetch(adminUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
        signal: AbortSignal.timeout(4000),
      });
      if (adminRes.status === 401) {
        return {
          ok: false,
          status: 401,
          error: 'Session expired or invalid authentication token. Please sign in again.',
        };
      }
      if (adminRes.status >= 500) {
        return {
          ok: false,
          status: 500,
          error: 'Unable to verify administrator privileges in Firestore.',
        };
      }
      if (adminRes.ok) {
        resolvedRole = 'admin';
      }
    }
  } catch {
    return {
      ok: false,
      status: 500,
      error: 'Unable to reach Firestore to verify user profile role.',
    };
  }

  if (!resolvedRole || !allowedRoles.includes(resolvedRole)) {
    return {
      ok: false,
      status: 403,
      error: forbiddenMessage,
    };
  }

  const fallbackName = email ? email.split('@')[0] : 'JurisConnect User';
  const safeDisplayName =
    resolvedDisplayName.length >= 2 ? resolvedDisplayName.slice(0, 120) : fallbackName.slice(0, 120);

  return {
    ok: true,
    uid,
    email,
    emailVerified,
    role: resolvedRole,
    district: resolvedDistrict,
    displayName: safeDisplayName,
    idToken,
  };
}

export function verifyCaseAccessForCaller(
  caller: VerifiedFirebaseCaller,
  caseData: AuthorizedCaseContext
): { ok: true } | { ok: false; status: number; error: string } {
  if (caller.role === 'admin') {
    return { ok: true };
  }
  if (caller.role === 'citizen') {
    if (caseData.applicantUid === caller.uid || caseData.filedByUid === caller.uid) {
      return { ok: true };
    }
    return { ok: false, status: 403, error: 'Forbidden: You do not own this case.' };
  }
  if (caller.role === 'lawyer') {
    if (caseData.assignedLawyerUid === caller.uid) {
      return { ok: true };
    }
    return { ok: false, status: 403, error: 'Forbidden: You are not assigned as panel lawyer for this case.' };
  }
  if (caller.role === 'mediator') {
    if (
      caseData.assignedMediatorUid === caller.uid ||
      (caller.district && caseData.district && caller.district.toLowerCase() === caseData.district.toLowerCase())
    ) {
      return { ok: true };
    }
    return { ok: false, status: 403, error: 'Forbidden: Mediator access restricted to assigned cases or matching district.' };
  }
  if (['dlao', 'chairman', 'case_support', 'udc'].includes(caller.role)) {
    if (caller.district && caseData.district && caller.district.toLowerCase() === caseData.district.toLowerCase()) {
      return { ok: true };
    }
    return {
      ok: false,
      status: 403,
      error: `Forbidden: District mismatch. Your account is registered in ${caller.district || 'Unknown'}, but this case belongs to ${caseData.district || 'Unknown'}.`,
    };
  }
  return { ok: false, status: 403, error: 'Forbidden: Account role not authorized for case access.' };
}

export async function verifyFirebaseOfficerRequest(
  req: Request,
  allowedRoles: readonly string[],
  forbiddenMessage = 'Forbidden: This AI capability is restricted to authorized Legal Aid Officers, Case Support Staff, or assigned Panel Lawyers.'
): Promise<FirebaseAuthVerificationResult> {
  return verifyFirebaseUserRequest(req, allowedRoles, forbiddenMessage);
}

export interface AuthorizedCaseContext {
  id: string;
  caseCode: string;
  applicantUid: string;
  filedByUid?: string;
  assignedLawyerUid?: string;
  assignedMediatorUid?: string;
  attachedDocCount: number;
  title: string;
  category: string;
  district: string;
  status: string;
  priority: string;
  nextHearingDate?: string;
  additionalInfoRequested?: string;
  citizenFollowUpResponse?: string;
  summary: string;
}

export type CaseLookupResult =
  | { ok: true; caseData: AuthorizedCaseContext }
  | { ok: false; status: 400 | 403 | 404 | 500 | 502; error: string };

interface FirestoreRestDoc {
  fields?: Record<string, { stringValue?: string; integerValue?: string } | undefined>;
}

function readStr(fields: FirestoreRestDoc['fields'], key: string, maxLen = 2500): string {
  const val = fields?.[key]?.stringValue;
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function readInt(fields: FirestoreRestDoc['fields'], key: string): number {
  const raw = fields?.[key]?.integerValue;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

/**
 * Queries Firestore REST with the caller's own verified Firebase ID token.
 * Because firestore.rules enforces strict `allow get` ownership & RBAC checks
 * on /cases/{caseId}, unauthorized callers receive HTTP 403 directly from Firestore.
 * Confidential /cases/{caseId}/internalNotes are never fetched or included here.
 */
export async function fetchAuthorizedFirestoreCase(
  idToken: string,
  caseId: string
): Promise<CaseLookupResult> {
  const cleanCaseId = String(caseId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanCaseId)) {
    return { ok: false, status: 400, error: 'Invalid caseId format.' };
  }

  const cfg = getPublicFirebaseConfig();
  if (!cfg.projectId) {
    return { ok: false, status: 500, error: 'Firebase project configuration is incomplete.' };
  }

  const caseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/cases/${encodeURIComponent(
    cleanCaseId
  )}`;

  try {
    const res = await fetch(caseUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(5000),
    });

    if (res.status === 403) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: You do not have permission to access this case.',
      };
    }
    if (res.status === 404) {
      return { ok: false, status: 404, error: 'Referenced case was not found.' };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: 'Unable to verify case access in Firestore.',
      };
    }

    const docJson = (await res.json()) as FirestoreRestDoc;
    const f = docJson.fields;
    return {
      ok: true,
      caseData: {
        id: cleanCaseId,
        caseCode: readStr(f, 'caseCode', 48) || cleanCaseId,
        applicantUid: readStr(f, 'applicantUid', 128),
        filedByUid: readStr(f, 'filedByUid', 128) || undefined,
        assignedLawyerUid: readStr(f, 'assignedLawyerUid', 128) || undefined,
        assignedMediatorUid: readStr(f, 'assignedMediatorUid', 128) || undefined,
        attachedDocCount: readInt(f, 'attachedDocCount'),
        title: readStr(f, 'title', 200),
        category: readStr(f, 'category', 64),
        district: readStr(f, 'district', 64),
        status: readStr(f, 'status', 48),
        priority: readStr(f, 'priority', 32),
        nextHearingDate: readStr(f, 'nextHearingDate', 40) || undefined,
        additionalInfoRequested: readStr(f, 'additionalInfoRequested', 800) || undefined,
        citizenFollowUpResponse: readStr(f, 'citizenFollowUpResponse', 1200) || undefined,
        summary: readStr(f, 'summary', 2500),
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to reach Firestore to verify case ownership.',
    };
  }
}

export function buildVerifiedCaseContext(c: AuthorizedCaseContext): string {
  return [
    `Case ID: ${c.caseCode}`,
    c.title ? `Title: ${c.title}` : '',
    c.category ? `Category: ${c.category}` : '',
    c.district ? `District: ${c.district}` : '',
    c.status ? `Status: ${c.status} (Priority: ${c.priority || 'Normal'})` : '',
    c.nextHearingDate ? `Next Hearing Date: ${c.nextHearingDate}` : '',
    c.additionalInfoRequested ? `DLAO Additional Info Request: ${c.additionalInfoRequested}` : '',
    c.summary ? `Summary: ${c.summary}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export interface AuthorizedCaseDocumentMeta {
  caseId: string;
  docId: string;
  fileName: string;
  documentTitle: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
}

export type CaseDocumentLookupResult =
  | { ok: true; docMeta: AuthorizedCaseDocumentMeta }
  | { ok: false; status: 400 | 403 | 404 | 500 | 502; error: string };

/**
 * Fetches /cases/{caseId}/documents/{docId} from the named Firestore database
 * using the caller's Firebase ID token so firestore.rules enforces live case participation
 * and staff RBAC (`isDistrictManagement() || isCaseParticipantOnCase(caseId)`).
 */
export async function fetchAuthorizedFirestoreCaseDocument(
  idToken: string,
  caseId: string,
  docId: string
): Promise<CaseDocumentLookupResult> {
  const cleanCaseId = String(caseId || '').trim();
  const cleanDocId = String(docId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanCaseId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanDocId)) {
    return { ok: false, status: 400, error: 'Invalid caseId or docId format.' };
  }

  const cfg = getPublicFirebaseConfig();
  if (!cfg.projectId || !cfg.storageBucket) {
    return { ok: false, status: 500, error: 'Firebase storage configuration is incomplete.' };
  }

  const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/cases/${encodeURIComponent(
    cleanCaseId
  )}/documents/${encodeURIComponent(cleanDocId)}`;

  try {
    const res = await fetch(docUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(5000),
    });

    if (res.status === 403) {
      return {
        ok: false,
        status: 403,
        error: 'Forbidden: You are not authorized to access this case document.',
      };
    }
    if (res.status === 404) {
      return { ok: false, status: 404, error: 'Case document metadata was not found.' };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: 502,
        error: 'Unable to verify document authorization in Firestore.',
      };
    }

    const docJson = (await res.json()) as FirestoreRestDoc;
    const f = docJson.fields;
    return {
      ok: true,
      docMeta: {
        caseId: cleanCaseId,
        docId: cleanDocId,
        fileName: readStr(f, 'fileName', 200) || 'evidence_file',
        documentTitle: readStr(f, 'documentTitle', 200) || 'Case Document',
        mimeType: readStr(f, 'mimeType', 120),
        sizeBytes: readInt(f, 'sizeBytes'),
        storagePath: readStr(f, 'storagePath', 400),
        downloadUrl: readStr(f, 'downloadUrl', 2000),
      },
    };
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to reach Firestore to verify document authorization.',
    };
  }
}
