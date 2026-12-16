import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ExternalLink,
  FileText,
  FileUp,
  FolderOpen,
  Headphones,
  Home,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  PhoneCall,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { requestPublicHelplineAssist } from '../lib/aiClient';
import {
  fetchAuthorizedCaseDocumentBlob,
  lookupCaseByCode,
  submitLegalCase,
  subscribeCaseDocuments,
  subscribeCaseTimeline,
  uploadCaseDocument,
} from '../lib/caseService';
import {
  buildApplicationDraftFromHelpline,
  buildMobileWebApplicationDraft,
  buildRestoredCitizenPortalState,
  CASE_CATEGORY_LABELS_BN,
  MOBILE_MINI_APP_MENU,
  resolveMobileScreenFromKeypadKey,
  submitMobileApplicationWorkflow,
  type MobileMiniAppScreen,
} from '../lib/draftContinuity';
import { COPY, type Lang } from '../lib/i18n';
import { canSubmitCitizenDraft } from '../lib/permissions';
import { validateFileForCaseStorage } from '../lib/storageValidation';
import {
  BD_DISTRICTS,
  CASE_CATEGORIES,
  FIELD_LIMITS,
  type AiCaseAnalysis,
  type ApplicationDraft,
  type CaseCategory,
  type CaseDocumentRecord,
  type CasePriority,
  type CaseTimelineEvent,
  type IntakeChannel,
  type LegalCase,
  type PublicHelplineAssistResult,
  type UserProfile,
  type UserRole,
} from '../types/legalbd';
import {
  DocumentPreviewModal,
  type ActiveDocumentPreview,
} from './DocumentPreviewModal';
import {
  Helpline16699Simulator,
  type HelplineSimulatorController,
} from './Helpline16699Simulator';
import { VoiceBridgePanel, type VoiceBridgeApplyPayload } from './VoiceBridgePanel';
import { JurisConnectLogo } from './OfficialEmblems';

export interface MobilePortalMiniAppHookProps {
  lang: Lang;
  cases: LegalCase[];
  isAuthenticated: boolean;
  user?: User | null;
  profile?: UserProfile | null;
  userRole?: UserRole;
  hasDistrictAccess?: boolean;
  isAdminUser?: boolean;
  initialDraft?: ApplicationDraft | null;
  onSignIn: () => void;
  onLaunchApplication: (prefill: ApplicationDraft) => void;
  onPreserveDraft?: (draft: ApplicationDraft | null) => void;
  onApplicationSubmitted?: () => void;
}

