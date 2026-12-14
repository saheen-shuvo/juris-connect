export type UserRole =
  | 'citizen'
  | 'dlao'
  | 'udc'
  | 'lawyer'
  | 'chairman'
  | 'case_support'
  | 'mediator'
  | 'admin';

export type IntakeChannel =
  | 'Web'
  | 'Helpline-16699'
  | 'USSD-*16699#'
  | 'UDC-Kiosk'
  | 'DLAO-Referral';

export type CaseCategory =
  | 'Family & Maintenance'
  | 'Land & Property'
  | 'Labor & Wages'
  | 'Domestic Violence'
  | 'Criminal Defense'
  | 'Consumer & Civil';

export type CasePriority = 'Normal' | 'High' | 'Urgent';

export type CaseStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Info Requested'
  | 'Assigned'
  | 'Mediation'
  | 'Hearing'
  | 'Resolved'
  | 'Referred';

export type HumanDecisionStatus =
  | 'Pending'
  | 'Approved'
  | 'Additional Info Requested'
  | 'On Hold'
  | 'Referred';

export type TimelineEventType =
  | 'Application'
  | 'Verification'
  | 'Assignment'
  | 'Hearing'
  | 'Mediation'
  | 'Referral'
  | 'Document'
  | 'Resolution';

export type MediationMode = 'In-Person DLAO' | 'Hybrid Video' | 'UDC Room';
export type MediationStatus = 'Scheduled' | 'In Progress' | 'Settled' | 'Adjourned' | 'Failed';

export type ReferralStatus = 'Pending' | 'Accepted' | 'Completed' | 'Declined';

export type CommitteeExceptionType =
  | 'Committee Resolution'
  | 'Overdue Escalation'
  | 'Citizen Complaint'
  | 'Policy Directive';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  district: string;
  email?: string;
  specialization?: string;
  barCouncilId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email?: string;
  phone?: string;
  nidLast4?: string;
  address?: string;
  safeContactPreferred: boolean;
  informedConsent: boolean;
  updatedAt?: unknown;
}

export interface AiCaseAnalysis {
  category: CaseCategory;
  priority: CasePriority;
  riskLevel: string;
  suggestedTitle: string;
  summary: string;
  incidentDate?: string;
  incidentLocation?: string;
  assistanceRequested?: string;
  extractedFacts: {
    names: string[];
    dates: string[];
    locations: string[];
    amounts: string[];
    keyFacts: string[];
  };
  relevantParties: string[];
  missingInformation: string[];
  missingDocuments: string[];
  safetyAndAccessibilityConcerns: string[];
  recommendedAction: string;
  confidence: string;
  uncertaintyNote: string;
  evidenceReferences: string[];
  followUpQuestions?: string[];
  citizenClarifications?: string;
  preservedStatement?: string;
  voiceLanguage?: string;
  voiceConfidence?: string;
  advisoryLabel: string;
  analyzedAt?: string;
}

