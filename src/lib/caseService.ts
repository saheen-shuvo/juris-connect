import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase.ts';
import { resolveInitialProfileRole } from './permissions.ts';
import {
  normalizeMimeType,
  validateFileForCaseStorage,
} from './storageValidation.ts';
import {
  executeValidatedCaseSubmission,
  validateCaseAiAnalysisForPersistence,
} from './aiValidation.ts';
import {
  FIELD_LIMITS,
  type AiCaseAnalysis,
  type AuditLog,
  type CaseCategory,
  type CaseDocumentRecord,
  type CaseFollowUpTask,
  type CasePriority,
  type CaseReferral,
  type CaseStatus,
  type CaseTimelineEvent,
  type CommitteeDecision,
  type CommitteeExceptionType,
  type DocumentOcrResult,
  type HumanDecisionStatus,
  type IntakeChannel,
  type InternalCaseNote,
  type InternalNoteType,
  type LegalCase,
  type MediationMode,
  type MediationSession,
  type MediationStatus,
  type ReferralStatus,
  type TimelineEventType,
  type UserPrivateInfo,
  type UserProfile,
  type UserRole,
} from '../types/legalbd.ts';



function safeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function clampText(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export async function generateSequentialCaseCode(): Promise<string> {
  const counterRef = doc(db, 'counters', 'cases');
  try {
    const seq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      if (!snap.exists()) {
        tx.set(counterRef, {
          lastSeq: 1,
          updatedAt: serverTimestamp(),
        });
        return 1;
      }
      const current = Number(snap.data()?.lastSeq || 0);
      const next = current + 1;
      tx.update(counterRef, {
        lastSeq: next,
        updatedAt: serverTimestamp(),
      });
      return next;
    });
    return `JC-2026-${String(seq).padStart(6, '0')}`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'counters/cases');
  }
}

const pendingEmailRegistrations = new Map<
  string,
  {
    displayName: string;
    district: string;
  }
>();
const inflightEnsureProfile = new Map<string, Promise<UserProfile>>();

