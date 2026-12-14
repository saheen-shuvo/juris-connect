import {
  CASE_CATEGORIES,
  FIELD_LIMITS,
  type AiCaseAnalysis,
  type AiTriageResult,
  type CaseCategory,
  type CasePriority,
  type DocumentOcrResult,
  type LegalCitation,
  type OfficerCopilotResult,
  type PublicHelplineAssistResult,
  type VoiceIntakeResult,
} from '../types/legalbd.ts';

export class AiResponseValidationError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'AI_INVALID_RESPONSE') {
    super(message);
    this.name = 'AiResponseValidationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const ALLOWED_CATEGORY_SET = new Set<string>(CASE_CATEGORIES);
const ALLOWED_PRIORITY_SET = new Set<string>(['Normal', 'High', 'Urgent']);
const ALLOWED_RISK_LEVELS = new Set<string>(['Low', 'Moderate', 'Elevated', 'Critical']);
const ALLOWED_VOICE_CONFIDENCE = new Set<string>(['High', 'Moderate', 'Low / Uncertain']);

export const FORBIDDEN_AI_AUTHORITY_KEYS = new Set<string>([
  'uid',
  'userId',
  'applicantUid',
  'caseOwnerUid',
  'uploadedByUid',
  'filedByUid',
  'assignedLawyerUid',
  'assignedMediatorUid',
  'assignedCaseSupportUid',
  'actorUid',
  'role',
  'actorRole',
  'uploadedByRole',
  'filedByRole',
  'caseId',
  'caseCode',
  'storagePath',
  'downloadUrl',
  'eligibilityVerified',
  'humanDecision',
  'approved',
  'rejected',
  'isAdmin',
  'admin',
  'status',
]);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function stripForbiddenAuthorityKeys<T extends object>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!FORBIDDEN_AI_AUTHORITY_KEYS.has(k)) {
      clean[k] = v;
    }
  }
  return clean as T;
}

export function parseStrictJsonObject(rawText: string | undefined | null): Record<string, unknown> {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new AiResponseValidationError('AI returned an empty response.');
  }

  let candidate = rawText.trim();
  if (candidate.startsWith('```') && candidate.endsWith('```')) {
    candidate = candidate
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    throw new AiResponseValidationError('AI returned malformed or truncated JSON output.');
  }

  if (!isPlainObject(parsed)) {
    throw new AiResponseValidationError('AI returned an unexpected non-object JSON structure.');
  }

  return parsed;
}

