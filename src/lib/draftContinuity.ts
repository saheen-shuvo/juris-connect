import {
  BD_DISTRICTS,
  CASE_CATEGORIES,
  FIELD_LIMITS,
  INTAKE_CHANNELS,
  type AiCaseAnalysis,
  type ApplicationDraft,
  type BanglaIntakeResult,
  type CaseCategory,
  type CasePriority,
  type IntakeChannel,
  type PublicHelplineAssistResult,
  type UserRole,
} from '../types/legalbd.ts';
import { validateCaseAiAnalysisForPersistence } from './aiValidation.ts';
import { canSubmitCitizenDraft, getDefaultTabForRole } from './permissions.ts';

const INTAKE_CHANNEL_SET = new Set<string>(INTAKE_CHANNELS);
const CASE_CATEGORY_SET = new Set<string>(CASE_CATEGORIES);
const PRIORITY_SET = new Set<string>(['Normal', 'High', 'Urgent']);

export function normalizeDistrictValue(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, FIELD_LIMITS.DISTRICT_MAX);
  if (!trimmed) return undefined;
  const canonical = BD_DISTRICTS.find((d) => d.toLowerCase() === trimmed.toLowerCase());
  return canonical || trimmed;
}

export function normalizeIntakeChannel(raw: unknown): IntakeChannel | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (INTAKE_CHANNEL_SET.has(trimmed)) {
    return trimmed as IntakeChannel;
  }
  return undefined;
}

export function normalizeCaseCategory(raw: unknown): CaseCategory | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (CASE_CATEGORY_SET.has(trimmed)) {
    return trimmed as CaseCategory;
  }
  return undefined;
}

export function normalizeCasePriority(raw: unknown): CasePriority | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (PRIORITY_SET.has(trimmed)) {
    return trimmed as CasePriority;
  }
  return undefined;
}

function safeNormalizeAiAnalysis(raw: unknown): AiCaseAnalysis | null {
  if (!raw || typeof raw !== 'object') return null;
  try {
    return validateCaseAiAnalysisForPersistence(raw);
  } catch {
    return null;
  }
}

/**
 * Normalizes an ApplicationDraft strictly in volatile memory (never browser storage).
 */
export function normalizeApplicationDraft(
  raw: ApplicationDraft | null | undefined
): ApplicationDraft | null {
  if (!raw || typeof raw !== 'object') return null;

  const channel = normalizeIntakeChannel(raw.channel);
  const district = normalizeDistrictValue(raw.district);
  const category = normalizeCaseCategory(raw.category);
  const priority = normalizeCasePriority(raw.priority);
  const title =
    typeof raw.title === 'string'
      ? raw.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX)
      : undefined;
  const narrative =
    typeof raw.narrative === 'string'
      ? raw.narrative.trim().slice(0, FIELD_LIMITS.SUMMARY_MAX)
      : undefined;

  const helplineGuidance =
    raw.helplineGuidance && typeof raw.helplineGuidance === 'object'
      ? raw.helplineGuidance
      : null;

  const aiAnalysis =
    safeNormalizeAiAnalysis(raw.aiAnalysis) ||
    safeNormalizeAiAnalysis(helplineGuidance?.aiAnalysis);

  const normalized: ApplicationDraft = {
    ...(channel ? { channel } : {}),
    ...(district ? { district } : {}),
    ...(category ? { category } : {}),
    ...(priority ? { priority } : {}),
    ...(title ? { title } : {}),
    ...(narrative ? { narrative } : {}),
    ...(aiAnalysis ? { aiAnalysis } : {}),
    ...(helplineGuidance ? { helplineGuidance } : {}),
    preservedAt: raw.preservedAt || new Date().toISOString(),
  };

  return hasMeaningfulDraft(normalized) ? normalized : null;
}