export function useMobilePortalMiniAppState({
  lang,
  cases,
  isAuthenticated,
  user = null,
  profile = null,
  userRole,
  hasDistrictAccess = false,
  isAdminUser = false,
  initialDraft = null,
  onSignIn,
  onLaunchApplication,
  onPreserveDraft,
  onApplicationSubmitted,
}: MobilePortalMiniAppHookProps) {
  const effectiveRole = userRole ?? profile?.role;
  const canCitizenSubmit = !isAuthenticated || canSubmitCitizenDraft(effectiveRole);
  const isStaffBlocked = Boolean(isAuthenticated && !canSubmitCitizenDraft(effectiveRole));
  const isUdcMode = effectiveRole === 'udc';

  const initialRestored = useMemo(
    () =>
      buildRestoredCitizenPortalState(initialDraft, {
        isUdcMode,
        defaultDistrict: profile?.district || 'Dhaka',
      }),
    []
  );

  const [screen, setScreen] = useState<MobileMiniAppScreen>('home');
  const [channel, setChannel] = useState<IntakeChannel>(
    initialDraft?.channel || 'Web'
  );
  const [district, setDistrict] = useState<string>(initialRestored.district);
  const [category, setCategory] = useState<CaseCategory>(initialRestored.category);
  const [priority, setPriority] = useState<CasePriority>(initialRestored.priority);
  const [title, setTitle] = useState<string>(initialRestored.title);
  const [narrative, setNarrative] = useState<string>(initialRestored.summary);
  const [assistedApplicantName, setAssistedApplicantName] = useState<string>('');
  const [consentConfirmed, setConsentConfirmed] = useState<boolean>(false);

  const [aiAnalysis, setAiAnalysis] = useState<AiCaseAnalysis | null>(
    initialDraft?.aiAnalysis ?? null
  );
  const [helplineGuidance, setHelplineGuidance] =
    useState<PublicHelplineAssistResult | null>(initialDraft?.helplineGuidance ?? null);
  const [voiceMetadata, setVoiceMetadata] = useState<{
    detectedLanguage: string;
    confidence: string;
  } | null>(null);

  const [pendingAttachment, setPendingAttachment] = useState<File | null>(null);
  const [pendingAudioAttachment, setPendingAudioAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [submittedCase, setSubmittedCase] = useState<{
    id: string;
    caseCode: string;
    channel: IntakeChannel;
    attachmentNote?: string;
  } | null>(null);

  // Feature 2: Track My Case
  const [lookupInput, setLookupInput] = useState<string>('');
  const [trackedCase, setTrackedCase] = useState<LegalCase | null>(null);
  const [lookupLoading, setLookupLoading] = useState<boolean>(false);
  const [lookupAttempted, setLookupAttempted] = useState<boolean>(false);
  const [lookupError, setLookupError] = useState<string>('');
  const [trackedTimeline, setTrackedTimeline] = useState<CaseTimelineEvent[]>([]);

  // Feature 3 & 5: Helpline 16699 + AI Legal Help
  const [helplineChannel, setHelplineChannel] = useState<'Helpline-16699' | 'USSD-*16699#'>(
    'Helpline-16699'
  );
  const [aiQueryNarrative, setAiQueryNarrative] = useState<string>(initialRestored.summary);
  const [aiLang, setAiLang] = useState<Lang>(lang);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string>('');

  // Feature 6: My Documents (live case evidence)
  const [selectedDocCaseId, setSelectedDocCaseId] = useState<string>('');
  const [caseDocs, setCaseDocs] = useState<CaseDocumentRecord[]>([]);
  const [uploadingCaseDoc, setUploadingCaseDoc] = useState<boolean>(false);
  const [docUploadNotice, setDocUploadNotice] = useState<string>('');
  const [docUploadError, setDocUploadError] = useState<string>('');
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [docPreview, setDocPreview] = useState<ActiveDocumentPreview | null>(null);

  const prevInitialDraftRef = useRef<ApplicationDraft | null>(initialDraft);

  useEffect(() => {
    setAiLang(lang);
  }, [lang]);

  // Sync external initialDraft updates (e.g. restore OR explicit non-null -> null discard/submission in App.tsx)
  useEffect(() => {
    const prevDraft = prevInitialDraftRef.current;
    prevInitialDraftRef.current = initialDraft;
    if (!initialDraft) {
      if (prevDraft && !submittedCase) {
        setChannel('Web');
        setTitle('');
        setNarrative('');
        setAiQueryNarrative('');
        setAssistedApplicantName('');
        setConsentConfirmed(false);
        setAiAnalysis(null);
        setHelplineGuidance(null);
        setVoiceMetadata(null);
        setPendingAttachment(null);
        setPendingAudioAttachment(null);
        setSubmitError('');
      }
      return;
    }
    const restored = buildRestoredCitizenPortalState(initialDraft, {
      isUdcMode,
      defaultDistrict: profile?.district || 'Dhaka',
    });
    if (initialDraft.channel) setChannel(initialDraft.channel);
    setDistrict(restored.district);
    setCategory(restored.category);
    setPriority(restored.priority);
    if (restored.title) setTitle(restored.title);
    if (restored.summary) {
      setNarrative(restored.summary);
      setAiQueryNarrative((prev) => prev || restored.summary);
    }
    if (initialDraft.aiAnalysis) setAiAnalysis(initialDraft.aiAnalysis);
    if (initialDraft.helplineGuidance) setHelplineGuidance(initialDraft.helplineGuidance);
  }, [initialDraft, isUdcMode, profile?.district, submittedCase]);

  // Subscribe to authorized timeline events for tracked case
  useEffect(() => {
    if (!isAuthenticated || !trackedCase?.id) {
      setTrackedTimeline([]);
      return;
    }
    const unsub = subscribeCaseTimeline(trackedCase.id, setTrackedTimeline);
    return () => unsub();
  }, [isAuthenticated, trackedCase?.id]);

  // Default selected doc case to first authorized case
  useEffect(() => {
    if (!isAuthenticated) {
      setSelectedDocCaseId('');
      setCaseDocs([]);
      return;
    }
    if (!selectedDocCaseId && cases.length > 0) {
      setSelectedDocCaseId(cases[0].id);
    } else if (
      selectedDocCaseId &&
      cases.length > 0 &&
      !cases.some((c) => c.id === selectedDocCaseId) &&
      trackedCase?.id !== selectedDocCaseId
    ) {
      setSelectedDocCaseId(cases[0].id);
    }
  }, [isAuthenticated, cases, selectedDocCaseId, trackedCase?.id]);

  // Subscribe to authorized Storage document records for selected case
  useEffect(() => {
    if (!isAuthenticated || !selectedDocCaseId) {
      setCaseDocs([]);
      return;
    }
    const unsub = subscribeCaseDocuments(selectedDocCaseId, setCaseDocs);
    return () => unsub();
  }, [isAuthenticated, selectedDocCaseId]);

  const handleKeypadKey = (key: string) => {
    setScreen((prev) => resolveMobileScreenFromKeypadKey(prev, key));
  };

  const syncDraftToParent = (overrides?: Partial<{ channel: IntakeChannel }>) => {
    const nextDraft = buildMobileWebApplicationDraft({
      channel: overrides?.channel || channel || 'Web',
      district,
      category,
      priority,
      title,
      narrative,
      aiAnalysis,
      helplineGuidance,
    });
    if (nextDraft) {
      onPreserveDraft?.(nextDraft);
    }
    return nextDraft;
  };

  const handleStageDocumentFile = async (file: File | null) => {
    setAttachmentError('');
    if (!file) {
      setPendingAttachment(null);
      return;
    }
    const validation = await validateFileForCaseStorage(file, 'document');
    if (!validation.ok) {
      setAttachmentError(validation.error);
      return;
    }
    const normalizedFile =
      file.type === validation.mimeType
        ? file
        : new File([file], file.name, { type: validation.mimeType });
    setPendingAttachment(normalizedFile);
  };

  const handleSubmitApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmittedCase(null);

    const effectiveChannel: IntakeChannel = 'Web';
    setChannel(effectiveChannel);

    setSubmitting(true);
    try {
      const outcome = await submitMobileApplicationWorkflow(
        {
          input: {
            channel: effectiveChannel,
            district,
            category,
            priority,
            title,
            narrative,
            consentConfirmed,
            assistedApplicantName,
            aiAnalysis,
            helplineGuidance,
          },
          isAuthenticated,
          uid: user?.uid,
          displayName: profile?.displayName || user?.displayName || 'JurisConnect Citizen',
          userRole: effectiveRole,
        },
        {
          submitCase: submitLegalCase,
          onAuthRequired: (draft) => {
            onPreserveDraft?.(draft);
            onLaunchApplication(draft);
          },
          onStaffBlocked: (draft) => {
            onPreserveDraft?.(draft);
          },
          onSubmitted: () => {
            onApplicationSubmitted?.();
          },
        }
      );

      if (outcome.status === 'validation_error') {
        setSubmitError(outcome.error);
        return;
      }
      if (outcome.status === 'auth_required') {
        return;
      }
      if (outcome.status === 'staff_blocked') {
        setSubmitError(outcome.error);
        return;
      }
      if (outcome.status === 'error') {
        setSubmitError(outcome.error);
        return;
      }

      const attachmentNotes: string[] = [];
      if (pendingAttachment && user && profile) {
        try {
          await uploadCaseDocument({
            caseId: outcome.id,
            caseCode: outcome.caseCode,
            caseOwnerUid: user.uid,
            file: pendingAttachment,
            actorUid: user.uid,
            actorName: profile.displayName,
            actorRole: profile.role,
          });
          attachmentNotes.push(
            lang === 'bn'
              ? 'প্রমাণ নথি সংযুক্ত করা হয়েছে'
              : 'Evidence document uploaded to Firebase Storage'
          );
        } catch (err) {
          attachmentNotes.push(
            `Document upload warning: ${err instanceof Error ? err.message : 'Storage error'}`
          );
        }
      }

      if (pendingAudioAttachment && user && profile) {
        try {
          await uploadCaseDocument({
            caseId: outcome.id,
            caseCode: outcome.caseCode,
            caseOwnerUid: user.uid,
            file: pendingAudioAttachment,
            documentTitle: `VoiceBridge Audio (${voiceMetadata?.detectedLanguage || 'Voice Intake'})`,
            actorUid: user.uid,
            actorName: profile.displayName,
            actorRole: profile.role,
          });
          attachmentNotes.push('Voice recording uploaded to Firebase Storage');
        } catch (err) {
          attachmentNotes.push(
            `Voice audio warning: ${err instanceof Error ? err.message : 'Storage error'}`
          );
        }
      }

      setSubmittedCase({
        id: outcome.id,
        caseCode: outcome.caseCode,
        channel: outcome.channel,
        attachmentNote: attachmentNotes.join(' · ') || undefined,
      });
      setSelectedDocCaseId(outcome.id);
      setTitle('');
      setNarrative('');
      setAssistedApplicantName('');
      setConsentConfirmed(false);
      setPendingAttachment(null);
      setPendingAudioAttachment(null);
      setAiAnalysis(null);
      setHelplineGuidance(null);
      setVoiceMetadata(null);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrackCase = async (explicitCode?: string) => {
    const clean = (explicitCode ?? lookupInput).trim().toUpperCase();
    if (!clean) return;
    setLookupInput(clean);
    setLookupAttempted(true);
    setLookupError('');
    setTrackedCase(null);

    if (!isAuthenticated) {
      setLookupError(
        lang === 'bn'
          ? 'লাইভ মামলার অবস্থা দেখতে অনুগ্রহ করে সাইন ইন করুন।'
          : 'Sign in to query live Firestore case records.'
      );
      return;
    }

    const localMatch = cases.find((c) => c.caseCode.trim().toUpperCase() === clean);
    if (localMatch) {
      setTrackedCase(localMatch);
      return;
    }

    setLookupLoading(true);
    try {
      const found = await lookupCaseByCode(clean, {
        hasDistrictAccess,
        isAdmin: isAdminUser,
        userDistrict: profile?.district || 'Dhaka',
      });
      setTrackedCase(found);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to look up Case ID.');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleRunPublicAiHelp = async (sourceChannel: 'Helpline-16699' | 'USSD-*16699#' = 'Helpline-16699') => {
    const text = (aiQueryNarrative || narrative).trim();
    setAiError('');
    if (text.length < 10) {
      setAiError(
        aiLang === 'bn'
          ? 'অনুগ্রহ করে কমপক্ষে ১০ অক্ষরের বিবরণ লিখুন।'
          : 'Please describe your legal issue in at least 10 characters.'
      );
      return;
    }
    setAiLoading(true);
    try {
      const guidance = await requestPublicHelplineAssist({
        narrative: text.slice(0, FIELD_LIMITS.SUMMARY_MAX),
        title: title.trim() || undefined,
        district,
        category,
        channel: sourceChannel,
        language: aiLang,
      });
      setHelplineGuidance(guidance);
      setAiAnalysis(guidance.aiAnalysis);
      if (guidance.category && CASE_CATEGORIES.includes(guidance.category)) {
        setCategory(guidance.category);
      }
      if (guidance.priority) {
        setPriority(guidance.priority);
      }
      if (!title.trim() && guidance.suggestedTitle) {
        setTitle(guidance.suggestedTitle);
      }
      if (!narrative.trim()) {
        setNarrative(text);
      }

      const updatedDraft = buildApplicationDraftFromHelpline({
        channel: sourceChannel,
        district,
        category: guidance.category,
        title: title.trim() || guidance.suggestedTitle,
        narrative: narrative.trim() || text,
        guidance,
      });
      if (updatedDraft) {
        onPreserveDraft?.(updatedDraft);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach Helpline AI service.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyGuidanceToApplication = (targetChannel: IntakeChannel = 'Web') => {
    const cleanText = (narrative || aiQueryNarrative).trim();
    if (cleanText && !narrative.trim()) {
      setNarrative(cleanText);
    }
    if (!title.trim() && helplineGuidance?.suggestedTitle) {
      setTitle(helplineGuidance.suggestedTitle);
    }
    if (helplineGuidance?.category && CASE_CATEGORIES.includes(helplineGuidance.category)) {
      setCategory(helplineGuidance.category);
    }
    if (helplineGuidance?.priority) {
      setPriority(helplineGuidance.priority);
    }
    setChannel(targetChannel);
    const nextDraft = buildMobileWebApplicationDraft({
      channel: targetChannel,
      district,
      category: helplineGuidance?.category || category,
      priority: helplineGuidance?.priority || priority,
      title: title.trim() || helplineGuidance?.suggestedTitle || '',
      narrative: cleanText,
      aiAnalysis: helplineGuidance?.aiAnalysis || aiAnalysis,
      helplineGuidance,
    });
    if (nextDraft) {
      onPreserveDraft?.(nextDraft);
    }
    setScreen('apply');
  };

  const handleApplyVoiceBridge = (payload: VoiceBridgeApplyPayload) => {
    setNarrative(payload.editableText);
    setAiQueryNarrative(payload.editableText);
    setVoiceMetadata({
      detectedLanguage: payload.detectedLanguage,
      confidence: payload.confidence,
    });
    if (payload.attachAudio && payload.audioFile) {
      setPendingAudioAttachment(payload.audioFile);
    } else {
      setPendingAudioAttachment(null);
    }
    const nextDraft = buildMobileWebApplicationDraft({
      channel: 'Web',
      district,
      category,
      priority,
      title: title.trim() || `Voice Intake — ${district}`,
      narrative: payload.editableText,
      aiAnalysis,
      helplineGuidance,
    });
    if (nextDraft) {
      onPreserveDraft?.(nextDraft);
    }
    setScreen('apply');
  };

  const handleUploadDocToSelectedCase = async (file: File | null) => {
    setDocUploadNotice('');
    setDocUploadError('');
    if (!file) return;
    if (!isAuthenticated || !user || !profile) {
      setDocUploadError('Please sign in to upload documents to an authorized case.');
      return;
    }
    const targetCase =
      cases.find((c) => c.id === selectedDocCaseId) ||
      (trackedCase?.id === selectedDocCaseId ? trackedCase : undefined);
    if (!targetCase) {
      setDocUploadError('Select an authorized case before uploading documents.');
      return;
    }
    const validation = await validateFileForCaseStorage(file, 'document');
    if (!validation.ok) {
      setDocUploadError(validation.error);
      return;
    }
    const normalizedFile =
      file.type === validation.mimeType
        ? file
        : new File([file], file.name, { type: validation.mimeType });

    setUploadingCaseDoc(true);
    try {
      await uploadCaseDocument({
        caseId: targetCase.id,
        caseCode: targetCase.caseCode,
        caseOwnerUid: targetCase.applicantUid,
        file: normalizedFile,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
      });
      setDocUploadNotice(
        `Uploaded "${normalizedFile.name}" to Firebase Storage for ${targetCase.caseCode}.`
      );
    } catch (err) {
      setDocUploadError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploadingCaseDoc(false);
    }
  };

  const handleOpenAuthorizedDoc = async (record: CaseDocumentRecord) => {
    if (openingDocId) return;
    setDocUploadError('');
    setOpeningDocId(record.id);
    try {
      const { blob, mimeType } = await fetchAuthorizedCaseDocumentBlob(record);
      setDocPreview({ record, blob, mimeType });
    } catch (err) {
      setDocUploadError(err instanceof Error ? err.message : 'Unable to open document.');
    } finally {
      setOpeningDocId(null);
    }
  };

  const handleDiscardMiniAppDraft = () => {
    setTitle('');
    setNarrative('');
    setAiQueryNarrative('');
    setAiAnalysis(null);
    setHelplineGuidance(null);
    setVoiceMetadata(null);
    setPendingAttachment(null);
    setPendingAudioAttachment(null);
    setConsentConfirmed(false);
    setSubmitError('');
    onPreserveDraft?.(null);
  };

  return {
    lang,
    cases,
    isAuthenticated,
    user,
    profile,
    effectiveRole,
    canCitizenSubmit,
    isStaffBlocked,
    isUdcMode,
    screen,
    setScreen,
    channel,
    setChannel,
    district,
    setDistrict,
    category,
    setCategory,
    priority,
    setPriority,
    title,
    setTitle,
    narrative,
    setNarrative,
    assistedApplicantName,
    setAssistedApplicantName,
    consentConfirmed,
    setConsentConfirmed,
    aiAnalysis,
    helplineGuidance,
    voiceMetadata,
    pendingAttachment,
    pendingAudioAttachment,
    setPendingAudioAttachment,
    attachmentError,
    submitting,
    submitError,
    submittedCase,
    setSubmittedCase,
    lookupInput,
    setLookupInput,
    trackedCase,
    lookupLoading,
    lookupAttempted,
    lookupError,
    trackedTimeline,
    helplineChannel,
    setHelplineChannel,
    aiQueryNarrative,
    setAiQueryNarrative,
    aiLang,
    setAiLang,
    aiLoading,
    aiError,
    selectedDocCaseId,
    setSelectedDocCaseId,
    caseDocs,
    uploadingCaseDoc,
    docUploadNotice,
    docUploadError,
    openingDocId,
    docPreview,
    setDocPreview,
    handleKeypadKey,
    syncDraftToParent,
    handleStageDocumentFile,
    handleSubmitApply,
    handleTrackCase,
    handleRunPublicAiHelp,
    handleApplyGuidanceToApplication,
    handleApplyVoiceBridge,
    handleUploadDocToSelectedCase,
    handleOpenAuthorizedDoc,
    handleDiscardMiniAppDraft,
    onSignIn,
    onLaunchApplication,
  };
}

export type MobilePortalMiniAppController = ReturnType<typeof useMobilePortalMiniAppState>;

interface MobilePortalMiniAppProps {
  controller: MobilePortalMiniAppController;
  variant: 'compact' | 'expanded';
  helplineController?: HelplineSimulatorController;
  onRequestExpand?: () => void;
  onOpenHelplineSimulator?: () => void;
  onCloseExpanded?: () => void;
}

const MENU_ICON_MAP: Record<Exclude<MobileMiniAppScreen, 'home'>, React.ReactNode> = {
  apply: <FileUp className="w-4 h-4 text-[#059669]" />,
  track: <Search className="w-4 h-4 text-[#059669]" />,
  helpline: <PhoneCall className="w-4 h-4 text-[#059669]" />,
  voicebridge: <Mic className="w-4 h-4 text-[#059669]" />,
  ai_help: <Sparkles className="w-4 h-4 text-[#059669]" />,
  documents: <FolderOpen className="w-4 h-4 text-[#059669]" />,
};

export const MobilePortalMiniApp: React.FC<MobilePortalMiniAppProps> = ({
  controller,
  variant,
  helplineController,
  onRequestExpand,
  onOpenHelplineSimulator,
  onCloseExpanded,
}) => {
  const c = controller;
  const isCompact = variant === 'compact';
  const t = COPY[c.lang];
  const isBn = c.lang === 'bn';

  const activeMenuItem = MOBILE_MINI_APP_MENU.find((item) => item.id === c.screen);
  const currentHeaderTitle =
    c.screen === 'home'
      ? isBn
        ? 'জুরিসকানেক্ট পোর্টাল'
        : 'JurisConnect Portal'
      : isBn
        ? activeMenuItem?.labelBn || ''
        : activeMenuItem?.labelEn || '';

  const authorizedTrackAndDocCases = useMemo(() => {
    const map = new Map<string, LegalCase>();
    c.cases.forEach((item) => map.set(item.id, item));
    if (c.trackedCase) map.set(c.trackedCase.id, c.trackedCase);
    return Array.from(map.values());
  }, [c.cases, c.trackedCase]);

  const roleStatusText = !c.isAuthenticated
    ? isBn
      ? 'অতিথি প্রিভিউ'
      : 'Guest Preview'
    : c.isStaffBlocked
      ? `${c.effectiveRole?.toUpperCase()} · View Only`
      : c.isUdcMode
        ? 'UDC Assisted'
        : isBn
          ? 'নাগরিক অ্যাকাউন্ট'
          : 'Citizen Signed In';

  return (
    <div
      className={
        isCompact
          ? 'flex-1 bg-[#E1F7EC] text-[#0A2E23] rounded-xl border-2 border-[#154435] flex flex-col overflow-hidden min-h-0'
          : 'flex flex-col bg-[#F3FBF7] dark:bg-[#0B261E] text-[#0A2E23] dark:text-emerald-50 rounded-2xl border border-[#CBECE0] dark:border-[#164638] overflow-hidden max-h-[85vh]'
      }
    >
      {/* Top App Bar */}
      <div
        className={
          isCompact
            ? 'px-2.5 py-1.5 border-b border-[#0A2E23]/15 bg-[#D4F1E3] flex items-center justify-between gap-1.5 shrink-0'
            : 'px-4 sm:px-5 py-3 border-b border-[#CBECE0] dark:border-[#164638] bg-white dark:bg-[#081F18] flex items-center justify-between gap-3 shrink-0'
        }
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {c.screen !== 'home' ? (
            <button
              type="button"
              onClick={() => c.setScreen('home')}
              aria-label="Back to phone menu"
              className={
                isCompact
                  ? 'p-1 rounded hover:bg-[#059669]/15 text-[#047857] cursor-pointer shrink-0'
                  : 'min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] text-[#047857] dark:text-[#6EE7B7] cursor-pointer shrink-0'
              }
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          ) : (
            <JurisConnectLogo className={isCompact ? 'w-4 h-4 shrink-0' : 'w-6 h-6 shrink-0'} />
          )}
          <span
            className={
              isCompact
                ? 'text-[11px] font-bold truncate text-[#0A2E23]'
                : 'text-sm font-bold truncate text-[#0A2E23] dark:text-white'
            }
          >
            {currentHeaderTitle}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isCompact && onRequestExpand ? (
            <button
              type="button"
              onClick={onRequestExpand}
              aria-label="Expand mobile portal view"
              title="Expand View"
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#059669] hover:bg-[#047857] text-white text-[9px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-2.5 h-2.5" />
              <span>Expand</span>
            </button>
          ) : null}
          {!isCompact && onCloseExpanded ? (
            <button
              type="button"
              onClick={onCloseExpanded}
              aria-label="Close expanded mobile portal"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg bg-[#ECFDF5] dark:bg-[#103228] text-[#426357] dark:text-emerald-200 hover:text-[#0A2E23] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Expanded Navigation Strip (only in Expanded Modal) */}
      {!isCompact && (
        <div className="px-4 sm:px-5 py-2 border-b border-[#CBECE0] dark:border-[#164638] bg-[#F3FBF7] dark:bg-[#0A221A] flex items-center gap-1.5 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => c.setScreen('home')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              c.screen === 'home'
                ? 'bg-[#059669] text-white'
                : 'bg-white dark:bg-[#103228] text-[#0A2E23] dark:text-emerald-100 border border-[#CBECE0] dark:border-[#1D5242]'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>{isBn ? 'হোম' : 'Menu'}</span>
          </button>
          {MOBILE_MINI_APP_MENU.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => c.setScreen(item.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                c.screen === item.id
                  ? 'bg-[#059669] text-white'
                  : 'bg-white dark:bg-[#103228] text-[#0A2E23] dark:text-emerald-100 border border-[#CBECE0] dark:border-[#1D5242] hover:border-[#059669]'
              }`}
            >
              {item.keyNumber}. {isBn ? item.labelBn : item.labelEn}
            </button>
          ))}
        </div>
      )}

      {/* Scrollable Screen Body */}
      <div
        className={
          isCompact
            ? 'flex-1 overflow-y-auto overscroll-contain p-2.5 space-y-2 text-[11px]'
            : 'flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4 text-xs'
        }
      >
        {/* SCREEN: HOME MENU */}
        {c.screen === 'home' && (
          <div className="space-y-2.5">
            <div
              className={
                isCompact
                  ? 'bg-white/85 border border-[#B5E2D1] rounded-lg p-2 flex items-center justify-between gap-2'
                  : 'bg-white dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3'
              }
            >
              <div className="min-w-0">
                <p className="font-bold text-[#047857] dark:text-[#6EE7B7] truncate">
                  {isBn ? 'নাগরিক আইনি সেবা' : 'Citizen Legal Aid Mini-Portal'}
                </p>
                <p className="text-[10px] text-[#426357] dark:text-emerald-200/80 truncate">
                  {roleStatusText} · 16699 / Web
                </p>
              </div>
              {!c.isAuthenticated && (
                <button
                  type="button"
                  onClick={c.onSignIn}
                  className="px-2.5 py-1.5 text-[10px] font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-md cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t.signIn}
                </button>
              )}
            </div>

            {(c.title.trim() || c.narrative.trim()) && (
              <div
                className={
                  isCompact
                    ? 'bg-amber-50 border border-amber-200 rounded-lg p-2 flex items-center justify-between gap-2'
                    : 'bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3 flex items-center justify-between gap-3'
                }
              >
                <div className="min-w-0">
                  <p className="font-semibold text-amber-950 dark:text-amber-100 truncate">
                    {isBn ? 'অসম্পূর্ণ খসড়া সংরক্ষিত' : 'Draft Ready'} · {c.district}
                  </p>
                  <p className="text-[10px] text-amber-800 dark:text-amber-200/80 truncate">
                    {c.category}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => c.setScreen('apply')}
                    className="px-2 py-1 text-[10px] font-semibold bg-[#059669] text-white rounded cursor-pointer"
                  >
                    {isBn ? 'চালু করুন' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    onClick={c.handleDiscardMiniAppDraft}
                    aria-label="Discard draft"
                    className="p-1 text-amber-800 dark:text-amber-200 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            <div className={isCompact ? 'grid grid-cols-1 gap-1.5' : 'grid grid-cols-1 sm:grid-cols-2 gap-3'}>
              {MOBILE_MINI_APP_MENU.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => c.setScreen(item.id)}
                  className={
                    isCompact
                      ? 'w-full min-h-[42px] bg-white hover:bg-[#F3FBF7] border border-[#B5E2D1] hover:border-[#059669] rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer'
                      : 'w-full min-h-[56px] bg-white dark:bg-[#103228] hover:border-[#059669] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer'
                  }
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-md bg-[#E6F7F0] dark:bg-[#0B261E] flex items-center justify-center shrink-0">
                      {MENU_ICON_MAP[item.id]}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-[#0A2E23] dark:text-white truncate">
                        {item.keyNumber}. {isBn ? item.labelBn : item.labelEn}
                      </p>
                      <p className="text-[10px] text-[#426357] dark:text-emerald-200/75 truncate">
                        {isBn ? item.shortDescBn : item.shortDescEn}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#547A6C] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* FEATURE 1: APPLY FOR LEGAL AID */}
        {c.screen === 'apply' && (
          <div className="space-y-2.5">
            {c.submittedCase ? (
              <div className="bg-white dark:bg-[#103228] border border-emerald-400 dark:border-emerald-700 rounded-xl p-4 space-y-3">
                <div className="flex items-start gap-2 text-[#047857] dark:text-[#6EE7B7]">
                  <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-sm">
                      {isBn ? 'আবেদন সফলভাবে নিবন্ধিত হয়েছে!' : 'Application Registered!'}
                    </p>
                    <p className="text-[11px] text-[#0A2E23] dark:text-emerald-100">
                      Unified Case ID:{' '}
                      <span className="font-mono font-bold tabular-nums text-[#047857] dark:text-[#6EE7B7]">
                        {c.submittedCase.caseCode}
                      </span>
                    </p>
                    <p className="text-[10px] text-[#426357] dark:text-emerald-200/80">
                      Channel: {c.submittedCase.channel} · Queued for human DLAO officer verification.
                    </p>
                    {c.submittedCase.attachmentNote && (
                      <p className="text-[10px] text-[#059669] dark:text-[#6EE7B7]">
                        {c.submittedCase.attachmentNote}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const code = c.submittedCase?.caseCode || '';
                      c.setScreen('track');
                      void c.handleTrackCase(code);
                    }}
                    className="px-3 py-1.5 text-[11px] font-semibold bg-[#059669] hover:bg-[#047857] text-white rounded-lg cursor-pointer"
                  >
                    {isBn ? 'কেস ট্র্যাক করুন' : 'Track This Case'}
                  </button>
                  <button
                    type="button"
                    onClick={() => c.setSubmittedCase(null)}
                    className="px-3 py-1.5 text-[11px] font-semibold bg-[#E6F7F0] dark:bg-[#0B261E] text-[#0A2E23] dark:text-emerald-100 rounded-lg cursor-pointer"
                  >
                    {isBn ? 'আরেকটি আবেদন' : 'New Application'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={c.handleSubmitApply} className="space-y-2.5">
                {c.isStaffBlocked && (
                  <div className="bg-amber-50 border border-amber-300 rounded-lg p-2.5 text-[10px] text-amber-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      {isBn
                        ? 'স্টাফ অ্যাকাউন্ট থেকে নাগরিক আবেদন জমা দেওয়া যায় না। খসড়া সেশন মেমরিতে সংরক্ষিত থাকবে।'
                        : 'Staff accounts cannot submit citizen applications. Your draft will stay preserved in session memory until you switch to a citizen or UDC account.'}
                    </span>
                  </div>
                )}

                {(c.helplineGuidance || c.voiceMetadata) && (
                  <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-2 text-[10px] text-[#047857] flex items-center justify-between gap-2">
                    <span>
                      {c.voiceMetadata
                        ? `VoiceBridge (${c.voiceMetadata.detectedLanguage}) applied`
                        : 'AI Legal Help summary attached (human review required)'}
                    </span>
                  </div>
                )}

                {c.isUdcMode && (
                  <div>
                    <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-100/80 mb-0.5">
                      {isBn ? 'সহায়তাপ্রাপ্ত নাগরিকের নাম' : 'Assisted Citizen Full Name'}
                    </label>
                    <input
                      type="text"
                      value={c.assistedApplicantName}
                      onChange={(e) => c.setAssistedApplicantName(e.target.value)}
                      maxLength={FIELD_LIMITS.DISPLAY_NAME_MAX}
                      placeholder="Full name of citizen"
                      className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                    />
                  </div>
                )}

                <div className={isCompact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-3 gap-2.5'}>
                  <div>
                    <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-100/80 mb-0.5">
                      {isBn ? 'মামলার ধরন' : 'Category'}
                    </label>
                    <select
                      value={c.category}
                      onChange={(e) => c.setCategory(e.target.value as CaseCategory)}
                      className="w-full px-2 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                    >
                      {CASE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {isBn ? `${CASE_CATEGORY_LABELS_BN[cat]} (${cat})` : cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-100/80 mb-0.5">
                      {isBn ? 'জেলা' : 'District'}
                    </label>
                    <select
                      value={c.district}
                      onChange={(e) => c.setDistrict(e.target.value)}
                      className="w-full px-2 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                    >
                      {BD_DISTRICTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-100/80 mb-0.5">
                      {isBn ? 'অগ্রাধিকার' : 'Priority'}
                    </label>
                    <select
                      value={c.priority}
                      onChange={(e) => c.setPriority(e.target.value as CasePriority)}
                      className="w-full px-2 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                    >
                      <option value="Normal">Normal</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-100/80 mb-0.5">
                    {isBn ? 'অভিযোগের শিরোনাম' : 'Complaint Title'}
                  </label>
                  <input
                    type="text"
                    value={c.title}
                    onChange={(e) => c.setTitle(e.target.value)}
                    maxLength={FIELD_LIMITS.TITLE_MAX}
                    placeholder={
                      isBn
                        ? 'সংক্ষেপে সমস্যার শিরোনাম লিখুন...'
                        : 'Brief complaint title (min 4 chars)...'
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="text-[10px] font-semibold text-[#426357] dark:text-emerald-100/80">
                      {isBn ? 'ঘটনার বিবরণ (বাংলা বা ইংরেজি)' : 'Narrative (Bangla or English)'}
                    </label>
                    <span className="text-[9px] font-mono tabular-nums text-[#547A6C] dark:text-emerald-200/70">
                      {c.narrative.length}/{FIELD_LIMITS.SUMMARY_MAX}
                    </span>
                  </div>
                  <textarea
                    rows={isCompact ? 3 : 4}
                    value={c.narrative}
                    onChange={(e) => c.setNarrative(e.target.value)}
                    maxLength={FIELD_LIMITS.SUMMARY_MAX}
                    placeholder={
                      isBn
                        ? 'আপনার আইনি সমস্যার বিবরণ লিখুন...'
                        : 'Describe your legal dispute, dates, and assistance needed...'
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />
                </div>

                {/* Optional Evidence Attachment */}
                <div className="bg-white/80 dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg p-2 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-[#426357] dark:text-emerald-100/80">
                      {isBn ? 'প্রমাণ নথি (ঐচ্ছিক)' : 'Evidence File (Optional · PDF/Image)'}
                    </span>
                    <label className="px-2 py-1 text-[10px] font-semibold text-[#059669] bg-[#E6F7F0] rounded cursor-pointer">
                      <span>{c.pendingAttachment ? 'Replace' : 'Attach'}</span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          e.target.value = '';
                          void c.handleStageDocumentFile(f);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {c.pendingAttachment && (
                    <div className="flex items-center justify-between text-[10px] text-[#047857] dark:text-[#6EE7B7]">
                      <span className="truncate">{c.pendingAttachment.name}</span>
                      <button
                        type="button"
                        onClick={() => void c.handleStageDocumentFile(null)}
                        className="text-rose-700 underline shrink-0 ml-2 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  {c.pendingAudioAttachment && (
                    <div className="flex items-center justify-between text-[10px] text-[#047857] dark:text-[#6EE7B7]">
                      <span className="truncate">
                        VoiceBridge audio: {c.pendingAudioAttachment.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => c.setPendingAudioAttachment(null)}
                        className="text-rose-700 underline shrink-0 ml-2 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  {c.attachmentError && (
                    <p className="text-[10px] text-[#B91C1C]">{c.attachmentError}</p>
                  )}
                </div>

                <label className="flex items-start gap-2 text-[10px] text-[#2B4E42] dark:text-emerald-100/85 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={c.consentConfirmed}
                    onChange={(e) => c.setConsentConfirmed(e.target.checked)}
                    className="mt-0.5 accent-[#059669]"
                  />
                  <span>{t.consentText}</span>
                </label>

                {c.submitError && (
                  <p className="text-[10px] text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-2">
                    {c.submitError}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={c.submitting || c.isStaffBlocked}
                    className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {c.submitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {!c.isAuthenticated
                        ? isBn
                          ? 'খসড়া সংরক্ষণ ও সাইন ইন'
                          : 'Sign In & Continue Submission'
                        : t.submitApplication}
                    </span>
                  </button>
                  {c.isStaffBlocked && (
                    <button
                      type="button"
                      onClick={() => {
                        c.syncDraftToParent({ channel: 'Web' });
                      }}
                      className="px-3 py-2 text-[10px] font-semibold bg-amber-100 text-amber-950 rounded-lg cursor-pointer"
                    >
                      Save Draft in Session
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        )}

        {/* FEATURE 2: TRACK MY CASE */}
        {c.screen === 'track' && (
          <div className="space-y-3">
            {!c.isAuthenticated ? (
              <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-4 space-y-2.5 text-center">
                <Lock className="w-6 h-6 text-[#059669] mx-auto" />
                <p className="font-bold text-xs text-[#0A2E23] dark:text-white">
                  {isBn ? 'মামলার তথ্য সুরক্ষিত' : 'Authorized Case Tracking'}
                </p>
                <p className="text-[11px] text-[#426357] dark:text-emerald-200/80">
                  {isBn
                    ? 'অন্য নাগরিকের গোপনীয়তা রক্ষায় Firestore নিয়ম অনুযায়ী মামলার অবস্থা দেখতে সাইন ইন করুন।'
                    : 'To protect citizen privacy under Firestore security rules, sign in to look up your own Unified Case ID and live timeline.'}
                </p>
                <button
                  type="button"
                  onClick={c.onSignIn}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                >
                  <span>{t.signIn}</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={c.lookupInput}
                    onChange={(e) => c.setLookupInput(e.target.value)}
                    placeholder="JC-2026-000001"
                    aria-label={isBn ? 'মামলার কোড (Case ID)' : 'Unified Case ID to track'}
                    className="flex-1 px-2.5 py-2 text-xs font-mono bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => void c.handleTrackCase()}
                    disabled={c.lookupLoading || !c.lookupInput.trim()}
                    className="px-3 py-2 text-xs font-semibold bg-[#059669] hover:bg-[#047857] text-white rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {c.lookupLoading ? '...' : isBn ? 'খুঁজুন' : 'Track'}
                  </button>
                </div>

                {c.cases.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold text-[#426357] dark:text-emerald-200/75">
                      {isBn ? 'আপনার সাম্প্রতিক মামলা:' : 'Your Authorized Cases:'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {c.cases.slice(0, 3).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void c.handleTrackCase(item.caseCode)}
                          className="px-2 py-1 text-[10px] font-mono tabular-nums bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] hover:border-[#059669] rounded cursor-pointer"
                        >
                          {item.caseCode}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {c.lookupError && (
                  <p className="text-[11px] text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-2">
                    {c.lookupError}
                  </p>
                )}

                {c.trackedCase ? (
                  <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 border-b border-[#CBECE0] dark:border-[#1D5242] pb-2">
                      <span className="font-mono font-bold tabular-nums text-[#047857] dark:text-[#6EE7B7]">
                        {c.trackedCase.caseCode}
                      </span>
                      <span className="text-[10px] font-semibold text-[#0A2E23] dark:text-white">
                        {c.trackedCase.status} · {c.trackedCase.priority}
                      </span>
                    </div>
                    <p className="font-semibold text-xs text-[#0A2E23] dark:text-white">
                      {c.trackedCase.title}
                    </p>
                    <p className="text-[10px] text-[#426357] dark:text-emerald-200/80">
                      {c.trackedCase.category} · {c.trackedCase.district} · {c.trackedCase.channel}
                    </p>
                    {c.trackedCase.humanDecision && (
                      <p className="text-[10px] text-[#047857] dark:text-[#6EE7B7]">
                        Human DLAO Decision: {c.trackedCase.humanDecision}
                      </p>
                    )}
                    {c.trackedCase.assignedLawyerName && (
                      <p className="text-[10px] text-[#426357] dark:text-emerald-100">
                        Panel Counsel: {c.trackedCase.assignedLawyerName}
                      </p>
                    )}
                    {c.trackedCase.nextHearingDate && (
                      <p className="text-[10px] font-mono text-[#B45309] dark:text-amber-300">
                        Next Hearing: {c.trackedCase.nextHearingDate}
                      </p>
                    )}

                    <div className="pt-2 border-t border-[#CBECE0] dark:border-[#1D5242] space-y-1.5">
                      <p className="text-[10px] font-bold text-[#0A2E23] dark:text-white">
                        {isBn ? 'মামলার টাইমলাইন' : 'Authorized Timeline Events'} ({c.trackedTimeline.length})
                      </p>
                      {c.trackedTimeline.length === 0 ? (
                        <p className="text-[10px] text-[#547A6C] dark:text-emerald-200/70">
                          No timeline entries loaded yet.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {c.trackedTimeline.slice(-4).map((ev) => (
                            <li
                              key={ev.id}
                              className="text-[10px] bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded p-1.5"
                            >
                              <span className="font-semibold text-[#047857] dark:text-[#6EE7B7]">
                                {ev.eventType}
                              </span>{' '}
                              · <span className="text-[#426357] dark:text-emerald-200/70">{ev.actorName}</span>
                              <p className="text-[#0A2E23] dark:text-emerald-50 mt-0.5">{ev.note}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ) : c.lookupAttempted && !c.lookupLoading && !c.lookupError ? (
                  <p className="text-[11px] text-[#426357] dark:text-emerald-200/80 bg-white dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg p-3">
                    No authorized case matched{' '}
                    <span className="font-mono font-semibold">{c.lookupInput.toUpperCase()}</span>.
                  </p>
                ) : null}
              </>
            )}
          </div>
        )}

        {/* FEATURE 3: 16699 HELPLINE SIMULATOR */}
        {c.screen === 'helpline' && (
          helplineController ? (
            <Helpline16699Simulator
              variant="compact"
              controller={helplineController}
              onRequestExpand={onOpenHelplineSimulator || onRequestExpand}
              onReturnToPhoneMenu={() => c.setScreen('home')}
              onSwitchToApplyForm={() => c.setScreen('apply')}
            />
          ) : (
            <div className="space-y-2.5">
              <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-2 text-[#047857] dark:text-[#6EE7B7]">
                  <Headphones className="w-4 h-4 shrink-0" />
                  <p className="font-bold text-xs">
                    {isBn
                      ? 'জাতীয় লিগাল এইড হেল্পলাইন ১৬৬৯৯ ও *১৬৬৯৯#'
                      : 'National Legal Aid Helpline 16699 & *16699#'}
                  </p>
                </div>
                <p className="text-[10px] text-[#426357] dark:text-emerald-200/80 leading-relaxed">
                  {isBn
                    ? '২৪/৭ টোল-ফ্রি হেল্পলাইন ও ইউএসএসডি সেবা। নিচের ধাপে তাৎক্ষণিক এআই প্রাথমিক পরামর্শ নিন অথবা আবেদন ফরমে যান।'
                    : 'Web-based 16699 legal aid helpline & offline USSD intake guidance.'}
                </p>

                <div className="grid grid-cols-2 gap-1.5">
                  {(['Helpline-16699', 'USSD-*16699#'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => c.setHelplineChannel(ch)}
                      className={`py-1.5 px-2 text-[10px] font-mono font-semibold rounded-lg border cursor-pointer ${
                        c.helplineChannel === ch
                          ? 'bg-[#059669] text-white border-[#059669]'
                          : 'bg-[#F3FBF7] dark:bg-[#0B261E] text-[#0A2E23] dark:text-emerald-100 border-[#CBECE0] dark:border-[#1D5242]'
                      }`}
                    >
                      {ch}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={c.district}
                    onChange={(e) => c.setDistrict(e.target.value)}
                    aria-label={isBn ? 'জেলা নির্বাচন করুন' : 'Select District'}
                    className="w-full px-2 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                  >
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={c.category}
                    onChange={(e) => c.setCategory(e.target.value as CaseCategory)}
                    aria-label={isBn ? 'আইনি বিষয় নির্বাচন করুন' : 'Select Issue Category'}
                    className="w-full px-2 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                  >
                    {CASE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {isBn ? CASE_CATEGORY_LABELS_BN[cat] : cat}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  rows={3}
                  value={c.aiQueryNarrative}
                  onChange={(e) => c.setAiQueryNarrative(e.target.value)}
                  maxLength={FIELD_LIMITS.SUMMARY_MAX}
                  aria-label={isBn ? '১৬৬৯৯ হেল্পলাইনের জন্য সমস্যার বিবরণ' : 'Describe your issue for 16699 guidance'}
                  placeholder={
                    isBn
                      ? '১৬৬৯৯ হেল্পলাইনে বলার মতো আপনার সমস্যাটি সংক্ষেপে লিখুন...'
                      : 'Briefly describe your problem as you would explain on 16699...'
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                />

                {c.aiError && (
                  <p className="text-[10px] text-[#B91C1C] bg-red-50 border border-red-200 rounded p-2">
                    {c.aiError}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await c.handleRunPublicAiHelp(c.helplineChannel);
                      c.setScreen('ai_help');
                    }}
                    disabled={c.aiLoading}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {c.aiLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>{isBn ? '১৬৬৯৯ এআই পরামর্শ নিন' : 'Get 16699 AI Guidance'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => c.handleApplyGuidanceToApplication('Web')}
                    className="px-3 py-2 text-xs font-semibold text-[#0A2E23] dark:text-emerald-100 bg-[#E6F7F0] dark:bg-[#0B261E] rounded-lg cursor-pointer"
                  >
                    {isBn ? 'আবেদন ফর্মে যান' : 'Proceed to Apply'}
                  </button>
                </div>
              </div>
            </div>
          )
        )}

        {/* FEATURE 4: VOICEBRIDGE */}
        {c.screen === 'voicebridge' && (
          <div className="space-y-2.5">
            {!c.isAuthenticated ? (
              <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-[#047857] dark:text-[#6EE7B7]">
                  <Mic className="w-4 h-4 shrink-0" />
                  <p className="font-bold text-xs">
                    {isBn ? 'ভয়েসব্রিজ অডিও ইনটেক (সাইন ইন প্রয়োজন)' : 'VoiceBridge Audio Intake'}
                  </p>
                </div>
                <p className="text-[11px] text-[#426357] dark:text-emerald-200/80 leading-relaxed">
                  {isBn
                    ? 'প্রমিত বাংলা, চাঁটগাঁইয়া, সিলেটি, চাকমা, মারমা ও ইংরেজি অডিও ট্রান্সক্রিপশনের জন্য অনুগ্রহ করে সাইন ইন করুন।'
                    : 'Supports Standard Bangla, Chittagonian, Sylheti, Chakma, Marma & English (max 4.2 MB audio for AI transcription / 15 MB Storage). Sign in to use the authenticated VoiceBridge audio pipeline.'}
                </p>
                <button
                  type="button"
                  onClick={c.onSignIn}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                >
                  <span>{t.signIn}</span>
                </button>
              </div>
            ) : (
              <VoiceBridgePanel
                lang={c.lang}
                onApplyVoiceTranscript={c.handleApplyVoiceBridge}
              />
            )}
          </div>
        )}

        {/* FEATURE 5: AI LEGAL HELP */}
        {c.screen === 'ai_help' && (
          <div className="space-y-2.5">
            <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 rounded-lg p-2 text-[10px] text-amber-950 dark:text-amber-200 flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {isBn
                  ? 'এআই পরামর্শ চূড়ান্ত আইনি সিদ্ধান্ত নয় — অনুমোদিত DLAO কর্মকর্তা চূড়ান্ত যোগ্যতা যাচাই করেন।'
                  : 'Advisory AI Guidance Only (Not a Final Legal Decision). An authorized DLAO officer makes all final legal aid determinations.'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={c.aiLang}
                onChange={(e) => c.setAiLang(e.target.value as Lang)}
                aria-label={isBn ? 'এআই পরামর্শের ভাষা' : 'AI guidance language'}
                className="px-2 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা (Bangla)</option>
              </select>
              <select
                value={c.district}
                onChange={(e) => c.setDistrict(e.target.value)}
                aria-label={isBn ? 'জেলা নির্বাচন করুন' : 'Select District'}
                className="px-2 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
              >
                {BD_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              rows={isCompact ? 3 : 4}
              value={c.aiQueryNarrative}
              onChange={(e) => c.setAiQueryNarrative(e.target.value)}
              maxLength={FIELD_LIMITS.SUMMARY_MAX}
              aria-label={isBn ? 'আইনি সমস্যার বিবরণ লিখুন' : 'Describe your legal question or dispute'}
              placeholder={
                c.aiLang === 'bn'
                  ? 'আপনার আইনি সমস্যা বিস্তারিত লিখুন (কমপক্ষে ১০ অক্ষর)...'
                  : 'Describe your legal question or dispute (min 10 chars)...'
              }
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
            />

            {c.aiError && (
              <p className="text-[10px] text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-2">
                {c.aiError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void c.handleRunPublicAiHelp('Helpline-16699')}
              disabled={c.aiLoading}
              className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {c.aiLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {c.aiLoading
                  ? isBn
                    ? 'বিশ্লেষণ চলছে...'
                    : 'Analyzing...'
                  : isBn
                    ? 'এআই প্রাথমিক পরামর্শ পান'
                    : 'Get AI Legal Help'}
              </span>
            </button>

            {c.helplineGuidance && (
              <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                  <span>{c.helplineGuidance.category}</span>
                  <span>Priority: {c.helplineGuidance.priority}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#0A2E23] dark:text-emerald-50">
                  {c.helplineGuidance.guidanceSummary}
                </p>

                {c.helplineGuidance.immediateNextSteps.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                      Recommended Next Steps:
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 text-[10px] text-[#2B4E42] dark:text-emerald-100/90">
                      {c.helplineGuidance.immediateNextSteps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {c.helplineGuidance.recommendedDocuments.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                      Recommended / Missing Documents:
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 text-[10px] text-[#2B4E42] dark:text-emerald-100/90">
                      {c.helplineGuidance.recommendedDocuments.map((docName, idx) => (
                        <li key={idx}>{docName}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {c.helplineGuidance.grounded && c.helplineGuidance.citations.length > 0 ? (
                  <div className="space-y-1 pt-1 border-t border-[#CBECE0] dark:border-[#1D5242]">
                    <p className="text-[10px] font-bold text-[#047857] dark:text-[#6EE7B7] flex items-center gap-1">
                      <BookOpenCheck className="w-3 h-3" />
                      Verified Legal References:
                    </p>
                    {c.helplineGuidance.citations.map((cite) => (
                      <p key={cite.id} className="text-[10px] text-[#426357] dark:text-emerald-200/80">
                        {cite.actTitle} ({cite.section})
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] text-[#547A6C] dark:text-emerald-200/75 italic">
                    {c.helplineGuidance.uncertaintyNote}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => c.handleApplyGuidanceToApplication('Web')}
                  className="w-full py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                >
                  {isBn ? 'এই তথ্যসহ আবেদন জমা দিন' : 'Proceed to Submit Case with Draft'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* FEATURE 6: MY DOCUMENTS */}
        {c.screen === 'documents' && (
          <div className="space-y-3">
            {/* Staged New Application Attachment */}
            <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2">
              <p className="font-bold text-xs text-[#0A2E23] dark:text-white flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#059669]" />
                <span>{isBn ? 'নতুন আবেদনের জন্য নথি প্রস্তুত করুন' : 'Stage Document for New Application'}</span>
              </p>
              <p className="text-[10px] text-[#426357] dark:text-emerald-200/80">
                Allowed: PDF, JPG, PNG, WebP (max 15 MB). Files upload only to Firebase Storage on authorized case creation.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-1.5 text-[11px] font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer">
                  <span>{c.pendingAttachment ? 'Change File' : 'Select Evidence File'}</span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.target.value = '';
                      void c.handleStageDocumentFile(f);
                    }}
                    className="hidden"
                  />
                </label>
                {c.pendingAttachment && (
                  <button
                    type="button"
                    onClick={() => c.setScreen('apply')}
                    className="px-3 py-1.5 text-[11px] font-semibold text-[#047857] bg-[#E6F7F0] rounded-lg cursor-pointer"
                  >
                    Attach to Application →
                  </button>
                )}
              </div>
              {c.pendingAttachment && (
                <p className="text-[10px] text-[#047857] dark:text-[#6EE7B7]">
                  Staged: {c.pendingAttachment.name} ({Math.max(1, Math.round(c.pendingAttachment.size / 1024))} KB)
                </p>
              )}
              {c.attachmentError && (
                <p className="text-[10px] text-[#B91C1C] bg-red-50 border border-red-200 rounded p-2">
                  {c.attachmentError}
                </p>
              )}
            </div>

            {/* Existing Authorized Case Documents */}
            <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2.5">
              <p className="font-bold text-xs text-[#0A2E23] dark:text-white">
                {isBn ? 'অনুমোদিত মামলার সংরক্ষিত নথি' : 'Existing Case Evidence (Firebase Storage)'}
              </p>

              {!c.isAuthenticated ? (
                <div className="space-y-2">
                  <p className="text-[10px] text-[#426357] dark:text-emerald-200/80">
                    Sign in to view or upload documents to an authorized live case.
                  </p>
                  <button
                    type="button"
                    onClick={c.onSignIn}
                    className="px-3 py-1.5 text-[11px] font-semibold text-white bg-[#059669] rounded-lg cursor-pointer"
                  >
                    {t.signIn}
                  </button>
                </div>
              ) : authorizedTrackAndDocCases.length === 0 ? (
                <p className="text-[10px] text-[#547A6C] dark:text-emerald-200/75">
                  No authorized cases found yet. Submit or look up a Unified Case ID first.
                </p>
              ) : (
                <>
                  <select
                    value={c.selectedDocCaseId}
                    onChange={(e) => c.setSelectedDocCaseId(e.target.value)}
                    aria-label={isBn ? 'অনুমোদিত মামলা নির্বাচন করুন' : 'Select authorized case'}
                    className="w-full px-2 py-1.5 text-xs font-mono bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#B5E2D1] dark:border-[#1D5242] rounded-lg dark:text-white"
                  >
                    {authorizedTrackAndDocCases.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.caseCode} · {item.title.slice(0, 32)}
                      </option>
                    ))}
                  </select>

                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer">
                    {c.uploadingCaseDoc ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileUp className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {c.uploadingCaseDoc ? 'Uploading...' : 'Upload to Selected Case'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      disabled={c.uploadingCaseDoc}
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = '';
                        void c.handleUploadDocToSelectedCase(f);
                      }}
                      className="hidden"
                    />
                  </label>

                  {c.docUploadError && (
                    <p className="text-[10px] text-[#B91C1C] bg-red-50 border border-red-200 rounded p-2">
                      {c.docUploadError}
                    </p>
                  )}
                  {c.docUploadNotice && (
                    <p className="text-[10px] text-[#047857] bg-emerald-50 border border-emerald-200 rounded p-2">
                      {c.docUploadNotice}
                    </p>
                  )}

                  {c.caseDocs.length === 0 ? (
                    <p className="text-[10px] text-[#547A6C] dark:text-emerald-200/75">
                      No uploaded files on this case yet.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {c.caseDocs.map((docRec) => (
                        <li
                          key={docRec.id}
                          className="flex items-center justify-between gap-2 bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[11px] truncate text-[#0A2E23] dark:text-white">
                              {docRec.documentTitle || docRec.fileName}
                            </p>
                            <p className="text-[9px] font-mono text-[#547A6C] dark:text-emerald-200/75">
                              {Math.max(1, Math.round((docRec.sizeBytes || 0) / 1024))} KB
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void c.handleOpenAuthorizedDoc(docRec)}
                            disabled={c.openingDocId === docRec.id}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold text-[#047857] bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded cursor-pointer shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>{c.openingDocId === docRec.id ? '...' : 'Open'}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Bar */}
      <div
        className={
          isCompact
            ? 'border-t border-[#0A2E23]/15 bg-[#D4F1E3] px-2.5 py-1 flex items-center justify-between text-[9px] font-mono font-bold text-[#0A2E23] shrink-0'
            : 'border-t border-[#CBECE0] dark:border-[#164638] bg-white dark:bg-[#081F18] px-4 sm:px-5 py-2.5 flex items-center justify-between text-[11px] text-[#426357] dark:text-emerald-200/80 shrink-0'
        }
      >
        <button
          type="button"
          onClick={() => c.setScreen('home')}
          className="hover:underline cursor-pointer"
        >
          {isCompact ? 'Home' : 'Return to Menu'}
        </button>
        <span className="truncate">{roleStatusText}</span>
      </div>

      <DocumentPreviewModal
        preview={c.docPreview}
        onClose={() => c.setDocPreview(null)}
      />
    </div>
  );
};