function requireStringField(
  obj: Record<string, unknown>,
  key: string,
  opts: { min: number; max: number }
): string {
  const raw = obj[key];
  if (typeof raw !== 'string') {
    throw new AiResponseValidationError(`AI field "${key}" must be a non-empty string.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length < opts.min) {
    throw new AiResponseValidationError(
      `AI field "${key}" is shorter than the minimum ${opts.min} characters.`
    );
  }
  if (trimmed.length > opts.max) {
    throw new AiResponseValidationError(
      `AI field "${key}" exceeds the maximum length of ${opts.max} characters.`
    );
  }
  return trimmed;
}

function optionalStringField(
  obj: Record<string, unknown>,
  key: string,
  opts: { max: number; fallback: string; min?: number }
): string {
  const raw = obj[key];
  if (raw === undefined || raw === null) {
    return opts.fallback;
  }
  if (typeof raw !== 'string') {
    throw new AiResponseValidationError(`AI field "${key}" has an unexpected non-string structure.`);
  }
  const trimmed = raw.trim();
  if (trimmed.length > opts.max) {
    throw new AiResponseValidationError(
      `AI field "${key}" exceeds the maximum length of ${opts.max} characters.`
    );
  }
  if (opts.min !== undefined && trimmed.length > 0 && trimmed.length < opts.min) {
    return opts.fallback;
  }
  return trimmed || opts.fallback;
}

function validateStringArrayField(
  obj: Record<string, unknown>,
  key: string,
  opts: { maxItems: number; maxItemLen: number; required?: boolean }
): string[] {
  const raw = obj[key];
  if (raw === undefined || raw === null) {
    if (opts.required) {
      throw new AiResponseValidationError(`AI field "${key}" is required.`);
    }
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new AiResponseValidationError(`AI field "${key}" must be an array of strings.`);
  }
  if (raw.length > opts.maxItems * 2) {
    throw new AiResponseValidationError(`AI array "${key}" exceeds allowed item count.`);
  }

  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') {
      throw new AiResponseValidationError(`AI array "${key}" contains a non-string entry.`);
    }
    const trimmed = item.trim();
    if (trimmed.length > opts.maxItemLen) {
      throw new AiResponseValidationError(
        `An item in AI array "${key}" exceeds ${opts.maxItemLen} characters.`
      );
    }
    if (trimmed.length > 0 && out.length < opts.maxItems) {
      out.push(trimmed);
    }
  }
  return out;
}

function normalizeRiskLevelStrict(raw: unknown, allowPendingVoice = false): string {
  if (raw === undefined || raw === null) return 'Moderate';
  if (typeof raw !== 'string') {
    throw new AiResponseValidationError('AI field "riskLevel" must be a string.');
  }
  const trimmed = raw.trim();
  if (trimmed.length > 48) {
    throw new AiResponseValidationError('AI field "riskLevel" exceeds maximum allowed length.');
  }
  if (allowPendingVoice && trimmed === 'Pending Officer Triage') {
    return trimmed;
  }
  for (const allowed of ALLOWED_RISK_LEVELS) {
    if (allowed.toLowerCase() === trimmed.toLowerCase()) {
      return allowed;
    }
  }
  throw new AiResponseValidationError(`Invalid AI riskLevel enum value: "${trimmed}".`);
}

function normalizeConfidenceStrict(raw: unknown, allowVoiceConfidences = false): string {
  if (raw === undefined || raw === null) return 'Needs Officer Verification';
  if (typeof raw !== 'string') {
    throw new AiResponseValidationError('AI field "confidence" must be a string.');
  }
  const trimmed = raw.trim();
  if (trimmed.length > 60) {
    throw new AiResponseValidationError('AI field "confidence" exceeds maximum allowed length.');
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'high') return 'High';
  if (lower === 'moderate' || lower === 'medium') return 'Moderate';
  if (lower === 'needs officer verification' || lower === 'low' || lower === 'low / uncertain') {
    return allowVoiceConfidences && lower === 'low / uncertain'
      ? 'Low / Uncertain'
      : 'Needs Officer Verification';
  }
  throw new AiResponseValidationError(`Invalid AI confidence enum value: "${trimmed}".`);
}

function validateOptionalIsoDate(raw: unknown, fieldName: string): string {
  if (raw === undefined || raw === null || raw === '') {
    return new Date().toISOString();
  }
  if (typeof raw !== 'string' || raw.trim().length > 64) {
    throw new AiResponseValidationError(`AI timestamp "${fieldName}" is invalid.`);
  }
  const parsedMs = Date.parse(raw.trim());
  if (!Number.isFinite(parsedMs)) {
    throw new AiResponseValidationError(`AI timestamp "${fieldName}" is not a valid date.`);
  }
  return new Date(parsedMs).toISOString();
}

export function validateStructuredCaseAnalysis(
  raw: unknown,
  options: {
    fallbackTitle?: string;
    strictModelSchema?: boolean;
    allowVoiceMetadata?: boolean;
  } = {}
): AiCaseAnalysis & { needsHumanReview: true } {
  if (!isPlainObject(raw)) {
    throw new AiResponseValidationError('AI case analysis must be a plain JSON object.');
  }

  const category = raw.category;
  if (typeof category !== 'string' || !ALLOWED_CATEGORY_SET.has(category)) {
    throw new AiResponseValidationError('AI returned an invalid or missing case category.');
  }

  const priority = raw.priority;
  if (typeof priority !== 'string' || !ALLOWED_PRIORITY_SET.has(priority)) {
    throw new AiResponseValidationError('AI returned an invalid or missing case priority.');
  }

  const summary = requireStringField(raw, 'summary', { min: 10, max: 1500 });
  const riskLevel = normalizeRiskLevelStrict(raw.riskLevel, Boolean(options.allowVoiceMetadata));
  const confidence = normalizeConfidenceStrict(
    raw.confidence,
    Boolean(options.allowVoiceMetadata)
  );

  if (options.strictModelSchema && !isPlainObject(raw.extractedFacts)) {
    throw new AiResponseValidationError('AI field "extractedFacts" must be a structured object.');
  }
  if (raw.extractedFacts !== undefined && !isPlainObject(raw.extractedFacts)) {
    throw new AiResponseValidationError('AI field "extractedFacts" has an unexpected structure.');
  }
  const efObj = isPlainObject(raw.extractedFacts) ? raw.extractedFacts : {};

  const suggestedTitle = optionalStringField(raw, 'suggestedTitle', {
    max: 180,
    min: 3,
    fallback: (options.fallbackTitle || 'Legal Aid Application').slice(0, 140),
  }).slice(0, 140);

  const uncertaintyNote = optionalStringField(raw, 'uncertaintyNote', {
    max: 600,
    fallback:
      'Applicant statements are unverified allegations requiring human DLAO verification against supporting documents.',
  });

  const incidentDate = optionalStringField(raw, 'incidentDate', {
    max: 140,
    fallback: 'Not specified in statement',
  });
  const incidentLocation = optionalStringField(raw, 'incidentLocation', {
    max: 180,
    fallback: 'Not specified in statement',
  });
  const assistanceRequested = optionalStringField(raw, 'assistanceRequested', {
    max: 450,
    fallback: 'Legal aid consultation and case review',
  });
  const recommendedAction = optionalStringField(raw, 'recommendedAction', {
    max: 800,
    fallback: 'Schedule human DLAO intake verification.',
  });

  const followUpQuestions = validateStringArrayField(raw, 'followUpQuestions', {
    maxItems: 8,
    maxItemLen: 260,
  });

  const analyzedAt = validateOptionalIsoDate(raw.analyzedAt, 'analyzedAt');

  const optionalVoiceLanguage =
    options.allowVoiceMetadata && raw.voiceLanguage !== undefined
      ? optionalStringField(raw, 'voiceLanguage', { max: 80, fallback: '' })
      : undefined;
  const optionalVoiceConfidence =
    options.allowVoiceMetadata && raw.voiceConfidence !== undefined
      ? optionalStringField(raw, 'voiceConfidence', { max: 60, fallback: '' })
      : undefined;
  const optionalClarifications =
    options.allowVoiceMetadata && raw.citizenClarifications !== undefined
      ? optionalStringField(raw, 'citizenClarifications', { max: 1100, fallback: '' })
      : undefined;
  const optionalPreserved =
    raw.preservedStatement !== undefined
      ? optionalStringField(raw, 'preservedStatement', { max: 2500, fallback: '' })
      : undefined;

  return {
    category: category as CaseCategory,
    priority: priority as CasePriority,
    riskLevel,
    confidence,
    needsHumanReview: true,
    uncertaintyNote,
    suggestedTitle,
    summary: summary.slice(0, 1400),
    incidentDate,
    incidentLocation,
    assistanceRequested,
    extractedFacts: {
      names: validateStringArrayField(efObj, 'names', { maxItems: 10, maxItemLen: 120 }),
      dates: validateStringArrayField(efObj, 'dates', { maxItems: 10, maxItemLen: 120 }),
      locations: validateStringArrayField(efObj, 'locations', { maxItems: 10, maxItemLen: 140 }),
      amounts: validateStringArrayField(efObj, 'amounts', { maxItems: 10, maxItemLen: 120 }),
      keyFacts: validateStringArrayField(efObj, 'keyFacts', { maxItems: 12, maxItemLen: 260 }),
    },
    relevantParties: validateStringArrayField(raw, 'relevantParties', {
      maxItems: 10,
      maxItemLen: 160,
    }),
    missingInformation: validateStringArrayField(raw, 'missingInformation', {
      maxItems: 12,
      maxItemLen: 240,
    }),
    missingDocuments: validateStringArrayField(raw, 'missingDocuments', {
      maxItems: FIELD_LIMITS.MISSING_DOCS_MAX,
      maxItemLen: 160,
      required: Boolean(options.strictModelSchema),
    }),
    safetyAndAccessibilityConcerns: validateStringArrayField(
      raw,
      'safetyAndAccessibilityConcerns',
      { maxItems: 10, maxItemLen: 240 }
    ),
    followUpQuestions:
      followUpQuestions.length > 0
        ? followUpQuestions
        : [
            'Can you confirm exact incident dates and bring available identification or supporting records to the DLAO?',
          ],
    recommendedAction: recommendedAction.slice(0, 750),
    evidenceReferences: validateStringArrayField(raw, 'evidenceReferences', {
      maxItems: 10,
      maxItemLen: 280,
    }),
    ...(optionalPreserved ? { preservedStatement: optionalPreserved } : {}),
    ...(optionalClarifications ? { citizenClarifications: optionalClarifications } : {}),
    ...(optionalVoiceLanguage ? { voiceLanguage: optionalVoiceLanguage } : {}),
    ...(optionalVoiceConfidence ? { voiceConfidence: optionalVoiceConfidence } : {}),
    advisoryLabel:
      'Advisory AI Case Intelligence — AI assists triage only; citizen statements are applicant allegations until verified; authorized DLAO officers retain all final legal decisions.',
    analyzedAt,
  };
}

export function validateTriageResponse(raw: unknown): AiTriageResult {
  if (!isPlainObject(raw)) {
    throw new AiResponseValidationError('AI triage payload must be a plain JSON object.');
  }

  const category = raw.category;
  if (typeof category !== 'string' || !ALLOWED_CATEGORY_SET.has(category)) {
    throw new AiResponseValidationError('AI triage returned an invalid or missing category.');
  }
  const priority = raw.priority;
  if (typeof priority !== 'string' || !ALLOWED_PRIORITY_SET.has(priority)) {
    throw new AiResponseValidationError('AI triage returned an invalid or missing priority.');
  }

  const summary = requireStringField(raw, 'summary', { min: 10, max: 1500 });
  const riskLevel = normalizeRiskLevelStrict(raw.riskLevel, false);
  const confidence = normalizeConfidenceStrict(raw.confidence, false);
  const missingDocuments = validateStringArrayField(raw, 'missingDocuments', {
    maxItems: FIELD_LIMITS.MISSING_DOCS_MAX,
    maxItemLen: 160,
    required: true,
  });
  const recommendedAction = requireStringField(raw, 'recommendedAction', { min: 4, max: 800 });
  const uncertaintyNote = optionalStringField(raw, 'uncertaintyNote', {
    max: 600,
    fallback:
      'Applicant statements are unverified allegations until supporting documents are reviewed by an authorized DLAO officer.',
  });

  return {
    category: category as CaseCategory,
    priority: priority as CasePriority,
    riskLevel,
    confidence,
    summary: summary.slice(0, 1400),
    missingDocuments,
    recommendedAction: recommendedAction.slice(0, 750),
    uncertaintyNote: uncertaintyNote.slice(0, 500),
    needsHumanReview: true,
    advisoryLabel:
      'Advisory AI Triage Only — citizen statements are unverified allegations; authorized DLAO officers make all final decisions.',
  };
}

export function validateDocumentOcrResponse(raw: unknown, safeFileName: string): DocumentOcrResult {
  if (!isPlainObject(raw)) {
    throw new AiResponseValidationError('AI OCR response must be a plain JSON object.');
  }

  const documentType = requireStringField(raw, 'documentType', { min: 2, max: 140 });
  const extractedTextSnippet = optionalStringField(raw, 'extractedTextSnippet', {
    max: 4000,
    fallback: '[No legible text detected]',
  });
  const summary = requireStringField(raw, 'summary', { min: 4, max: 1200 });
  const confidence = requireStringField(raw, 'confidence', { min: 2, max: 80 });

  const names = validateStringArrayField(raw, 'names', { maxItems: 20, maxItemLen: 140 });
  const dates = validateStringArrayField(raw, 'dates', { maxItems: 20, maxItemLen: 120 });
  const amounts = validateStringArrayField(raw, 'amounts', { maxItems: 20, maxItemLen: 120 });
  const missingInformation = validateStringArrayField(raw, 'missingInformation', {
    maxItems: 15,
    maxItemLen: 240,
  });

  const rawRefs = raw.traceableReferences;
  if (rawRefs !== undefined && !Array.isArray(rawRefs)) {
    throw new AiResponseValidationError('AI OCR field "traceableReferences" must be an array.');
  }
  const traceableReferences: Array<{ fact: string; locationInDoc: string }> = [];
  for (const item of Array.isArray(rawRefs) ? rawRefs.slice(0, 20) : []) {
    if (!isPlainObject(item)) {
      throw new AiResponseValidationError(
        'AI OCR "traceableReferences" entries must be structured objects.'
      );
    }
    const fact = requireStringField(item, 'fact', { min: 1, max: 350 });
    const locationInDoc = requireStringField(item, 'locationInDoc', { min: 1, max: 160 });
    traceableReferences.push({ fact, locationInDoc });
  }

  return {
    fileName: safeFileName,
    documentType: documentType.slice(0, 120),
    extractedTextSnippet: extractedTextSnippet.slice(0, 3500),
    summary: summary.slice(0, 1100),
    names,
    dates,
    amounts,
    traceableReferences,
    missingInformation,
    confidence: confidence.slice(0, 60),
  };
}

export function validateVoiceIntakeResponse(
  raw: unknown,
  safeDialectHint: string
): VoiceIntakeResult {
  if (!isPlainObject(raw)) {
    throw new AiResponseValidationError('VoiceBridge response must be a plain JSON object.');
  }

  const transcript = requireStringField(raw, 'transcript', { min: 1, max: 2500 });
  const normalizedStatement = optionalStringField(raw, 'normalizedStatement', {
    max: 2500,
    fallback: '',
  });
  const detectedLanguage = optionalStringField(raw, 'detectedLanguage', {
    max: 100,
    fallback: safeDialectHint || 'Uncertain',
  }).slice(0, 80);

  const rawConf = raw.confidence;
  if (typeof rawConf !== 'string' || !ALLOWED_VOICE_CONFIDENCE.has(rawConf.trim())) {
    throw new AiResponseValidationError(
      'VoiceBridge returned an invalid speech confidence classification.'
    );
  }
  const confidence = rawConf.trim() as VoiceIntakeResult['confidence'];

  if (raw.needsHumanReview !== undefined && typeof raw.needsHumanReview !== 'boolean') {
    throw new AiResponseValidationError('VoiceBridge field "needsHumanReview" must be boolean.');
  }

  const limitationNote = optionalStringField(raw, 'limitationNote', {
    max: 650,
    fallback:
      'Please review and correct the transcribed complaint text before submitting. For Chakma, Marma, Sylheti, or Chittagonian speech, UDC/DLAO human review is recommended (Helpline 16699).',
  }).slice(0, 600);

  const isRegionalOrIndigenous =
    /chittagonian|sylheti|chakma|marma|uncertain|চাঁটগাঁইয়া|সিলেটি|চাকমা|মারমা/i.test(
      `${detectedLanguage} ${safeDialectHint}`
    );

  const resolvedConfidence =
    isRegionalOrIndigenous && confidence === 'High' ? 'Moderate' : confidence;

  return {
    transcript,
    normalizedStatement,
    detectedLanguage,
    confidence: resolvedConfidence,
    needsHumanReview:
      Boolean(raw.needsHumanReview) || resolvedConfidence !== 'High' || isRegionalOrIndigenous,
    limitationNote,
  };
}

export function validateOfficerCopilotResponse(
  raw: unknown,
  opts: { hasDocs: boolean; matchedLaws: LegalCitation[] }
): OfficerCopilotResult {
  if (!isPlainObject(raw)) {
    throw new AiResponseValidationError('Officer Copilot response must be a plain JSON object.');
  }

  const caseSummary = requireStringField(raw, 'caseSummary', { min: 10, max: 1600 }).slice(0, 1400);
  const allegedFacts = validateStringArrayField(raw, 'allegedFacts', {
    maxItems: 12,
    maxItemLen: 260,
    required: true,
  });
  const rawDocVerified = validateStringArrayField(raw, 'documentVerifiedFacts', {
    maxItems: 12,
    maxItemLen: 260,
  });
  const missingInformation = validateStringArrayField(raw, 'missingInformation', {
    maxItems: 12,
    maxItemLen: 240,
  });
  const draftQuestionsForCitizen = requireStringField(raw, 'draftQuestionsForCitizen', {
    min: 4,
    max: 1200,
  }).slice(0, 1000);
  const preliminaryAssistanceNotes = requireStringField(raw, 'preliminaryAssistanceNotes', {
    min: 4,
    max: 2000,
  }).slice(0, 1800);
  const uncertaintiesRequiringHumanReview = validateStringArrayField(
    raw,
    'uncertaintiesRequiringHumanReview',
    { maxItems: 10, maxItemLen: 260 }
  );

  const docVerifiedFacts =
    opts.hasDocs && rawDocVerified.length > 0
      ? rawDocVerified.slice(0, 10)
      : ['No supporting documents verified yet — rely on intake verification.'];

  return {
    caseSummary,
    allegedFacts: allegedFacts.slice(0, 10),
    documentVerifiedFacts: docVerifiedFacts,
    missingInformation: missingInformation.slice(0, 10),
    draftQuestionsForCitizen,
    preliminaryAssistanceNotes,
    uncertaintiesRequiringHumanReview: uncertaintiesRequiringHumanReview.slice(0, 8),
    retrievedLaws: opts.matchedLaws,
    humanReviewNotice:
      'Copilot Draft Only — Editable & requires authorized human DLAO / Panel Lawyer verification before saving or contacting the citizen.',
    generatedAt: new Date().toISOString(),
  };
}

export function validateTextAiAnswer(rawText: string | undefined | null, maxLen = 8000): string {
  if (typeof rawText !== 'string' || rawText.trim().length < 8) {
    throw new AiResponseValidationError('AI returned an empty or incomplete advisory answer.');
  }
  const trimmed = rawText.trim();
  if (trimmed.length > maxLen) {
    throw new AiResponseValidationError(
      `AI advisory response exceeded maximum allowed length of ${maxLen} characters.`
    );
  }
  return trimmed;
}

export function validatePublicHelplineAssistResponse(
  raw: unknown,
  opts: {
    channel: 'Helpline-16699' | 'USSD-*16699#';
    language: 'en' | 'bn';
    narrative: string;
    fallbackTitle?: string;
    matchedLaws: LegalCitation[];
  }
): Omit<PublicHelplineAssistResult, 'citationVerification' | 'modelUsed' | 'fallbackTriggered'> {
  if (!isPlainObject(raw)) {
    throw new AiResponseValidationError('Helpline AI response must be a plain JSON object.');
  }

  const sanitizedRaw = stripForbiddenAuthorityKeys(raw);
  const category = sanitizedRaw.category;
  if (typeof category !== 'string' || !ALLOWED_CATEGORY_SET.has(category)) {
    throw new AiResponseValidationError('Helpline AI returned an invalid or missing case category.');
  }

  const priority = sanitizedRaw.priority;
  if (typeof priority !== 'string' || !ALLOWED_PRIORITY_SET.has(priority)) {
    throw new AiResponseValidationError('Helpline AI returned an invalid or missing case priority.');
  }

  const riskLevel = normalizeRiskLevelStrict(sanitizedRaw.riskLevel, false);
  const guidanceSummary = requireStringField(sanitizedRaw, 'guidanceSummary', { min: 10, max: 1600 }).slice(0, 1500);
  const suggestedTitle = optionalStringField(sanitizedRaw, 'suggestedTitle', {
    max: 160,
    min: 4,
    fallback: (opts.fallbackTitle || '16699 Legal Aid Request').slice(0, 140),
  }).slice(0, 140);

  const immediateNextSteps = validateStringArrayField(sanitizedRaw, 'immediateNextSteps', {
    maxItems: 6,
    maxItemLen: 260,
    required: true,
  });
  const recommendedDocuments = validateStringArrayField(sanitizedRaw, 'recommendedDocuments', {
    maxItems: FIELD_LIMITS.MISSING_DOCS_MAX,
    maxItemLen: 160,
  });
  const safetyAndAccessibilityConcerns = validateStringArrayField(
    sanitizedRaw,
    'safetyAndAccessibilityConcerns',
    { maxItems: 6, maxItemLen: 240 }
  );
  const followUpQuestions = validateStringArrayField(sanitizedRaw, 'followUpQuestions', {
    maxItems: 5,
    maxItemLen: 240,
  });

  const defaultUncertainty =
    opts.matchedLaws.length === 0
      ? 'No direct Bangladesh statute matched in the curated helpline corpus for this specific query. Guidance is preliminary and unverified; consult a District Legal Aid Officer (DLAO) or Panel Advocate.'
      : 'Based solely on your unverified helpline narrative. Eligibility, statutory remedies, and filing steps require verification by an authorized human District Legal Aid Officer (DLAO).';

  const uncertaintyNote = optionalStringField(sanitizedRaw, 'uncertaintyNote', {
    max: 600,
    fallback: defaultUncertainty,
  });

  const defaultEligibility =
    opts.language === 'bn'
      ? 'আইনগত সহায়তা প্রদান আইন, ২০০০ অনুযায়ী আর্থিক অসচ্ছলতা ও যোগ্যতা চূড়ান্তভাবে জেলা লিগাল এইড কর্মকর্তা (DLAO) যাচাই করবেন।'
      : 'Free legal aid eligibility under the Legal Aid Services Act, 2000 is verified by an authorized District Legal Aid Officer (DLAO) or Panel Advocate.';

  const eligibilityNote = optionalStringField(sanitizedRaw, 'eligibilityNote', {
    max: 500,
    fallback: defaultEligibility,
  });

  const advisoryLabel =
    opts.language === 'bn'
      ? 'পরামর্শমূলক ১৬৬৯৯ ওয়েব সিমুলেশন সহায়তা (চূড়ান্ত আইনি সিদ্ধান্ত নয়) — চূড়ান্ত সিদ্ধান্ত সর্বদা অনুমোদিত জেলা লিগাল এইড কর্মকর্তা (DLAO) গ্রহণ করেন।'
      : 'Advisory 16699 Web Helpline Guidance Only (Not a live call or final legal decision) — Authorized DLAO officers retain all eligibility and legal decisions.';

  const efObj = isPlainObject(sanitizedRaw.extractedFacts) ? sanitizedRaw.extractedFacts : {};
  const recommendedAction = optionalStringField(sanitizedRaw, 'recommendedAction', {
    max: 750,
    fallback:
      immediateNextSteps.join(' ') ||
      'Review details with a human District Legal Aid Officer (DLAO) and submit supporting documents.',
  });

  const aiAnalysis = validateStructuredCaseAnalysis(
    {
      category,
      priority,
      riskLevel,
      confidence: opts.matchedLaws.length > 0 ? 'Moderate' : 'Needs Officer Verification',
      uncertaintyNote,
      suggestedTitle,
      summary: guidanceSummary,
      incidentDate: sanitizedRaw.incidentDate,
      incidentLocation: sanitizedRaw.incidentLocation,
      assistanceRequested: sanitizedRaw.assistanceRequested,
      extractedFacts: {
        names: validateStringArrayField(efObj, 'names', { maxItems: 8, maxItemLen: 120 }),
        dates: validateStringArrayField(efObj, 'dates', { maxItems: 8, maxItemLen: 120 }),
        locations: validateStringArrayField(efObj, 'locations', { maxItems: 8, maxItemLen: 140 }),
        amounts: validateStringArrayField(efObj, 'amounts', { maxItems: 8, maxItemLen: 120 }),
        keyFacts: validateStringArrayField(efObj, 'keyFacts', { maxItems: 10, maxItemLen: 260 }),
      },
      relevantParties: validateStringArrayField(sanitizedRaw, 'relevantParties', {
        maxItems: 8,
        maxItemLen: 160,
      }),
      missingInformation: validateStringArrayField(sanitizedRaw, 'missingInformation', {
        maxItems: 8,
        maxItemLen: 240,
      }),
      missingDocuments: recommendedDocuments,
      safetyAndAccessibilityConcerns,
      followUpQuestions:
        followUpQuestions.length > 0
          ? followUpQuestions
          : ['Can you confirm key incident dates and available documents when speaking with the DLAO?'],
      recommendedAction,
      evidenceReferences: ['Citizen 16699 helpline web simulator narrative (unverified)'],
      preservedStatement: opts.narrative.trim().slice(0, FIELD_LIMITS.SUMMARY_MAX),
    },
    { fallbackTitle: suggestedTitle, strictModelSchema: false }
  );

  return {
    advisoryLabel,
    uncertaintyNote,
    needsHumanReview: true,
    isAiDecision: false,
    channel: opts.channel,
    language: opts.language,
    suggestedTitle,
    category: category as CaseCategory,
    priority: priority as CasePriority,
    riskLevel,
    guidanceSummary,
    immediateNextSteps:
      immediateNextSteps.length > 0
        ? immediateNextSteps
        : ['Register your request for human DLAO verification and prepare supporting identity/case documents.'],
    recommendedDocuments,
    safetyAndAccessibilityConcerns,
    followUpQuestions: aiAnalysis.followUpQuestions || [],
    eligibilityNote,
    citations: opts.matchedLaws,
    grounded: opts.matchedLaws.length > 0,
    aiAnalysis,
  };
}

export function validateCaseAiAnalysisForPersistence(raw: unknown): AiCaseAnalysis {
  const validated = validateStructuredCaseAnalysis(raw, {
    strictModelSchema: false,
    allowVoiceMetadata: true,
  });
  return stripForbiddenAuthorityKeys(validated);
}

export interface CaseSubmissionValidationInput {
  applicantUid: string;
  applicantName: string;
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
}

/**
 * Validates ALL citizen inputs and optional AI-generated metadata strictly BEFORE
 * allocating a sequential case code (`counters/cases`) or writing to Firestore.
 */
export function validateCaseSubmissionBeforeIdAllocation(
  params: CaseSubmissionValidationInput
): { cleanTitle: string; cleanSummary: string; sanitizedAiAnalysis?: AiCaseAnalysis; sanitizedMissingDocs: string[] } {
  if (!FIELD_LIMITS.ID_PATTERN.test(String(params.applicantUid || ''))) {
    throw new AiResponseValidationError('Invalid applicant identifier.', 400, 'INVALID_CASE_INPUT');
  }
  if (typeof params.applicantName !== 'string' || params.applicantName.trim().length < 2) {
    throw new AiResponseValidationError('Applicant name must be at least 2 characters.', 400, 'INVALID_CASE_INPUT');
  }
  if (typeof params.district !== 'string' || params.district.trim().length < 2) {
    throw new AiResponseValidationError('Please select a valid district.', 400, 'INVALID_CASE_INPUT');
  }
  if (!ALLOWED_CATEGORY_SET.has(params.category)) {
    throw new AiResponseValidationError('Invalid legal aid category.', 400, 'INVALID_CASE_INPUT');
  }
  if (!ALLOWED_PRIORITY_SET.has(params.priority)) {
    throw new AiResponseValidationError('Invalid case priority.', 400, 'INVALID_CASE_INPUT');
  }
  if (params.consentConfirmed !== true) {
    throw new AiResponseValidationError('Informed consent is required.', 400, 'INVALID_CASE_INPUT');
  }

  const cleanTitle = String(params.title || '').trim().slice(0, FIELD_LIMITS.TITLE_MAX);
  const cleanSummary = String(params.summary || '').trim().slice(0, FIELD_LIMITS.SUMMARY_MAX);
  if (cleanTitle.length < FIELD_LIMITS.TITLE_MIN) {
    throw new AiResponseValidationError('Case title must be at least 4 characters.', 400, 'INVALID_CASE_INPUT');
  }
  if (cleanSummary.length < FIELD_LIMITS.SUMMARY_MIN) {
    throw new AiResponseValidationError('Case description must be at least 10 characters.', 400, 'INVALID_CASE_INPUT');
  }

  let sanitizedAiAnalysis: AiCaseAnalysis | undefined;
  if (params.aiAnalysis !== undefined) {
    sanitizedAiAnalysis = validateCaseAiAnalysisForPersistence(params.aiAnalysis);
  }

  if (params.aiRiskLevel !== undefined && (typeof params.aiRiskLevel !== 'string' || params.aiRiskLevel.length > 32)) {
    throw new AiResponseValidationError('Invalid AI risk level.', 400, 'INVALID_AI_PERSISTENCE');
  }
  if (params.aiConfidence !== undefined && (typeof params.aiConfidence !== 'string' || params.aiConfidence.length > 60)) {
    throw new AiResponseValidationError('Invalid AI confidence value.', 400, 'INVALID_AI_PERSISTENCE');
  }
  if (params.aiSummary !== undefined && (typeof params.aiSummary !== 'string' || params.aiSummary.length > 1500)) {
    throw new AiResponseValidationError('AI summary exceeds maximum allowed length.', 400, 'INVALID_AI_PERSISTENCE');
  }
  if (params.aiNextSteps !== undefined && (typeof params.aiNextSteps !== 'string' || params.aiNextSteps.length > 800)) {
    throw new AiResponseValidationError('AI next steps exceed maximum allowed length.', 400, 'INVALID_AI_PERSISTENCE');
  }

  const sanitizedMissingDocs = validateStringArrayField(
    { missingDocs: params.missingDocs },
    'missingDocs',
    { maxItems: FIELD_LIMITS.MISSING_DOCS_MAX, maxItemLen: 140 }
  );

  return {
    cleanTitle,
    cleanSummary,
    sanitizedAiAnalysis,
    sanitizedMissingDocs,
  };
}

export async function executeValidatedCaseSubmission<TResult = { id: string; caseCode: string }>(
  params: CaseSubmissionValidationInput,
  deps: {
    allocateCaseCode: () => Promise<string>;
    persistCase: (validated: {
      cleanTitle: string;
      cleanSummary: string;
      sanitizedAiAnalysis?: AiCaseAnalysis;
      sanitizedMissingDocs: string[];
      caseCode: string;
    }) => Promise<TResult>;
  }
): Promise<TResult> {
  const validated = validateCaseSubmissionBeforeIdAllocation(params);
  const caseCode = await deps.allocateCaseCode();
  return deps.persistCase({
    ...validated,
    caseCode,
  });
}