export function hasMeaningfulDraft(draft: ApplicationDraft | null | undefined): boolean {
  if (!draft) return false;
  return Boolean(
    draft.channel ||
      draft.district ||
      draft.category ||
      draft.priority ||
      (draft.title && draft.title.length > 0) ||
      (draft.narrative && draft.narrative.length > 0) ||
      draft.aiAnalysis ||
      draft.helplineGuidance
  );
}

export function buildApplicationDraftFromHelpline(params: {
  channel: 'Helpline-16699' | 'USSD-*16699#';
  district?: string;
  category?: CaseCategory | string;
  title?: string;
  narrative: string;
  guidance?: PublicHelplineAssistResult | null;
}): ApplicationDraft | null {
  const guidance = params.guidance ?? null;
  return normalizeApplicationDraft({
    channel: params.channel,
    district: params.district || 'Dhaka',
    category: guidance?.category || params.category,
    priority: guidance?.priority,
    title: params.title?.trim() || guidance?.suggestedTitle,
    narrative: params.narrative,
    aiAnalysis: guidance?.aiAnalysis ?? null,
    helplineGuidance: guidance,
    preservedAt: new Date().toISOString(),
  });
}

export interface RestoredCitizenPortalState {
  channel: IntakeChannel;
  district: string;
  category: CaseCategory;
  priority: CasePriority;
  title: string;
  summary: string;
  originalCitizenInput: string;
  aiResult: BanglaIntakeResult | null;
  aiSummaryEdit: string;
  incidentDateEdit: string;
  incidentLocationEdit: string;
  assistanceRequestedEdit: string;
  peopleInvolvedEdit: string;
  importantFactsEdit: string;
  hasRestoredDraft: boolean;
}

export function buildRestoredCitizenPortalState(
  prefill: ApplicationDraft | null | undefined,
  options: { isUdcMode: boolean; defaultDistrict?: string }
): RestoredCitizenPortalState {
  const normalized = normalizeApplicationDraft(prefill);
  const channel: IntakeChannel =
    normalized?.channel || (options.isUdcMode ? 'UDC-Kiosk' : 'Web');
  const district = normalized?.district || options.defaultDistrict || 'Dhaka';
  const category: CaseCategory =
    normalizeCaseCategory(normalized?.category) ||
    normalized?.aiAnalysis?.category ||
    'Family & Maintenance';
  const priority: CasePriority =
    normalized?.priority || normalized?.aiAnalysis?.priority || 'Normal';
  const title = normalized?.title || normalized?.aiAnalysis?.suggestedTitle || '';
  const summary =
    normalized?.narrative || normalized?.aiAnalysis?.preservedStatement || '';
  const originalCitizenInput =
    normalized?.aiAnalysis?.preservedStatement || normalized?.narrative || '';

  const analysis = normalized?.aiAnalysis ?? null;
  const aiResult: BanglaIntakeResult | null = analysis
    ? {
        ...analysis,
        preservedStatement: originalCitizenInput,
        retrievedLaws: normalized?.helplineGuidance?.citations || [],
        needsHumanReview: true,
        modelUsed: normalized?.helplineGuidance?.modelUsed,
        fallbackTriggered: normalized?.helplineGuidance?.fallbackTriggered,
      }
    : null;

  const hasRestoredDraft = Boolean(
    normalized &&
      (normalized.title ||
        normalized.narrative ||
        normalized.aiAnalysis ||
        normalized.channel === 'Helpline-16699' ||
        normalized.channel === 'USSD-*16699#')
  );

  return {
    channel,
    district,
    category,
    priority,
    title,
    summary,
    originalCitizenInput,
    aiResult,
    aiSummaryEdit: aiResult?.summary || '',
    incidentDateEdit: aiResult?.incidentDate || '',
    incidentLocationEdit: aiResult?.incidentLocation || '',
    assistanceRequestedEdit: aiResult?.assistanceRequested || '',
    peopleInvolvedEdit: aiResult
      ? (aiResult.relevantParties && aiResult.relevantParties.length > 0
          ? aiResult.relevantParties
          : aiResult.extractedFacts?.names || []
        ).join(', ')
      : '',
    importantFactsEdit: aiResult ? (aiResult.extractedFacts?.keyFacts || []).join('\n') : '',
    hasRestoredDraft,
  };
}