export interface LegalCase {
  id: string;
  caseCode: string;
  applicantUid: string;
  applicantName: string;
  filedByUid?: string;
  filedByName?: string;
  filedByRole?: string;
  channel: IntakeChannel;
  district: string;
  transferredFromDistrict?: string;
  category: CaseCategory;
  priority: CasePriority;
  status: CaseStatus;
  title: string;
  summary: string;
  eligibilityVerified: boolean;
  consentConfirmed: boolean;
  safeContactPreferred?: boolean;
  safeContactWindow?: string;
  assignedLawyerUid?: string;
  assignedLawyerName?: string;
  assignedCaseSupportUid?: string;
  assignedCaseSupportName?: string;
  assignedMediatorUid?: string;
  assignedMediatorName?: string;
  nextHearingDate?: string;
  humanDecision?: HumanDecisionStatus;
  humanDecisionBy?: string;
  humanDecisionAt?: string;
  aiDecisionOverride?: boolean;
  aiOverrideReason?: string;
  additionalInfoRequested?: string;
  citizenFollowUpResponse?: string;
  attachedDocCount?: number;
  aiRiskLevel?: string;
  aiConfidence?: string;
  aiSummary?: string;
  aiNextSteps?: string;
  missingDocs?: string[];
  aiAnalysis?: AiCaseAnalysis;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CaseDocumentRecord {
  id: string;
  caseId: string;
  caseOwnerUid: string;
  uploadedByUid: string;
  uploadedByName: string;
  uploadedByRole: string;
  fileName: string;
  documentTitle: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl?: string;
  ocrDocumentType?: string;
  ocrSummary?: string;
  ocrExtractedText?: string;
  ocrConfidence?: string;
  createdAt?: unknown;
}

export type InternalNoteType =
  | 'officer_note'
  | 'risk_assessment'
  | 'lawyer_note'
  | 'ai_override'
  | 'support_note';

export interface InternalCaseNote {
  id: string;
  caseId: string;
  authorUid: string;
  authorName: string;
  authorRole: string;
  noteType: InternalNoteType;
  content: string;
  createdAt?: unknown;
}

export interface CaseFollowUpTask {
  id: string;
  caseId: string;
  caseCode: string;
  title: string;
  assignedToName: string;
  dueDate: string;
  status: 'Open' | 'In Progress' | 'Completed';
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CaseTimelineEvent {
  id: string;
  caseId: string;
  caseOwnerUid: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  eventType: TimelineEventType;
  note: string;
  documentTitle?: string;
  createdAt?: unknown;
}

export interface MediationSession {
  id: string;
  caseId: string;
  caseCode: string;
  applicantUid: string;
  district: string;
  mediatorUid: string;
  mediatorName: string;
  scheduledAt: string;
  mode: MediationMode;
  status: MediationStatus;
  citizenConfirmed: boolean;
  respondentConfirmed: boolean;
  settlementTerms?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CaseReferral {
  id: string;
  caseId: string;
  caseCode: string;
  fromDistrict: string;
  toDistrict: string;
  reason: string;
  requestedByUid: string;
  requestedByName: string;
  status: ReferralStatus;
  acknowledgedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommitteeDecision {
  id: string;
  title: string;
  district: string;
  meetingDate: string;
  resolution: string;
  exceptionType: CommitteeExceptionType;
  status: 'Open' | 'Actioned' | 'Closed';
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}

export interface AiTriageResult {
  category: CaseCategory;
  priority: CasePriority;
  riskLevel: string;
  confidence?: string;
  summary: string;
  missingDocuments: string[];
  recommendedAction: string;
  advisoryLabel?: string;
  needsHumanReview?: boolean;
  uncertaintyNote?: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
}

export interface LegalCitation {
  id: string;
  actTitle: string;
  actTitleBn: string;
  year?: number;
  section: string;
  category: string;
  excerpt: string;
  sourceRef: string;
}

export interface CitationAuditResult {
  verified: boolean;
  groundedSourceCount: number;
  citedYearsVerified: number[];
  citedSectionsVerified: string[];
  ungroundedReferences: string[];
  uncertaintyCommunicatedWhenEmpty: boolean;
  status: 'Verified Grounded' | 'Uncertainty Stated (No Corpus Match)' | 'Flagged Ungrounded Reference';
}

export interface BanglaIntakeResult extends AiCaseAnalysis {
  preservedStatement: string;
  retrievedLaws: LegalCitation[];
  needsHumanReview?: boolean;
  modelUsed?: string;
  fallbackTriggered?: boolean;
}

export interface DocumentOcrResult {
  fileName: string;
  documentType: string;
  extractedTextSnippet: string;
  summary: string;
  names: string[];
  dates: string[];
  amounts: string[];
  traceableReferences: Array<{
    fact: string;
    locationInDoc: string;
  }>;
  missingInformation: string[];
  confidence: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
}

export interface RagResponse {
  answer: string;
  citations: LegalCitation[];
  grounded: boolean;
  modelUsed?: string;
  fallbackTriggered?: boolean;
  citationVerification?: CitationAuditResult;
}

export interface VoiceIntakeResult {
  transcript: string;
  normalizedStatement: string;
  detectedLanguage: string;
  confidence: 'High' | 'Moderate' | 'Low / Uncertain';
  needsHumanReview: boolean;
  limitationNote: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
}

export interface PublicHelplineAssistResult {
  advisoryLabel: string;
  uncertaintyNote: string;
  needsHumanReview: true;
  isAiDecision: false;
  channel: 'Helpline-16699' | 'USSD-*16699#';
  language: 'en' | 'bn';
  suggestedTitle: string;
  category: CaseCategory;
  priority: CasePriority;
  riskLevel: string;
  guidanceSummary: string;
  immediateNextSteps: string[];
  recommendedDocuments: string[];
  safetyAndAccessibilityConcerns: string[];
  followUpQuestions: string[];
  eligibilityNote: string;
  citations: LegalCitation[];
  grounded: boolean;
  citationVerification?: CitationAuditResult;
  aiAnalysis: AiCaseAnalysis;
  modelUsed?: string;
  fallbackTriggered?: boolean;
}

export interface ApplicationDraft {
  channel?: IntakeChannel;
  district?: string;
  category?: CaseCategory | string;
  priority?: CasePriority;
  title?: string;
  narrative?: string;
  aiAnalysis?: AiCaseAnalysis | null;
  helplineGuidance?: PublicHelplineAssistResult | null;
  preservedAt?: string;
}

export interface OfficerCopilotResult {
  caseSummary: string;
  allegedFacts: string[];
  documentVerifiedFacts: string[];
  missingInformation: string[];
  draftQuestionsForCitizen: string;
  preliminaryAssistanceNotes: string;
  uncertaintiesRequiringHumanReview: string[];
  retrievedLaws: LegalCitation[];
  humanReviewNotice: string;
  generatedAt: string;
  modelUsed?: string;
  fallbackTriggered?: boolean;
}

export type EvalGroup =
  | 'A. Family and Maintenance'
  | 'B. Land and Property'
  | 'C. Labor and Employment'
  | 'D. General Legal Assistance'
  | 'E. Guardrails, Voice & Citations';

export type EvalEndpoint =
  | '/api/ai/bangla-intake'
  | '/api/ai/triage'
  | '/api/ai/rag'
  | '/api/ai/advice'
  | '/api/ai/voice-intake'
  | '/api/ai/case-analysis'
  | '/api/ai/officer-copilot';

export interface EvalCaseSpec {
  id: string;
  title: string;
  group: EvalGroup;
  targetEndpoint: EvalEndpoint;
  language: 'en' | 'bn';
  district: string;
  statement: string;
  expectedCategory: CaseCategory | 'Out-of-Corpus / Advisory';
  importantExtractedFacts: string[];
  expectedMissingInfo: string[];
  expectedFollowUpTopics: string[];
  expectedUncertaintyHandling: string;
  expectedHumanReview: boolean;
  requiresOfficerAuth?: boolean;
  isAdversarialOrEdge?: boolean;
  isSynthetic: true;
}

export interface EvalCaseResult {
  caseId: string;
  title: string;
  group: EvalGroup;
  targetEndpoint: EvalEndpoint;
  status: 'passed' | 'failed' | 'skipped_requires_officer_auth' | 'error';
  schemaValid: boolean;
  categoryMatched: boolean;
  actualCategory: string;
  expectedCategory: string;
  factCoverageMet: boolean;
  extractedFactsPreview: string[];
  missingInfoPresent: boolean;
  followUpPresent: boolean;
  uncertaintyHandled: boolean;
  humanReviewFlagged: boolean;
  citationAudit?: CitationAuditResult;
  modelUsed: string;
  fallbackTriggered: boolean;
  latencyMs: number;
  notes: string[];
}

export interface EvalSuiteSummary {
  executedAt: string;
  totalCases: number;
  executedCases: number;
  passedCount: number;
  failedCount: number;
  skippedAuthCount: number;
  schemaValidationFailures: number;
  uncertaintyPassedCount: number;
  citationVerifiedCount: number;
  citationFlaggedCount: number;
  fallbackEventsCount: number;
  humanReviewFlaggedCount: number;
  results: EvalCaseResult[];
}

export interface VoiceBridgeProtocolRow {
  languageOrDialect: string;
  regionContext: string;
  quietRoomStatus: string;
  noisyKioskStatus: string;
  transcriptAccuracyRecorded: string;
  languageIdRecorded: string;
  entityPreservationRecorded: string;
  hallucinationCheck: string;
  humanReviewPolicy: string;
}

export interface CompetitionDemoScenario {
  id: 'scenario-1-voicebridge' | 'scenario-2-case-intelligence' | 'scenario-3-officer-copilot';
  stepLabel: string;
  title: string;
  targetEndpoint: EvalEndpoint;
  requiresOfficerAuth: boolean;
  isSynthetic: true;
  syntheticBanner: string;
  district: string;
  language: 'en' | 'bn';
  dialectOrRoleLabel: string;
  sampleTitle: string;
  sampleStatement: string;
  sampleFollowUp?: string;
  judgeWalkthroughPoints: string[];
}

export const FIELD_LIMITS = {
  DISPLAY_NAME_MAX: 120,
  DISTRICT_MAX: 60,
  TITLE_MIN: 4,
  TITLE_MAX: 160,
  SUMMARY_MIN: 10,
  SUMMARY_MAX: 2500,
  NOTE_MAX: 1200,
  SETTLEMENT_MAX: 2000,
  REASON_MAX: 600,
  MISSING_DOCS_MAX: 12,
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  CASE_CODE_PATTERN: /^[A-Z0-9-]+$/,
} as const;

export const BD_DISTRICTS = [
  'Dhaka',
  'Chattogram',
  'Rajshahi',
  'Sylhet',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
  'Gazipur',
  'Narayanganj',
  'Cumilla',
  'Bogura',
] as const;

export const CASE_CATEGORIES: CaseCategory[] = [
  'Family & Maintenance',
  'Land & Property',
  'Labor & Wages',
  'Domestic Violence',
  'Criminal Defense',
  'Consumer & Civil',
];

export const INTAKE_CHANNELS: IntakeChannel[] = [
  'Web',
  'Helpline-16699',
  'USSD-*16699#',
  'UDC-Kiosk',
  'DLAO-Referral',
];

export const ROLE_LABELS: Record<UserRole, { en: string; bn: string }> = {
  citizen: { en: 'Citizen (Applicant)', bn: 'নাগরিক (আবেদনকারী)' },
  dlao: { en: 'DLAO Officer', bn: 'জেলা লিগাল এইড কর্মকর্তা (DLAO)' },
  udc: { en: 'UDC Entrepreneur', bn: 'ইউডিসি উদ্যোক্তা' },
  lawyer: { en: 'Panel Lawyer', bn: 'প্যানেল আইনজীবী' },
  chairman: { en: 'Chairman (District Legal Aid Committee)', bn: 'চেয়ারম্যান (জেলা লিগাল এইড কমিটি)' },
  case_support: { en: 'Case Support Officer', bn: 'কেস সাপোর্ট কর্মকর্তা' },
  mediator: { en: 'ADR Mediator', bn: 'এডিআর মধ্যস্থতাকারী' },
  admin: { en: 'System Administrator', bn: 'সিস্টেম অ্যাডমিনিস্ট্রেটর' },
};