export async function ensureUserProfile(
  user: User,
  overrideMeta?: {
    displayName?: string;
    district?: string;
  }
): Promise<UserProfile> {
  const activePromise = inflightEnsureProfile.get(user.uid);
  if (activePromise) {
    return activePromise;
  }

  const run = async (): Promise<UserProfile> => {
    const userRef = doc(db, 'users', user.uid);
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');
    try {
      const emailKey = (user.email || '').trim().toLowerCase();

      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const existingProfile = snap.data() as UserProfile;
        const emailKey = (user.email || '').trim().toLowerCase();
        const adminEmail = BOOTSTRAPPED_ADMIN_EMAIL.trim().toLowerCase();
        if (emailKey && emailKey === adminEmail) {
          if (existingProfile.role !== 'admin') {
            try {
              await updateDoc(userRef, { role: 'admin', updatedAt: serverTimestamp() });
              existingProfile.role = 'admin';
            } catch {
              // Non-fatal if rules temporarily block client update; backend will still recognize via bootstrap email
            }
          }
          try {
            const adminRef = doc(db, 'admins', user.uid);
            const adminSnap = await getDoc(adminRef);
            if (!adminSnap.exists()) {
              await setDoc(adminRef, {
                uid: user.uid,
                createdAt: serverTimestamp(),
              });
            }
          } catch {
            // Non-fatal
          }
        }
        // If an Admin pre-provisioned /users/{uid} before first sign-in, ensure /private/info exists
        try {
          const privateSnap = await getDoc(privateRef);
          if (!privateSnap.exists()) {
            const privateInfo: UserPrivateInfo = {
              uid: user.uid,
              email: (user.email || '').slice(0, 160),
              phone: '',
              nidLast4: '',
              address: '',
              safeContactPreferred: true,
              informedConsent: true,
              updatedAt: serverTimestamp(),
            };
            await setDoc(privateRef, privateInfo);
          }
        } catch {
          // Non-fatal: do not block login if private/info check encounters transient issue
        }
        return existingProfile;
      }

      const pendingMeta = emailKey ? pendingEmailRegistrations.get(emailKey) : undefined;
      if (pendingMeta && emailKey) {
        pendingEmailRegistrations.delete(emailKey);
      }

      const rawName =
        overrideMeta?.displayName?.trim() ||
        pendingMeta?.displayName?.trim() ||
        user.displayName?.trim() ||
        (user.email ? user.email.split('@')[0].trim() : '') ||
        'JurisConnect Citizen';
      const clampedName = clampText(rawName, FIELD_LIMITS.DISPLAY_NAME_MAX);
      const preferredName = clampedName.length >= 2 ? clampedName : 'JurisConnect Citizen';

      const assignedRole = resolveInitialProfileRole({
        email: user.email,
        emailVerified: user.emailVerified,
        bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
      });

      const rawDistrict =
        overrideMeta?.district?.trim() ||
        pendingMeta?.district?.trim() ||
        'Dhaka';
      const clampedDistrict = clampText(rawDistrict, FIELD_LIMITS.DISTRICT_MAX);
      const preferredDistrict = clampedDistrict.length >= 2 ? clampedDistrict : 'Dhaka';

      const initialProfile: UserProfile = {
        uid: user.uid,
        displayName: preferredName,
        role: assignedRole,
        district: preferredDistrict,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, initialProfile);

      const privateInfo: UserPrivateInfo = {
        uid: user.uid,
        email: (user.email || '').slice(0, 160),
        phone: '',
        nidLast4: '',
        address: '',
        safeContactPreferred: true,
        informedConsent: true,
        updatedAt: serverTimestamp(),
      };
      await setDoc(privateRef, privateInfo);

      if (assignedRole === 'admin') {
        try {
          const adminRef = doc(db, 'admins', user.uid);
          await setDoc(adminRef, {
            uid: user.uid,
            createdAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal
        }
      }
      return initialProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    } finally {
      inflightEnsureProfile.delete(user.uid);
    }
  };

  const promise = run();
  inflightEnsureProfile.set(user.uid, promise);
  return promise;
}

export async function registerCitizenWithEmail(params: {
  name: string;
  email: string;
  password: string;
  district: string;
}): Promise<UserProfile> {
  const cleanName = clampText(params.name, FIELD_LIMITS.DISPLAY_NAME_MAX);
  const cleanEmail = params.email.trim();
  const cleanDistrict = clampText(params.district || 'Dhaka', FIELD_LIMITS.DISTRICT_MAX) || 'Dhaka';

  if (cleanName.length < 2) {
    throw new Error('Name must be at least 2 characters.');
  }
  if (!cleanEmail) {
    throw new Error('Please enter a valid email address.');
  }
  if (params.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  pendingEmailRegistrations.set(cleanEmail.toLowerCase(), {
    displayName: cleanName,
    district: cleanDistrict,
  });

  try {
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
    await updateProfile(cred.user, { displayName: cleanName });
    return await ensureUserProfile(cred.user, {
      displayName: cleanName,
      district: cleanDistrict,
    });
  } catch (err) {
    pendingEmailRegistrations.delete(cleanEmail.toLowerCase());
    throw err;
  }
}

export async function loginWithEmail(params: {
  email: string;
  password: string;
  name?: string;
  district?: string;
}): Promise<UserProfile> {
  const cleanEmail = params.email.trim();
  if (!cleanEmail || !params.password) {
    throw new Error('Please enter both email and password.');
  }

  const cred = await signInWithEmailAndPassword(auth, cleanEmail, params.password);
  return await ensureUserProfile(cred.user, {
    displayName: params.name?.trim() || undefined,
    district: params.district?.trim() || undefined,
  });
}

export async function updateMyPrivateInfo(
  uid: string,
  payload: {
    phone: string;
    nidLast4: string;
    address: string;
    safeContactPreferred: boolean;
    informedConsent: boolean;
  }
): Promise<void> {
  const path = `users/${uid}/private/info`;
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      phone: clampText(payload.phone, 32),
      nidLast4: clampText(payload.nidLast4, 10),
      address: clampText(payload.address, 300),
      safeContactPreferred: Boolean(payload.safeContactPreferred),
      informedConsent: Boolean(payload.informedConsent),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function writeAuditLog(params: {
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
}): Promise<void> {
  const logId = safeId('log');
  const path = `auditLogs/${logId}`;
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      actorUid: params.actorUid,
      actorName: clampText(params.actorName, 120),
      actorRole: clampText(params.actorRole, 32),
      action: clampText(params.action, 120),
      targetType: clampText(params.targetType, 60),
      targetId: clampText(params.targetId, 128),
      details: clampText(params.details, 500),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitLegalCase(
  params: {
    applicantUid: string;
    applicantName: string;
    filedByUid?: string;
    filedByName?: string;
    filedByRole?: string;
    actorRole: string;
    channel: IntakeChannel;
    district: string;
    category: CaseCategory;
    priority: CasePriority;
    title: string;
    summary: string;
    consentConfirmed: boolean;
    safeContactPreferred?: boolean;
    safeContactWindow?: string;
    aiRiskLevel?: string;
    aiConfidence?: string;
    aiSummary?: string;
    aiNextSteps?: string;
    missingDocs?: string[];
    aiAnalysis?: AiCaseAnalysis;
  },
  deps?: {
    allocateCaseCode?: () => Promise<string>;
    persistCase?: (prepared: {
      caseId: string;
      caseCode: string;
      caseDoc: Record<string, unknown>;
    }) => Promise<void>;
  }
): Promise<{ id: string; caseCode: string }> {
  return executeValidatedCaseSubmission(params, {
    allocateCaseCode: deps?.allocateCaseCode ?? generateSequentialCaseCode,
    persistCase: async ({ cleanTitle, cleanSummary, sanitizedAiAnalysis, sanitizedMissingDocs, caseCode }) => {
      const caseId = safeId('case');
      const eventId = safeId('evt');
      const logId = safeId('log');

      const caseDocPayload: Record<string, unknown> = {
        caseCode,
        applicantUid: params.applicantUid,
        applicantName: clampText(params.applicantName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        ...(params.filedByUid ? { filedByUid: params.filedByUid } : {}),
        ...(params.filedByName ? { filedByName: clampText(params.filedByName, 120) } : {}),
        ...(params.filedByRole ? { filedByRole: clampText(params.filedByRole, 32) } : {}),
        channel: params.channel,
        district: clampText(params.district, FIELD_LIMITS.DISTRICT_MAX),
        category: params.category,
        priority: params.priority,
        status: 'Submitted' as CaseStatus,
        humanDecision: 'Pending' as HumanDecisionStatus,
        title: cleanTitle,
        summary: cleanSummary,
        eligibilityVerified: false,
        consentConfirmed: Boolean(params.consentConfirmed),
        safeContactPreferred: params.safeContactPreferred ?? true,
        ...(params.safeContactWindow
          ? { safeContactWindow: clampText(params.safeContactWindow, 120) }
          : {}),
        attachedDocCount: 0,
        ...(params.aiRiskLevel ? { aiRiskLevel: clampText(params.aiRiskLevel, 32) } : {}),
        ...(params.aiConfidence ? { aiConfidence: clampText(params.aiConfidence, 60) } : {}),
        ...(params.aiSummary ? { aiSummary: clampText(params.aiSummary, 1400) } : {}),
        ...(params.aiNextSteps ? { aiNextSteps: clampText(params.aiNextSteps, 750) } : {}),
        ...(sanitizedMissingDocs.length > 0 ? { missingDocs: sanitizedMissingDocs } : {}),
        ...(sanitizedAiAnalysis ? { aiAnalysis: sanitizedAiAnalysis } : {}),
      };

      if (deps?.persistCase) {
        await deps.persistCase({ caseId, caseCode, caseDoc: caseDocPayload });
        return { id: caseId, caseCode };
      }

      const batch = writeBatch(db);
      const caseRef = doc(db, 'cases', caseId);
      batch.set(caseRef, {
        ...caseDocPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const actorUid = params.filedByUid || params.applicantUid;
      const actorName = params.filedByName || params.applicantName;

      const timelineRef = doc(db, 'cases', caseId, 'timeline', eventId);
      batch.set(timelineRef, {
        caseId,
        caseOwnerUid: params.applicantUid,
        actorUid,
        actorName: clampText(actorName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        actorRole: clampText(params.actorRole, 32),
        eventType: 'Application' as TimelineEventType,
        note: `Application registered via ${params.channel} in ${params.district} DLAO (Case ID: ${caseCode}). Consent confirmed; queued for human officer review.`,
        createdAt: serverTimestamp(),
      });

      const auditRef = doc(db, 'auditLogs', logId);
      batch.set(auditRef, {
        actorUid,
        actorName: clampText(actorName, FIELD_LIMITS.DISPLAY_NAME_MAX),
        actorRole: clampText(params.actorRole, 32),
        action: 'CASE_SUBMITTED',
        targetType: 'LegalCase',
        targetId: caseCode,
        details: `Submitted ${params.category} application via ${params.channel} (${params.district}).`,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        return { id: caseId, caseCode };
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `cases/${caseId}`);
      }
    },
  });
}

async function readFileAsBase64(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || '');
      resolve(raw.includes(',') ? raw.split(',')[1] : raw);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file for upload.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadCaseDocument(params: {
  caseId: string;
  caseCode?: string;
  caseOwnerUid?: string;
  file: File;
  documentTitle?: string;
  actorUid?: string;
  actorName?: string;
  actorRole?: string;
  ocrResult?: DocumentOcrResult | null;
}): Promise<CaseDocumentRecord> {
  const currentUser = auth.currentUser;
  if (!currentUser || (params.actorUid && currentUser.uid !== params.actorUid)) {
    throw new Error('Authentication required before uploading case evidence.');
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(params.caseId)) {
    throw new Error('Invalid case identifier for document upload.');
  }

  const validation = await validateFileForCaseStorage(params.file, 'all');
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const base64Data = await readFileAsBase64(params.file);
  const clientUploadId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const idToken = await currentUser.getIdToken();

  const res = await fetch(`/api/storage/documents/${encodeURIComponent(params.caseId)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      fileName: params.file.name,
      mimeType: validation.mimeType,
      base64Data,
      documentTitle: params.documentTitle?.trim() || undefined,
      ocrResult: params.ocrResult || undefined,
      clientUploadId,
    }),
  });

  if (!res.ok) {
    let errMsg = `Case document upload failed (${res.status}).`;
    try {
      const errData = (await res.json()) as { error?: string };
      if (errData?.error) errMsg = errData.error;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errMsg);
  }

  return (await res.json()) as CaseDocumentRecord;
}

export async function fetchAuthorizedCaseDocumentBlob(
  docRecord: CaseDocumentRecord
): Promise<{ blob: Blob; mimeType: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to view or download case documents.');
  }

  const idToken = await currentUser.getIdToken();
  const res = await fetch(
    `/api/storage/documents/${encodeURIComponent(docRecord.caseId)}/${encodeURIComponent(docRecord.id)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    }
  );

  if (!res.ok) {
    let errMsg = `Unable to open document (${res.status}).`;
    try {
      const errData = (await res.json()) as { error?: string };
      if (errData?.error) errMsg = errData.error;
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const mimeType =
    normalizeMimeType(res.headers.get('Content-Type') || blob.type || docRecord.mimeType) ||
    docRecord.mimeType;
  return { blob, mimeType };
}

export async function addCaseTimelineEvent(params: {
  caseId: string;
  caseCode: string;
  caseOwnerUid: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  eventType: TimelineEventType;
  note: string;
  documentTitle?: string;
}): Promise<void> {
  const eventId = safeId('evt');
  const path = `cases/${params.caseId}/timeline/${eventId}`;
  try {
    await setDoc(doc(db, 'cases', params.caseId, 'timeline', eventId), {
      caseId: params.caseId,
      caseOwnerUid: params.caseOwnerUid,
      actorUid: params.actorUid,
      actorName: clampText(params.actorName, FIELD_LIMITS.DISPLAY_NAME_MAX),
      actorRole: clampText(params.actorRole, 32),
      eventType: params.eventType,
      note: clampText(params.note, FIELD_LIMITS.NOTE_MAX),
      ...(params.documentTitle ? { documentTitle: clampText(params.documentTitle, 160) } : {}),
      createdAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: `TIMELINE_${params.eventType.toUpperCase()}`,
      targetType: 'LegalCase',
      targetId: params.caseCode,
      details: clampText(params.note, 220),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addInternalCaseNote(params: {
  caseId: string;
  caseCode: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  noteType: InternalNoteType;
  content: string;
}): Promise<void> {
  const noteId = safeId('note');
  const path = `cases/${params.caseId}/internalNotes/${noteId}`;
  try {
    await setDoc(doc(db, 'cases', params.caseId, 'internalNotes', noteId), {
      caseId: params.caseId,
      authorUid: params.actorUid,
      authorName: clampText(params.actorName, 120),
      authorRole: clampText(params.actorRole, 32),
      noteType: params.noteType,
      content: clampText(params.content, 1900),
      createdAt: serverTimestamp(),
    });

    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: `INTERNAL_${params.noteType.toUpperCase()}`,
      targetType: 'LegalCase',
      targetId: params.caseCode,
      details: `Recorded confidential ${params.noteType.replace('_', ' ')} (hidden from citizen).`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createCaseTask(params: {
  caseId: string;
  caseCode: string;
  title: string;
  assignedToName: string;
  dueDate: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<void> {
  const taskId = safeId('task');
  const path = `cases/${params.caseId}/tasks/${taskId}`;
  try {
    await setDoc(doc(db, 'cases', params.caseId, 'tasks', taskId), {
      caseId: params.caseId,
      caseCode: params.caseCode,
      title: clampText(params.title, 200),
      assignedToName: clampText(params.assignedToName, 120),
      dueDate: clampText(params.dueDate, 40),
      status: 'Open',
      createdByUid: params.actorUid,
      createdByName: clampText(params.actorName, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: 'FOLLOWUP_TASK_CREATED',
      targetType: 'LegalCase',
      targetId: params.caseCode,
      details: `Assigned task "${clampText(params.title, 100)}" due ${params.dueDate}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCaseTaskStatus(params: {
  caseId: string;
  caseCode: string;
  taskId: string;
  status: 'Open' | 'In Progress' | 'Completed';
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<void> {
  const path = `cases/${params.caseId}/tasks/${params.taskId}`;
  try {
    await updateDoc(doc(db, 'cases', params.caseId, 'tasks', params.taskId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: 'FOLLOWUP_TASK_UPDATED',
      targetType: 'LegalCase',
      targetId: params.caseCode,
      details: `Task status updated to ${params.status}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCaseWorkflow(params: {
  caseItem: LegalCase;
  actorUid: string;
  actorName: string;
  actorRole: string;
  updates: Partial<{
    status: CaseStatus;
    priority: CasePriority;
    eligibilityVerified: boolean;
    assignedLawyerUid: string;
    assignedLawyerName: string;
    assignedCaseSupportUid: string;
    assignedCaseSupportName: string;
    assignedMediatorUid: string;
    assignedMediatorName: string;
    nextHearingDate: string;
    humanDecision: HumanDecisionStatus;
    humanDecisionBy: string;
    humanDecisionAt: string;
    aiDecisionOverride: boolean;
    aiOverrideReason: string;
    additionalInfoRequested: string;
    aiRiskLevel: string;
    aiConfidence: string;
    aiSummary: string;
    aiNextSteps: string;
    missingDocs: string[];
    aiAnalysis: AiCaseAnalysis;
  }>;
  timelineNote: string;
  eventType: TimelineEventType;
}): Promise<void> {
  const path = `cases/${params.caseItem.id}`;
  try {
    const cleanUpdates: Record<string, unknown> = {
      ...params.updates,
      updatedAt: serverTimestamp(),
    };
    if (params.updates.aiAnalysis !== undefined) {
      cleanUpdates.aiAnalysis = validateCaseAiAnalysisForPersistence(params.updates.aiAnalysis);
    }
    if (params.updates.aiRiskLevel !== undefined) {
      cleanUpdates.aiRiskLevel = clampText(String(params.updates.aiRiskLevel), 32);
    }
    if (params.updates.aiConfidence !== undefined) {
      cleanUpdates.aiConfidence = clampText(String(params.updates.aiConfidence), 60);
    }
    if (params.updates.aiSummary !== undefined) {
      cleanUpdates.aiSummary = clampText(String(params.updates.aiSummary), 1400);
    }
    if (params.updates.aiNextSteps !== undefined) {
      cleanUpdates.aiNextSteps = clampText(String(params.updates.aiNextSteps), 750);
    }
    if (params.updates.missingDocs) {
      cleanUpdates.missingDocs = params.updates.missingDocs
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .slice(0, FIELD_LIMITS.MISSING_DOCS_MAX)
        .map((d) => d.trim().slice(0, 140));
    }

    await updateDoc(doc(db, 'cases', params.caseItem.id), cleanUpdates);

    await addCaseTimelineEvent({
      caseId: params.caseItem.id,
      caseCode: params.caseItem.caseCode,
      caseOwnerUid: params.caseItem.applicantUid,
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      eventType: params.eventType,
      note: params.timelineNote,
    });

    if (params.updates.aiDecisionOverride && params.updates.aiOverrideReason) {
      await addInternalCaseNote({
        caseId: params.caseItem.id,
        caseCode: params.caseItem.caseCode,
        actorUid: params.actorUid,
        actorName: params.actorName,
        actorRole: params.actorRole,
        noteType: 'ai_override',
        content: `AI Override Reason: ${params.updates.aiOverrideReason}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitCitizenFollowUp(params: {
  caseItem: LegalCase;
  responseText: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<void> {
  const path = `cases/${params.caseItem.id}`;
  const cleanText = clampText(params.responseText, 1400);
  if (cleanText.length < 3) {
    throw new Error('Please enter your response before submitting.');
  }
  try {
    await updateDoc(doc(db, 'cases', params.caseItem.id), {
      citizenFollowUpResponse: cleanText,
      status:
        params.caseItem.status === 'Info Requested'
          ? ('Under Review' as CaseStatus)
          : params.caseItem.status,
      updatedAt: serverTimestamp(),
    });
    await addCaseTimelineEvent({
      caseId: params.caseItem.id,
      caseCode: params.caseItem.caseCode,
      caseOwnerUid: params.caseItem.applicantUid,
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      eventType: 'Document',
      note: `Applicant submitted requested follow-up information: ${cleanText}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function scheduleMediationSession(params: {
  caseItem: LegalCase;
  actorUid: string;
  actorName: string;
  actorRole: string;
  mediatorUid: string;
  mediatorName: string;
  scheduledAt: string;
  mode: MediationMode;
}): Promise<string> {
  const mediationId = safeId('med');
  const batch = writeBatch(db);

  batch.set(doc(db, 'mediations', mediationId), {
    caseId: params.caseItem.id,
    caseCode: params.caseItem.caseCode,
    applicantUid: params.caseItem.applicantUid,
    district: params.caseItem.district,
    mediatorUid: params.mediatorUid,
    mediatorName: clampText(params.mediatorName, 120),
    scheduledAt: clampText(params.scheduledAt, 40),
    mode: params.mode,
    status: 'Scheduled' as MediationStatus,
    citizenConfirmed: false,
    respondentConfirmed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'cases', params.caseItem.id), {
    status: 'Mediation' as CaseStatus,
    assignedMediatorUid: params.mediatorUid,
    assignedMediatorName: clampText(params.mediatorName, 120),
    updatedAt: serverTimestamp(),
  });

  const evtId = safeId('evt');
  batch.set(doc(db, 'cases', params.caseItem.id, 'timeline', evtId), {
    caseId: params.caseItem.id,
    caseOwnerUid: params.caseItem.applicantUid,
    actorUid: params.actorUid,
    actorName: clampText(params.actorName, 120),
    actorRole: clampText(params.actorRole, 32),
    eventType: 'Mediation' as TimelineEventType,
    note: `Digital mediation (${params.mode}) scheduled for ${params.scheduledAt} with ${params.mediatorName}.`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: 'MEDIATION_SCHEDULED',
      targetType: 'MediationSession',
      targetId: params.caseItem.caseCode,
      details: `Scheduled ${params.mode} mediation at ${params.scheduledAt}.`,
    });
    return mediationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `mediations/${mediationId}`);
  }
}

export async function updateMediationSession(params: {
  session: MediationSession;
  actorUid: string;
  actorName: string;
  actorRole: string;
  updates: Partial<{
    status: MediationStatus;
    citizenConfirmed: boolean;
    respondentConfirmed: boolean;
    settlementTerms: string;
  }>;
}): Promise<void> {
  const path = `mediations/${params.session.id}`;
  try {
    await updateDoc(doc(db, 'mediations', params.session.id), {
      ...params.updates,
      ...(params.updates.settlementTerms
        ? { settlementTerms: clampText(params.updates.settlementTerms, FIELD_LIMITS.SETTLEMENT_MAX) }
        : {}),
      updatedAt: serverTimestamp(),
    });

    if (params.updates.status === 'Settled') {
      await updateDoc(doc(db, 'cases', params.session.caseId), {
        status: 'Resolved' as CaseStatus,
        updatedAt: serverTimestamp(),
      });
      await addCaseTimelineEvent({
        caseId: params.session.caseId,
        caseCode: params.session.caseCode,
        caseOwnerUid: params.session.applicantUid,
        actorUid: params.actorUid,
        actorName: params.actorName,
        actorRole: params.actorRole,
        eventType: 'Resolution',
        note: `Mediation outcome recorded by human mediator. Terms: ${clampText(
          params.updates.settlementTerms || 'Mutual agreement recorded in session.',
          400
        )}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createInterDistrictReferral(params: {
  caseItem: LegalCase;
  toDistrict: string;
  reason: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<string> {
  const referralId = safeId('ref');
  const batch = writeBatch(db);

  batch.set(doc(db, 'referrals', referralId), {
    caseId: params.caseItem.id,
    caseCode: params.caseItem.caseCode,
    fromDistrict: params.caseItem.district,
    toDistrict: clampText(params.toDistrict, 60),
    reason: clampText(params.reason, FIELD_LIMITS.REASON_MAX),
    requestedByUid: params.actorUid,
    requestedByName: clampText(params.actorName, 120),
    status: 'Pending' as ReferralStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'cases', params.caseItem.id), {
    status: 'Referred' as CaseStatus,
    updatedAt: serverTimestamp(),
  });

  const evtId = safeId('evt');
  batch.set(doc(db, 'cases', params.caseItem.id, 'timeline', evtId), {
    caseId: params.caseItem.id,
    caseOwnerUid: params.caseItem.applicantUid,
    actorUid: params.actorUid,
    actorName: clampText(params.actorName, 120),
    actorRole: clampText(params.actorRole, 32),
    eventType: 'Referral' as TimelineEventType,
    note: `Inter-district referral initiated from ${params.caseItem.district} to ${params.toDistrict}: ${clampText(params.reason, 280)}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: 'INTER_DISTRICT_REFERRAL',
      targetType: 'CaseReferral',
      targetId: params.caseItem.caseCode,
      details: `Referred from ${params.caseItem.district} to ${params.toDistrict}.`,
    });
    return referralId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `referrals/${referralId}`);
  }
}

export async function respondToReferral(params: {
  referral: CaseReferral;
  newStatus: ReferralStatus;
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<void> {
  const path = `referrals/${params.referral.id}`;
  try {
    await updateDoc(doc(db, 'referrals', params.referral.id), {
      status: params.newStatus,
      acknowledgedByName: clampText(params.actorName, 120),
      updatedAt: serverTimestamp(),
    });

    if (params.newStatus === 'Accepted' || params.newStatus === 'Completed') {
      await updateDoc(doc(db, 'cases', params.referral.caseId), {
        transferredFromDistrict: params.referral.fromDistrict,
        district: params.referral.toDistrict,
        status: 'Under Review' as CaseStatus,
        updatedAt: serverTimestamp(),
      });
    }

    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: `REFERRAL_${params.newStatus.toUpperCase()}`,
      targetType: 'CaseReferral',
      targetId: params.referral.caseCode,
      details: `${params.newStatus} transfer from ${params.referral.fromDistrict} to ${params.referral.toDistrict}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createCommitteeDecision(params: {
  title: string;
  district: string;
  meetingDate: string;
  resolution: string;
  exceptionType: CommitteeExceptionType;
  actorUid: string;
  actorName: string;
  actorRole: string;
}): Promise<void> {
  const id = safeId('dec');
  const path = `committeeDecisions/${id}`;
  try {
    await setDoc(doc(db, 'committeeDecisions', id), {
      title: clampText(params.title, 160),
      district: clampText(params.district, 60),
      meetingDate: clampText(params.meetingDate, 40),
      resolution: clampText(params.resolution, 1200),
      exceptionType: params.exceptionType,
      status: 'Open',
      createdByUid: params.actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole,
      action: 'COMMITTEE_DECISION_LOGGED',
      targetType: 'CommitteeDecision',
      targetId: id,
      details: `${params.exceptionType} in ${params.district}: ${clampText(params.title, 120)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserRoleByAdmin(params: {
  targetUid: string;
  newRole: UserRole;
  displayName?: string;
  district?: string;
  specialization?: string;
  barCouncilId?: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Administrator authentication is required.');
  }
  const idToken = await currentUser.getIdToken();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(params.targetUid)}/role`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      newRole: params.newRole,
      displayName: params.displayName,
      district: params.district,
      specialization: params.specialization,
      barCouncilId: params.barCouncilId,
      actorName: params.actorName,
    }),
  });

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Role update failed (${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(
      (typeof data.error === 'string' && data.error) || `Unable to update role (${res.status}).`
    );
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('jurisconnect:refresh-users'));
  }
}

export async function deleteUserByAdmin(targetUid: string): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Administrator authentication is required.');
  }
  const idToken = await currentUser.getIdToken();
  const res = await fetch(`/api/admin/users/${encodeURIComponent(targetUid)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`User deletion failed (${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(
      (typeof data.error === 'string' && data.error) || `Unable to delete user (${res.status}).`
    );
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('jurisconnect:refresh-users'));
  }
}


// Subscriptions with safe query constraints & error handling
export function subscribeCases(
  uid: string,
  hasDistrictAccess: boolean,
  isAdmin: boolean,
  userDistrict: string,
  onData: (cases: LegalCase[]) => void
): Unsubscribe {
  const q = isAdmin
    ? query(collection(db, 'cases'), orderBy('createdAt', 'desc'))
    : hasDistrictAccess
      ? query(collection(db, 'cases'), where('district', '==', userDistrict || 'Dhaka'))
      : query(collection(db, 'cases'), where('applicantUid', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      let items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LegalCase, 'id'>) }));
      if (hasDistrictAccess && !isAdmin) {
        const cleanTarget = (userDistrict || 'Dhaka').trim().toLowerCase();
        items = items.filter((c) => (c.district || '').trim().toLowerCase() === cleanTarget);
      }
      items.sort((a, b) => {
        const tA = (a.createdAt as unknown as { toMillis?: () => number })?.toMillis?.() || 0;
        const tB = (b.createdAt as unknown as { toMillis?: () => number })?.toMillis?.() || 0;
        return tB - tA;
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'cases');
    }
  );
}

export function subscribeAssignedCases(
  uid: string,
  field: 'assignedLawyerUid' | 'assignedMediatorUid' | 'filedByUid',
  onData: (cases: LegalCase[]) => void
): Unsubscribe {
  const q = query(collection(db, 'cases'), where(field, '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LegalCase, 'id'>) }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'cases');
    }
  );
}

export function subscribeCaseTimeline(
  caseId: string,
  onData: (events: CaseTimelineEvent[]) => void
): Unsubscribe {
  const q = query(collection(db, 'cases', caseId, 'timeline'), orderBy('createdAt', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CaseTimelineEvent, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `cases/${caseId}/timeline`);
    }
  );
}

export function subscribeCaseDocuments(
  caseId: string,
  onData: (docs: CaseDocumentRecord[]) => void
): Unsubscribe {
  const q = query(collection(db, 'cases', caseId, 'documents'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CaseDocumentRecord, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `cases/${caseId}/documents`);
    }
  );
}

export function subscribeInternalCaseNotes(
  caseId: string,
  onData: (notes: InternalCaseNote[]) => void
): Unsubscribe {
  const q = query(collection(db, 'cases', caseId, 'internalNotes'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<InternalCaseNote, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `cases/${caseId}/internalNotes`);
    }
  );
}

export function subscribeCaseTasks(
  caseId: string,
  onData: (tasks: CaseFollowUpTask[]) => void
): Unsubscribe {
  const q = query(collection(db, 'cases', caseId, 'tasks'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CaseFollowUpTask, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, `cases/${caseId}/tasks`);
    }
  );
}

export function subscribeMediations(
  uid: string,
  hasDistrictAccess: boolean,
  isAdmin: boolean,
  userDistrict: string,
  onData: (sessions: MediationSession[]) => void
): Unsubscribe {
  const q = isAdmin || hasDistrictAccess
    ? query(collection(db, 'mediations'))
    : query(collection(db, 'mediations'), where('applicantUid', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      let items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MediationSession, 'id'>),
      }));
      if (hasDistrictAccess && !isAdmin) {
        const cleanTarget = (userDistrict || 'Dhaka').trim().toLowerCase();
        items = items.filter((m) => (m.district || '').trim().toLowerCase() === cleanTarget);
      }
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'mediations');
    }
  );
}

export function subscribeReferrals(
  uid: string,
  hasDistrictAccess: boolean,
  isAdmin: boolean,
  userDistrict: string,
  onData: (referrals: CaseReferral[]) => void
): Unsubscribe {
  const q = isAdmin || hasDistrictAccess
    ? query(collection(db, 'referrals'))
    : query(collection(db, 'referrals'), where('requestedByUid', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      let items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CaseReferral, 'id'>),
      }));
      if (hasDistrictAccess && !isAdmin) {
        const cleanTarget = (userDistrict || 'Dhaka').trim().toLowerCase();
        items = items.filter(
          (r) =>
            (r.fromDistrict || '').trim().toLowerCase() === cleanTarget ||
            (r.toDistrict || '').trim().toLowerCase() === cleanTarget
        );
      }
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'referrals');
    }
  );
}

export function subscribeCommitteeDecisions(
  uid: string,
  hasDistrictAccess: boolean,
  isAdmin: boolean,
  userDistrict: string,
  onData: (decisions: CommitteeDecision[]) => void
): Unsubscribe {
  const q = isAdmin || hasDistrictAccess
    ? query(collection(db, 'committeeDecisions'))
    : query(collection(db, 'committeeDecisions'), where('createdByUid', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      let items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CommitteeDecision, 'id'>),
      }));
      if (hasDistrictAccess && !isAdmin) {
        const cleanTarget = (userDistrict || 'Dhaka').trim().toLowerCase();
        items = items.filter((d) => (d.district || '').trim().toLowerCase() === cleanTarget);
      }
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'committeeDecisions');
    }
  );
}

export function subscribeAuditLogs(
  uid: string,
  hasDistrictAccess: boolean,
  isAdmin: boolean,
  _userDistrict: string,
  onData: (logs: AuditLog[]) => void
): Unsubscribe {
  const q = isAdmin || hasDistrictAccess
    ? query(collection(db, 'auditLogs'))
    : query(collection(db, 'auditLogs'), where('actorUid', '==', uid));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AuditLog, 'id'>),
      }));
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'auditLogs');
    }
  );
}

export function subscribeStaffRoster(onData: (staff: UserProfile[]) => void): Unsubscribe {
  let active = true;
  const poll = async () => {
    const currentUser = auth.currentUser;
    if (!currentUser || !active) return;
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/staff/roster', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (res.ok && active) {
        const data = (await res.json()) as UserProfile[];
        onData(data);
      } else if (res.status === 403 || res.status === 401) {
        onData([]);
      }
    } catch {
      // ignore network errors
    }
  };
  poll();
  const interval = setInterval(poll, 15000);
  return () => {
    active = false;
    clearInterval(interval);
  };
}

export type AdminDirectoryErrorKind = 'unauthenticated' | 'unauthorized' | 'server_error';

export interface AdminDirectoryStatus {
  loading: boolean;
  error: string | null;
  errorKind?: AdminDirectoryErrorKind | null;
}

export function subscribeAllUsersForAdmin(
  onData: (users: UserProfile[]) => void,
  onStatus?: (status: AdminDirectoryStatus) => void,
  options?: { isAdminUser?: boolean }
): Unsubscribe {
  let active = true;
  let hasLoadedOnce = false;

  const fetchDirectFirestoreFallback = async (): Promise<UserProfile[]> => {
    const snap = await getDocs(collection(db, 'users'));
    const list: UserProfile[] = snap.docs.map((d) => {
      const data = d.data() as Partial<UserProfile>;
      return {
        uid: (data.uid || d.id).trim(),
        displayName: (data.displayName || 'JurisConnect User').trim(),
        role: (data.role || 'citizen') as UserRole,
        district: (data.district || 'Dhaka').trim(),
        specialization: data.specialization || undefined,
        barCouncilId: data.barCouncilId || undefined,
      };
    });
    list.sort((a, b) => {
      const nameCmp = a.displayName.localeCompare(b.displayName, undefined, {
        sensitivity: 'base',
      });
      return nameCmp !== 0 ? nameCmp : a.uid.localeCompare(b.uid);
    });
    return list;
  };

  const extractResponseError = async (res: Response): Promise<string> => {
    const fallback = `Unable to load user directory (HTTP ${res.status}).`;
    try {
      const rawText = await res.text();
      if (!rawText.trim()) return fallback;
      try {
        const parsed = JSON.parse(rawText) as { error?: unknown; message?: unknown };
        if (typeof parsed.error === 'string' && parsed.error.trim()) {
          return parsed.error.trim();
        }
        if (typeof parsed.message === 'string' && parsed.message.trim()) {
          return parsed.message.trim();
        }
      } catch {
        const cleanSnippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (cleanSnippet && cleanSnippet.length <= 200) {
          return `${fallback} ${cleanSnippet}`;
        }
      }
    } catch {
      // Ignore unreadable body
    }
    return fallback;
  };

  const poll = async (isInitialOrManual = false) => {
    const currentUser = auth.currentUser;
    if (!currentUser || !active) return;

    if (isInitialOrManual || !hasLoadedOnce) {
      onStatus?.({ loading: true, error: null, errorKind: null });
    }

    try {
      let idToken = await currentUser.getIdToken();
      let res = await fetch('/api/admin/users', {
        headers: { Authorization: `Bearer ${idToken}` },
      });

      // Retry once with a forced ID token refresh in case emailVerified / session claims changed recently
      if ((res.status === 401 || res.status === 403) && active) {
        try {
          const refreshedToken = await currentUser.getIdToken(true);
          if (refreshedToken && refreshedToken !== idToken) {
            idToken = refreshedToken;
            res = await fetch('/api/admin/users', {
              headers: { Authorization: `Bearer ${idToken}` },
            });
          }
        } catch {
          // Proceed with original auth response handling
        }
      }

      if (!active) return;

      if (res.ok) {
        const data = (await res.json()) as UserProfile[];
        if (!active) return;
        hasLoadedOnce = true;
        onData(Array.isArray(data) ? data : []);
        onStatus?.({ loading: false, error: null, errorKind: null });
        return;
      }

      const serverError = await extractResponseError(res);

      if (res.status === 401 || res.status === 403) {
        onData([]);
        onStatus?.({
          loading: false,
          error: serverError,
          errorKind: res.status === 401 ? 'unauthenticated' : 'unauthorized',
        });
        return;
      }

      // Non-auth 5xx server/proxy error: verified admins can read /users directly via Firestore SDK (gated by firestore.rules)
      if (options?.isAdminUser) {
        try {
          const fallbackUsers = await fetchDirectFirestoreFallback();
          if (!active) return;
          hasLoadedOnce = true;
          onData(fallbackUsers);
          onStatus?.({ loading: false, error: null, errorKind: null });
          return;
        } catch (fallbackErr) {
          if (!active) return;
          const fallbackMsg =
            fallbackErr instanceof Error && fallbackErr.message
              ? fallbackErr.message
              : serverError;
          onStatus?.({ loading: false, error: fallbackMsg, errorKind: 'server_error' });
          return;
        }
      }

      onStatus?.({ loading: false, error: serverError, errorKind: 'server_error' });
    } catch (err) {
      if (!active) return;
      const networkMsg =
        err instanceof Error && err.message
          ? err.message
          : 'Network error while loading user directory.';

      if (options?.isAdminUser) {
        try {
          const fallbackUsers = await fetchDirectFirestoreFallback();
          if (!active) return;
          hasLoadedOnce = true;
          onData(fallbackUsers);
          onStatus?.({ loading: false, error: null, errorKind: null });
          return;
        } catch {
          // Fall through to report original error cleanly
        }
      }

      onStatus?.({ loading: false, error: networkMsg, errorKind: 'server_error' });
    }
  };

  void poll(true);
  const interval = setInterval(() => {
    void poll(false);
  }, 15000);
  const handleRefresh = () => {
    void poll(true);
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('jurisconnect:refresh-users', handleRefresh);
  }
  return () => {
    active = false;
    clearInterval(interval);
    if (typeof window !== 'undefined') {
      window.removeEventListener('jurisconnect:refresh-users', handleRefresh);
    }
  };
}

export async function lookupCaseByCode(
  caseCode: string,
  options?: { hasDistrictAccess?: boolean; isAdmin?: boolean; userDistrict?: string }
): Promise<LegalCase | null> {
  const clean = caseCode.trim().toUpperCase();
  if (!clean || !/^[A-Z0-9-]{4,32}$/.test(clean)) return null;

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to look up live case records.');
  }

  if (options?.isAdmin) {
    const q = query(collection(db, 'cases'), where('caseCode', '==', clean));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const docSnap = snap.docs[0];
    return { id: docSnap.id, ...(docSnap.data() as Omit<LegalCase, 'id'>) };
  }

  if (options?.hasDistrictAccess) {
    const cleanDistrict = (options.userDistrict || 'Dhaka').trim();
    const q = query(collection(db, 'cases'), where('district', '==', cleanDistrict));
    const snap = await getDocs(q);
    const matched = snap.docs.find(
      (d) => String(d.data().caseCode || '').trim().toUpperCase() === clean
    );
    return matched ? { id: matched.id, ...(matched.data() as Omit<LegalCase, 'id'>) } : null;
  }

  const uid = currentUser.uid;
  const participantFields = [
    'applicantUid',
    'filedByUid',
    'assignedLawyerUid',
    'assignedMediatorUid',
  ] as const;

  for (const field of participantFields) {
    try {
      const q = query(collection(db, 'cases'), where(field, '==', uid));
      const snap = await getDocs(q);
      const matched = snap.docs.find(
        (d) => String(d.data().caseCode || '').trim().toUpperCase() === clean
      );
      if (matched) {
        return { id: matched.id, ...(matched.data() as Omit<LegalCase, 'id'>) };
      }
    } catch {
      // Continue checking remaining authorized participant scopes
    }
  }

  return null;
}

export async function seedDemoDataset(user: User, userProfile: UserProfile): Promise<void> {
  const isStaffUser =
    (user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) ||
    userProfile.role === 'dlao' ||
    userProfile.role === 'chairman';

  const demoTemplates: Array<{
    district: string;
    channel: IntakeChannel;
    category: CaseCategory;
    priority: CasePriority;
    status: CaseStatus;
    title: string;
    summary: string;
    aiRiskLevel: string;
    aiSummary: string;
    missingDocs: string[];
  }> = [
    {
      district: 'Dhaka',
      channel: 'Helpline-16699',
      category: 'Domestic Violence',
      priority: 'Urgent',
      status: 'Submitted',
      title: '[Demo] Urgent Protection & Maintenance Petition — Mirpur Section 11',
      summary:
        'Fictional demonstration case: Applicant seeks legal protection and monthly maintenance under the Domestic Violence (Prevention and Protection) Act 2010 following repeated threats and eviction from matrimonial residence.',
      aiRiskLevel: 'Critical',
      aiSummary:
        'Immediate safety risk identified. Recommended for urgent human DLAO review and protection petition.',
      missingDocs: ['Copy of Kabinnama', 'GD / Police Report Copy', 'NID Photocopy'],
    },
    {
      district: 'Rajshahi',
      channel: 'USSD-*16699#',
      category: 'Land & Property',
      priority: 'Normal',
      status: 'Submitted',
      title: '[Demo] Homestead Boundary Encroachment — Paba Upazila',
      summary:
        'Fictional demonstration case: Elderly widow applied via *16699# USSD menu seeking legal assistance against unlawful boundary fencing blocking access to inherited 12-decimal homestead plot.',
      aiRiskLevel: 'Moderate',
      aiSummary:
        'Requires RS/BS Khatian verification and local Union Parishad mediation assessment.',
      missingDocs: ['RS/BS Khatian (Porcha)', 'Upazila Land Tax Receipt', 'UP Chairman Certificate'],
    },
  ];

  for (const c of demoTemplates) {
    const code = await generateSequentialCaseCode();
    const caseId = safeId('demo');
    const evtId = safeId('evt');
    const batch = writeBatch(db);

    batch.set(doc(db, 'cases', caseId), {
      caseCode: code,
      applicantUid: user.uid,
      applicantName: userProfile.displayName,
      channel: c.channel,
      district: c.district,
      category: c.category,
      priority: c.priority,
      status: c.status,
      humanDecision: 'Pending' as HumanDecisionStatus,
      title: c.title,
      summary: c.summary,
      eligibilityVerified: false,
      consentConfirmed: true,
      safeContactPreferred: true,
      attachedDocCount: 0,
      aiRiskLevel: c.aiRiskLevel,
      aiSummary: c.aiSummary,
      missingDocs: c.missingDocs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'cases', caseId, 'timeline', evtId), {
      caseId,
      caseOwnerUid: user.uid,
      actorUid: user.uid,
      actorName: userProfile.displayName,
      actorRole: userProfile.role,
      eventType: 'Application',
      note: `Fictional demo case (${code}) created via ${c.channel} in ${c.district}.`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  }

  if (isStaffUser) {
    await writeAuditLog({
      actorUid: user.uid,
      actorName: userProfile.displayName,
      actorRole: userProfile.role,
      action: 'DEMO_CASES_SEEDED',
      targetType: 'System',
      targetId: 'JurisConnect-Demo',
      details: 'Added 2 clearly labeled fictional demo cases using sequential Case IDs.',
    });
  }
}