export type ContinuityTab = 'overview' | 'citizen' | 'dlao' | 'mediation' | 'supervisory' | 'ai';

/**
 * Pure React-state draft continuity machine across AuthModal sign-in and role switches.
 * Preserves role-based routing, never auto-submits or exposes citizen forms to staff,
 * never discards drafts on auth failure/cancellation/role mismatch, and stores zero browser storage.
 */
export interface AuthDraftContinuityState {
  isAuthenticated: boolean;
  userRole: UserRole | null;
  authModalOpen: boolean;
  activeTab: ContinuityTab;
  pendingTab: ContinuityTab | null;
  draft: ApplicationDraft | null;
  roleMismatchNotice: boolean;
}

export function createInitialContinuityState(): AuthDraftContinuityState {
  return {
    isAuthenticated: false,
    userRole: null,
    authModalOpen: false,
    activeTab: 'overview',
    pendingTab: null,
    draft: null,
    roleMismatchNotice: false,
  };
}

export function startDraftApplicationAction(
  state: AuthDraftContinuityState,
  draftInput: ApplicationDraft | null | undefined
): AuthDraftContinuityState {
  const nextDraft = normalizeApplicationDraft(draftInput) ?? state.draft;
  if (!state.isAuthenticated) {
    return {
      ...state,
      draft: nextDraft,
      pendingTab: 'citizen',
      authModalOpen: true,
      roleMismatchNotice: false,
    };
  }
  if (canSubmitCitizenDraft(state.userRole ?? undefined)) {
    return {
      ...state,
      draft: nextDraft,
      activeTab: 'citizen',
      pendingTab: null,
      authModalOpen: false,
      roleMismatchNotice: false,
    };
  }
  // Signed-in staff account: preserve existing role-based routing and notify instead of opening citizen submission.
  const roleDefault = state.userRole ? getDefaultTabForRole(state.userRole) : 'overview';
  return {
    ...state,
    draft: nextDraft,
    activeTab: roleDefault,
    pendingTab: null,
    authModalOpen: false,
    roleMismatchNotice: Boolean(nextDraft),
  };
}

export function failAuthAction(
  state: AuthDraftContinuityState
): AuthDraftContinuityState {
  // Authentication failure preserves draft and leaves auth modal open for retry/cancellation.
  return {
    ...state,
    draft: state.draft,
  };
}

export function closeAuthModalAction(
  state: AuthDraftContinuityState
): AuthDraftContinuityState {
  // Closing AuthModal without signing in keeps the draft preserved in React state.
  return {
    ...state,
    authModalOpen: false,
    pendingTab: null,
  };
}

export function completeAuthAction(
  state: AuthDraftContinuityState,
  role: UserRole
): AuthDraftContinuityState {
  const eligible = canSubmitCitizenDraft(role);
  const defaultTab = getDefaultTabForRole(role);

  if (eligible) {
    const nextTab =
      state.pendingTab && state.pendingTab !== 'overview'
        ? state.pendingTab
        : state.draft
          ? 'citizen'
          : defaultTab;
    return {
      ...state,
      isAuthenticated: true,
      userRole: role,
      authModalOpen: false,
      activeTab: nextTab,
      pendingTab: null,
      draft: state.draft,
      roleMismatchNotice: false,
    };
  }

  // Staff role (dlao, admin, lawyer, chairman, mediator, case_support):
  // Preserve role-based dashboard routing, preserve draft in React memory, and show mismatch notice.
  return {
    ...state,
    isAuthenticated: true,
    userRole: role,
    authModalOpen: false,
    activeTab: defaultTab,
    pendingTab: null,
    draft: state.draft,
    roleMismatchNotice: Boolean(state.draft),
  };
}

export function switchToCitizenAccountAction(
  state: AuthDraftContinuityState
): AuthDraftContinuityState {
  // Signs out current non-eligible session while preserving the pending draft and prompting eligible login.
  return {
    ...state,
    isAuthenticated: false,
    userRole: null,
    activeTab: 'overview',
    pendingTab: state.draft ? 'citizen' : null,
    authModalOpen: true,
    draft: state.draft,
    roleMismatchNotice: false,
  };
}

export function signOutContinuityAction(
  state?: AuthDraftContinuityState
): AuthDraftContinuityState {
  // Clear auth session while keeping any unsubmitted draft intact until submitted or explicitly discarded.
  return {
    isAuthenticated: false,
    userRole: null,
    authModalOpen: false,
    activeTab: 'overview',
    pendingTab: null,
    draft: state?.draft ?? null,
    roleMismatchNotice: false,
  };
}

export function discardDraftAction(
  state: AuthDraftContinuityState
): AuthDraftContinuityState {
  return {
    ...state,
    draft: null,
    roleMismatchNotice: false,
    pendingTab: state.pendingTab === 'citizen' && !state.isAuthenticated ? null : state.pendingTab,
  };
}

export function markDraftSubmittedAction(
  state: AuthDraftContinuityState
): AuthDraftContinuityState {
  return {
    ...state,
    draft: null,
    roleMismatchNotice: false,
  };
}

export type MobileMiniAppScreen =
  | 'home'
  | 'apply'
  | 'track'
  | 'helpline'
  | 'voicebridge'
  | 'ai_help'
  | 'documents';

export interface MobileMiniAppMenuItem {
  id: Exclude<MobileMiniAppScreen, 'home'>;
  keyNumber: '1' | '2' | '3' | '4' | '5' | '6';
  labelEn: string;
  labelBn: string;
  shortDescEn: string;
  shortDescBn: string;
}

export const MOBILE_MINI_APP_MENU: readonly MobileMiniAppMenuItem[] = [
  {
    id: 'apply',
    keyNumber: '1',
    labelEn: 'Apply for Legal Aid',
    labelBn: 'আইনি সহায়তার আবেদন',
    shortDescEn: 'File case via Web',
    shortDescBn: 'নতুন আবেদন জমা দিন',
  },
  {
    id: 'track',
    keyNumber: '2',
    labelEn: 'Track My Case',
    labelBn: 'মামলার অবস্থা জানুন',
    shortDescEn: 'Unified Case ID status',
    shortDescBn: 'কেস আইডি দিয়ে খুঁজুন',
  },
  {
    id: 'helpline',
    keyNumber: '3',
    labelEn: '16699 Helpline',
    labelBn: '১৬৬৯৯ হেল্পলাইন',
    shortDescEn: 'Helpline & *16699# desk',
    shortDescBn: 'টোল-ফ্রি ও *১৬৬৯৯#',
  },
  {
    id: 'voicebridge',
    keyNumber: '4',
    labelEn: 'VoiceBridge',
    labelBn: 'ভয়েসব্রিজ',
    shortDescEn: 'Bangla & dialect voice',
    shortDescBn: 'বাংলা ও আঞ্চলিক ভয়েস',
  },
  {
    id: 'ai_help',
    keyNumber: '5',
    labelEn: 'AI Legal Help',
    labelBn: 'এআই আইনি সহায়তা',
    shortDescEn: 'Statute-grounded guide',
    shortDescBn: 'আইনি প্রাথমিক পরামর্শ',
  },
  {
    id: 'documents',
    keyNumber: '6',
    labelEn: 'My Documents',
    labelBn: 'আমার নথিপত্র',
    shortDescEn: 'Evidence & Storage',
    shortDescBn: 'নথি সংযুক্ত ও দেখুন',
  },
] as const;

export const CASE_CATEGORY_LABELS_BN: Record<CaseCategory, string> = {
  'Family & Maintenance': 'পারিবারিক ও ভরণপোষণ',
  'Land & Property': 'ভূমি ও সম্পত্তি বিরোধ',
  'Labor & Wages': 'শ্রম ও বকেয়া মজুরি',
  'Domestic Violence': 'পারিবারিক সহিংসতা প্রতিরোধ',
  'Criminal Defense': 'ফৌজদারি ও জামিন সহায়তা',
  'Consumer & Civil': 'ভোক্তা ও দেওয়ানি অধিকার',
};

export function resolveMobileScreenFromKeypadKey(
  currentScreen: MobileMiniAppScreen,
  key: string
): MobileMiniAppScreen {
  if (key === 'BACK' || key === 'END') {
    return 'home';
  }
  if (key === 'CALL') {
    return 'helpline';
  }
  if (currentScreen === 'home' || key === 'OK') {
    const matched = MOBILE_MINI_APP_MENU.find((item) => item.keyNumber === key);
    if (matched) return matched.id;
    if (key === 'OK') return 'home';
  }
  return currentScreen;
}

export interface MobileApplicationInput {
  channel?: IntakeChannel;
  district: string;
  category: CaseCategory | string;
  priority: CasePriority;
  title: string;
  narrative: string;
  consentConfirmed: boolean;
  assistedApplicantName?: string;
  aiAnalysis?: AiCaseAnalysis | null;
  helplineGuidance?: PublicHelplineAssistResult | null;
}

export function validateMobileApplicationInput(
  input: MobileApplicationInput,
  options?: { isUdcMode?: boolean }
): { ok: true } | { ok: false; error: string } {
  const cleanTitle = (input.title || '').trim();
  const cleanNarrative = (input.narrative || '').trim();
  const cleanDistrict = normalizeDistrictValue(input.district);
  const cleanCategory = normalizeCaseCategory(input.category);

  if (!cleanCategory) {
    return { ok: false, error: 'Please select a valid legal aid category.' };
  }
  if (!cleanDistrict || !BD_DISTRICTS.some((d) => d === cleanDistrict)) {
    return { ok: false, error: 'Please select a valid Bangladesh district.' };
  }
  if (options?.isUdcMode && (input.assistedApplicantName || '').trim().length < 2) {
    return { ok: false, error: 'Please enter the assisted citizen full name (min 2 characters).' };
  }
  if (cleanTitle.length < FIELD_LIMITS.TITLE_MIN || cleanTitle.length > FIELD_LIMITS.TITLE_MAX) {
    return {
      ok: false,
      error: `Title must be between ${FIELD_LIMITS.TITLE_MIN} and ${FIELD_LIMITS.TITLE_MAX} characters.`,
    };
  }
  if (
    cleanNarrative.length < FIELD_LIMITS.SUMMARY_MIN ||
    cleanNarrative.length > FIELD_LIMITS.SUMMARY_MAX
  ) {
    return {
      ok: false,
      error: `Narrative must be between ${FIELD_LIMITS.SUMMARY_MIN} and ${FIELD_LIMITS.SUMMARY_MAX} characters.`,
    };
  }
  if (!input.consentConfirmed) {
    return {
      ok: false,
      error: 'Informed consent confirmation is required to register a legal aid application.',
    };
  }
  return { ok: true };
}

export function buildMobileWebApplicationDraft(
  input: Omit<MobileApplicationInput, 'consentConfirmed'>
): ApplicationDraft | null {
  return normalizeApplicationDraft({
    channel: input.channel || 'Web',
    district: input.district,
    category: input.category,
    priority: input.priority,
    title: input.title,
    narrative: input.narrative,
    aiAnalysis: input.aiAnalysis ?? null,
    helplineGuidance: input.helplineGuidance ?? null,
    preservedAt: new Date().toISOString(),
  });
}

export type MobileSubmitWorkflowOutcome =
  | { status: 'validation_error'; error: string }
  | { status: 'auth_required'; draft: ApplicationDraft }
  | { status: 'staff_blocked'; draft: ApplicationDraft; error: string }
  | { status: 'submitted'; id: string; caseCode: string; channel: IntakeChannel }
  | { status: 'error'; error: string; draft: ApplicationDraft | null };

export async function submitMobileApplicationWorkflow(
  params: {
    input: MobileApplicationInput;
    isAuthenticated: boolean;
    uid?: string;
    displayName?: string;
    userRole?: UserRole;
  },
  deps: {
    submitCase: (payload: {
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
      aiRiskLevel?: string;
      aiConfidence?: string;
      aiSummary?: string;
      aiNextSteps?: string;
      missingDocs?: string[];
      aiAnalysis?: AiCaseAnalysis;
    }) => Promise<{ id: string; caseCode: string }>;
    onAuthRequired?: (draft: ApplicationDraft) => void;
    onStaffBlocked?: (draft: ApplicationDraft) => void;
    onSubmitted?: (created: { id: string; caseCode: string }) => void;
  }
): Promise<MobileSubmitWorkflowOutcome> {
  const isUdcMode = params.userRole === 'udc';
  const validation = validateMobileApplicationInput(params.input, {
    isUdcMode: params.isAuthenticated && isUdcMode,
  });
  if (!validation.ok) {
    return { status: 'validation_error', error: validation.error };
  }

  const webDraft = buildMobileWebApplicationDraft({
    ...params.input,
    channel: params.input.channel || 'Web',
  });
  if (!webDraft) {
    return {
      status: 'validation_error',
      error: 'Please enter your complaint title and narrative before continuing.',
    };
  }

  if (!params.isAuthenticated || !params.uid) {
    deps.onAuthRequired?.(webDraft);
    return { status: 'auth_required', draft: webDraft };
  }

  if (!canSubmitCitizenDraft(params.userRole)) {
    deps.onStaffBlocked?.(webDraft);
    return {
      status: 'staff_blocked',
      draft: webDraft,
      error:
        'Staff accounts cannot submit citizen legal-aid applications. Your draft remains preserved in session memory.',
    };
  }

  const resolvedChannel: IntakeChannel = webDraft.channel || 'Web';
  const resolvedCategory = normalizeCaseCategory(params.input.category) || 'Family & Maintenance';
  const resolvedDistrict = normalizeDistrictValue(params.input.district) || 'Dhaka';
  const cleanTitle = params.input.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX);
  const cleanSummary = params.input.narrative.trim().slice(0, FIELD_LIMITS.SUMMARY_MAX);
  const actorName = (params.displayName || 'JurisConnect Citizen').trim().slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX);
  const applicantName = isUdcMode
    ? `${(params.input.assistedApplicantName || '').trim()} (via UDC)`.slice(0, FIELD_LIMITS.DISPLAY_NAME_MAX)
    : actorName;

  const validatedAnalysis = safeNormalizeAiAnalysis(params.input.aiAnalysis);

  try {
    const created = await deps.submitCase({
      applicantUid: params.uid,
      applicantName,
      ...(isUdcMode
        ? {
            filedByUid: params.uid,
            filedByName: actorName,
            filedByRole: 'udc',
          }
        : {}),
      actorRole: params.userRole || 'citizen',
      channel: resolvedChannel,
      district: resolvedDistrict,
      category: resolvedCategory,
      priority: params.input.priority || 'Normal',
      title: cleanTitle,
      summary: cleanSummary,
      consentConfirmed: true,
      ...(validatedAnalysis
        ? {
            aiRiskLevel: validatedAnalysis.riskLevel,
            aiConfidence: validatedAnalysis.confidence,
            aiSummary: validatedAnalysis.summary,
            aiNextSteps: validatedAnalysis.recommendedAction,
            missingDocs: validatedAnalysis.missingDocuments,
            aiAnalysis: validatedAnalysis,
          }
        : {}),
    });
    deps.onSubmitted?.(created);
    return {
      status: 'submitted',
      id: created.id,
      caseCode: created.caseCode,
      channel: resolvedChannel,
    };
  } catch (err) {
    return {
      status: 'error',
      error: err instanceof Error ? err.message : 'Unable to submit application.',
      draft: webDraft,
    };
  }
}

