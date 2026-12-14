import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  FileText,
  Headphones,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  Phone,
  PhoneCall,
  PhoneOff,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { requestPublicHelplineAssist } from '../lib/aiClient';
import {
  lookupCaseByCode,
  submitLegalCase,
  subscribeCaseTimeline,
  uploadCaseDocument,
} from '../lib/caseService';
import {
  CASE_CATEGORY_LABELS_BN,
  submitMobileApplicationWorkflow,
} from '../lib/draftContinuity';
import {
  applyIvrKeypadOrKeyboardKey,
  buildHelplineHandoffDraft,
  createInitialIvrContext,
  getIvrPromptCaption,
  HELPLINE_IVR_MENU_OPTIONS,
  isSpeechSynthesisSupported,
  isUrgentSafetyTopicOrText,
  pauseIvrSpeechSafely,
  resumeIvrSpeechSafely,
  selectServiceMenuOption,
  speakIvrPromptSafely,
  stepBackIvrContext,
  stopIvrSpeechSafely,
  type HelplineIvrState,
  type IvrSimulationContext,
} from '../lib/helplineIvr';
import { COPY, type Lang } from '../lib/i18n';
import { canSubmitCitizenDraft } from '../lib/permissions';
import { validateFileForCaseStorage } from '../lib/storageValidation';
import {
  BD_DISTRICTS,
  CASE_CATEGORIES,
  FIELD_LIMITS,
  type ApplicationDraft,
  type CaseCategory,
  type CasePriority,
  type CaseTimelineEvent,
  type LegalCase,
  type PublicHelplineAssistResult,
  type UserProfile,
  type UserRole,
} from '../types/legalbd';
import { VoiceBridgePanel, type VoiceBridgeApplyPayload } from './VoiceBridgePanel';

export interface UseHelplineSimulatorProps {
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

export function useHelplineSimulatorState({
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
}: UseHelplineSimulatorProps) {
  const effectiveRole = userRole ?? profile?.role;
  const isUdcMode = effectiveRole === 'udc';
  const isStaffBlocked = Boolean(isAuthenticated && !canSubmitCitizenDraft(effectiveRole));

  const [ctx, setCtx] = useState<IvrSimulationContext>(() => ({
    ...createInitialIvrContext(lang),
    district: initialDraft?.district || profile?.district || 'Dhaka',
  }));
  const [title, setTitle] = useState<string>(initialDraft?.title || '');
  const [narrative, setNarrative] = useState<string>(initialDraft?.narrative || '');
  const [assistedApplicantName, setAssistedApplicantName] = useState<string>('');
  const [consentConfirmed, setConsentConfirmed] = useState<boolean>(false);
  const [guidance, setGuidance] = useState<PublicHelplineAssistResult | null>(
    initialDraft?.helplineGuidance ?? null
  );

  const [aiError, setAiError] = useState<string>('');
  const [pendingAttachment, setPendingAttachment] = useState<File | null>(null);
  const [pendingAudioAttachment, setPendingAudioAttachment] = useState<File | null>(null);
  const [attachmentError, setAttachmentError] = useState<string>('');
  const [voiceMeta, setVoiceMeta] = useState<{
    detectedLanguage: string;
    confidence: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [submittedCase, setSubmittedCase] = useState<{
    id: string;
    caseCode: string;
    attachmentNote?: string;
  } | null>(null);

  // Track Existing Case (Menu Option 5)
  const [trackCodeInput, setTrackCodeInput] = useState<string>('');
  const [trackedCase, setTrackedCase] = useState<LegalCase | null>(null);
  const [trackLoading, setTrackLoading] = useState<boolean>(false);
  const [trackAttempted, setTrackAttempted] = useState<boolean>(false);
  const [trackError, setTrackError] = useState<string>('');
  const [trackedTimeline, setTrackedTimeline] = useState<CaseTimelineEvent[]>([]);

  // Optional Browser SpeechSynthesis Voice Prompts
  const speechSupported = useMemo(() => isSpeechSynthesisSupported(), []);
  const [voiceMuted, setVoiceMuted] = useState<boolean>(false);
  const [lastFlashKey, setLastFlashKey] = useState<string | null>(null);
  const [repeatNonce, setRepeatNonce] = useState<number>(0);

  const dialTimerRef = useRef<number | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const prevInitialDraftRef = useRef<ApplicationDraft | null>(initialDraft);

  const clearTimers = useCallback(() => {
    if (dialTimerRef.current !== null) {
      window.clearTimeout(dialTimerRef.current);
      dialTimerRef.current = null;
    }
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
      stopIvrSpeechSafely();
    };
  }, [clearTimers]);

  // Sync language when app header language changes while still Idle
  useEffect(() => {
    setCtx((prev) => (prev.state === 'Idle' ? { ...prev, language: lang } : prev));
  }, [lang]);

  // Sync external initialDraft restore & external clear (non-null -> null) into simulator
  useEffect(() => {
    const prevDraft = prevInitialDraftRef.current;
    prevInitialDraftRef.current = initialDraft;
    if (!initialDraft) {
      if (prevDraft && !submittedCase) {
        setTitle('');
        setNarrative('');
        setGuidance(null);
        setAssistedApplicantName('');
        setConsentConfirmed(false);
        setPendingAttachment(null);
        setPendingAudioAttachment(null);
        setVoiceMeta(null);
        setSubmitError('');
      }
      return;
    }
    if (initialDraft.district) {
      setCtx((prev) => ({ ...prev, district: initialDraft.district || prev.district }));
    }
    if (initialDraft.title) setTitle((prev) => prev || initialDraft.title || '');
    if (initialDraft.narrative) setNarrative((prev) => prev || initialDraft.narrative || '');
    if (initialDraft.helplineGuidance) {
      setGuidance((prev) => prev || initialDraft.helplineGuidance || null);
    }
  }, [initialDraft, submittedCase]);

  // Dialing -> Connected -> LanguageSelection timer sequence
  useEffect(() => {
    clearTimers();
    if (ctx.state === 'Dialing') {
      dialTimerRef.current = window.setTimeout(() => {
        setCtx((prev) =>
          prev.state === 'Dialing' ? { ...prev, state: 'Connected' } : prev
        );
      }, 750);
    } else if (ctx.state === 'Connected') {
      connectTimerRef.current = window.setTimeout(() => {
        setCtx((prev) =>
          prev.state === 'Connected' ? { ...prev, state: 'LanguageSelection' } : prev
        );
      }, 950);
    }
    return () => clearTimers();
  }, [ctx.state, clearTimers]);

  // Subscribe to authorized timeline events for tracked case
  useEffect(() => {
    if (!isAuthenticated || !trackedCase?.id) {
      setTrackedTimeline([]);
      return;
    }
    const unsub = subscribeCaseTimeline(trackedCase.id, setTrackedTimeline);
    return () => unsub();
  }, [isAuthenticated, trackedCase?.id]);

  const promptInfo = useMemo(
    () => getIvrPromptCaption(ctx.state, ctx.language),
    [ctx.state, ctx.language]
  );

  // Speak prompt automatically on state or language change when unmuted
  useEffect(() => {
    if (!speechSupported || voiceMuted) {
      stopIvrSpeechSafely();
      return;
    }
    if (promptInfo.speechText) {
      speakIvrPromptSafely(promptInfo.speechText, ctx.language, { muted: voiceMuted });
    }
  }, [ctx.state, ctx.language, voiceMuted, repeatNonce, speechSupported, promptInfo.speechText]);

  const startCall = useCallback(() => {
    setAiError('');
    setSubmitError('');
    setCtx((prev) => ({
      ...prev,
      dialDigits: prev.dialDigits.trim() || '16699',
      state: 'Dialing',
      serviceSubMode: 'menu',
    }));
  }, []);

  const endCall = useCallback(() => {
    clearTimers();
    stopIvrSpeechSafely();
    setAiError('');
    setSubmitError('');
    setCtx((prev) => ({
      ...createInitialIvrContext(prev.language),
      district: prev.district,
    }));
  }, [clearTimers]);

  const goBack = useCallback(() => {
    setAiError('');
    setSubmitError('');
    setCtx((prev) => stepBackIvrContext(prev));
  }, []);

  const repeatCurrentPrompt = useCallback(() => {
    setRepeatNonce((n) => n + 1);
  }, []);

  const pauseSpeech = useCallback(() => {
    pauseIvrSpeechSafely();
  }, []);

  const resumeSpeech = useCallback(() => {
    resumeIvrSpeechSafely();
  }, []);

  const toggleMute = useCallback(() => {
    setVoiceMuted((prev) => {
      const next = !prev;
      if (next) stopIvrSpeechSafely();
      return next;
    });
  }, []);

  const selectLanguage = useCallback((nextLang: Lang) => {
    setCtx((prev) => ({
      ...prev,
      language: nextLang,
      state: 'ServiceMenu',
      serviceSubMode: 'menu',
    }));
  }, []);

  const selectMenuKey = useCallback((key: '1' | '2' | '3' | '4' | '5' | '0') => {
    setAiError('');
    setTrackError('');
    setCtx((prev) => selectServiceMenuOption(prev, key) || prev);
  }, []);

  const handleKeyInput = useCallback((rawKey: string) => {
    setLastFlashKey(rawKey);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      setLastFlashKey(null);
    }, 160);
    setAiError('');
    setCtx((prev) => {
      const res = applyIvrKeypadOrKeyboardKey(prev, rawKey);
      if (res.endCall) {
        stopIvrSpeechSafely();
      }
      if (res.repeatPrompt) {
        setRepeatNonce((n) => n + 1);
      }
      return res.next;
    });
  }, []);

  const handleApplyVoiceBridge = useCallback(
    (payload: VoiceBridgeApplyPayload) => {
      setNarrative(payload.editableText.slice(0, FIELD_LIMITS.SUMMARY_MAX));
      setVoiceMeta({
        detectedLanguage: payload.detectedLanguage,
        confidence: payload.confidence,
      });
      if (payload.attachAudio && payload.audioFile) {
        setPendingAudioAttachment(payload.audioFile);
      } else {
        setPendingAudioAttachment(null);
      }
    },
    []
  );

  const handleStageEvidenceFile = useCallback(async (file: File | null) => {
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
    const normalized =
      file.type === validation.mimeType
        ? file
        : new File([file], file.name, { type: validation.mimeType });
    setPendingAttachment(normalized);
  }, []);

  const handleRequestAiGuidance = useCallback(async () => {
    const cleanNarrative = narrative.trim();
    setAiError('');
    if (cleanNarrative.length < FIELD_LIMITS.SUMMARY_MIN) {
      setAiError(
        ctx.language === 'bn'
          ? `অনুগ্রহ করে কমপক্ষে ${FIELD_LIMITS.SUMMARY_MIN} অক্ষরের সমস্যার বিবরণ লিখুন।`
          : `Please describe your legal issue in at least ${FIELD_LIMITS.SUMMARY_MIN} characters.`
      );
      return;
    }

    setCtx((prev) => ({ ...prev, state: 'AiProcessing' }));
    try {
      const res = await requestPublicHelplineAssist({
        narrative: cleanNarrative.slice(0, 2500),
        title: title.trim() || undefined,
        district: ctx.district,
        category: ctx.category,
        channel: 'Helpline-16699',
        language: ctx.language,
        ivrTopic: ctx.ivrTopic,
      });
      setGuidance(res);
      if (!title.trim() && res.suggestedTitle) {
        setTitle(res.suggestedTitle.slice(0, FIELD_LIMITS.TITLE_MAX));
      }
      setCtx((prev) => ({
        ...prev,
        category: res.category || prev.category,
        state: 'GuidanceResult',
      }));
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Unable to reach 16699 AI guidance service right now.'
      );
      setCtx((prev) => ({ ...prev, state: 'IssueIntake' }));
    }
  }, [narrative, title, ctx.district, ctx.category, ctx.language, ctx.ivrTopic]);

  const buildCurrentDraft = useCallback((): ApplicationDraft | null => {
    return buildHelplineHandoffDraft({
      district: ctx.district,
      category: guidance?.category || ctx.category,
      title: title.trim() || guidance?.suggestedTitle,
      narrative,
      guidance,
    });
  }, [ctx.district, ctx.category, title, narrative, guidance]);

  const handleContinueToApplication = useCallback(() => {
    const draft = buildCurrentDraft();
    if (draft) {
      onPreserveDraft?.(draft);
    }
    setSubmitError('');
    setSubmittedCase(null);
    setCtx((prev) => ({ ...prev, state: 'ApplicationHandoff' }));
  }, [buildCurrentDraft, onPreserveDraft]);

  const handleOpenCitizenPortalWithDraft = useCallback(() => {
    const draft = buildCurrentDraft() || {
      channel: 'Helpline-16699',
      district: ctx.district,
      category: ctx.category,
    };
    onPreserveDraft?.(draft);
    onLaunchApplication(draft);
  }, [buildCurrentDraft, ctx.district, ctx.category, onPreserveDraft, onLaunchApplication]);

  const handleSubmitHelplineApplication = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitError('');
      setSubmittedCase(null);
      setSubmitting(true);

      try {
        const effectiveTitle =
          title.trim() ||
          guidance?.suggestedTitle ||
          `Helpline 16699 Legal Aid Request (${ctx.category})`;
        const effectivePriority: CasePriority =
          guidance?.priority || (ctx.category === 'Domestic Violence' ? 'Urgent' : 'Normal');

        const outcome = await submitMobileApplicationWorkflow(
          {
            input: {
              channel: 'Helpline-16699',
              district: ctx.district,
              category: guidance?.category || ctx.category,
              priority: effectivePriority,
              title: effectiveTitle,
              narrative,
              consentConfirmed,
              assistedApplicantName,
              aiAnalysis: guidance?.aiAnalysis ?? null,
              helplineGuidance: guidance,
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

        const notes: string[] = [];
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
            notes.push('Evidence document uploaded');
          } catch (err) {
            notes.push(
              `Evidence upload warning: ${err instanceof Error ? err.message : 'Storage error'}`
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
              documentTitle: `Helpline 16699 Voice (${voiceMeta?.detectedLanguage || 'VoiceBridge'})`,
              actorUid: user.uid,
              actorName: profile.displayName,
              actorRole: profile.role,
            });
            notes.push('VoiceBridge recording uploaded');
          } catch (err) {
            notes.push(
              `Voice upload warning: ${err instanceof Error ? err.message : 'Storage error'}`
            );
          }
        }

        setSubmittedCase({
          id: outcome.id,
          caseCode: outcome.caseCode,
          attachmentNote: notes.join(' · ') || undefined,
        });
        setTrackCodeInput(outcome.caseCode);
        setCtx((prev) => ({ ...prev, state: 'Completed' }));
      } finally {
        setSubmitting(false);
      }
    },
    [
      title,
      guidance,
      ctx.category,
      ctx.district,
      narrative,
      consentConfirmed,
      assistedApplicantName,
      isAuthenticated,
      user,
      profile,
      effectiveRole,
      onPreserveDraft,
      onLaunchApplication,
      onApplicationSubmitted,
      pendingAttachment,
      pendingAudioAttachment,
      voiceMeta,
    ]
  );

  const handleTrackCaseLookup = useCallback(
    async (explicitCode?: string) => {
      const clean = (explicitCode ?? trackCodeInput).trim().toUpperCase();
      if (!clean) return;
      setTrackCodeInput(clean);
      setTrackAttempted(true);
      setTrackError('');
      setTrackedCase(null);

      if (!isAuthenticated) {
        setTrackError(
          ctx.language === 'bn'
            ? 'মামলার তথ্য দেখতে অনুগ্রহ করে সাইন ইন করুন।'
            : 'Please sign in to query authorized Firestore case records.'
        );
        return;
      }

      const localMatch = cases.find((c) => c.caseCode.trim().toUpperCase() === clean);
      if (localMatch) {
        setTrackedCase(localMatch);
        return;
      }

      setTrackLoading(true);
      try {
        const found = await lookupCaseByCode(clean, {
          hasDistrictAccess,
          isAdmin: isAdminUser,
          userDistrict: profile?.district || 'Dhaka',
        });
        setTrackedCase(found);
      } catch (err) {
        setTrackError(err instanceof Error ? err.message : 'Unable to look up Case ID.');
      } finally {
        setTrackLoading(false);
      }
    },
    [trackCodeInput, isAuthenticated, ctx.language, cases, hasDistrictAccess, isAdminUser, profile?.district]
  );

  const handleSignInPreservingState = useCallback(() => {
    const draft = buildCurrentDraft();
    if (draft) {
      onPreserveDraft?.(draft);
    }
    onSignIn();
  }, [buildCurrentDraft, onPreserveDraft, onSignIn]);

  const urgentWarningVisible = useMemo(
    () =>
      isUrgentSafetyTopicOrText({
        category: guidance?.category || ctx.category,
        ivrTopic: ctx.ivrTopic,
        narrative,
        priority: guidance?.priority,
        riskLevel: guidance?.aiAnalysis?.riskLevel,
      }),
    [guidance, ctx.category, ctx.ivrTopic, narrative]
  );

  return {
    state: ctx.state,
    ctx,
    setCtx,
    promptInfo,
    title,
    setTitle,
    narrative,
    setNarrative,
    assistedApplicantName,
    setAssistedApplicantName,
    consentConfirmed,
    setConsentConfirmed,
    guidance,
    aiError,
    pendingAttachment,
    attachmentError,
    voiceMeta,
    submitting,
    submitError,
    submittedCase,
    trackCodeInput,
    setTrackCodeInput,
    trackedCase,
    trackLoading,
    trackAttempted,
    trackError,
    trackedTimeline,
    speechSupported,
    voiceMuted,
    lastFlashKey,
    isAuthenticated,
    isUdcMode,
    isStaffBlocked,
    cases,
    urgentWarningVisible,
    startCall,
    endCall,
    goBack,
    repeatCurrentPrompt,
    pauseSpeech,
    resumeSpeech,
    toggleMute,
    selectLanguage,
    selectMenuKey,
    handleKeyInput,
    handleApplyVoiceBridge,
    handleStageEvidenceFile,
    handleRequestAiGuidance,
    handleContinueToApplication,
    handleOpenCitizenPortalWithDraft,
    handleSubmitHelplineApplication,
    handleTrackCaseLookup,
    handleSignInPreservingState,
  };
}

export type HelplineSimulatorController = ReturnType<typeof useHelplineSimulatorState>;

interface Helpline16699SimulatorProps {
  variant: 'compact' | 'standalone';
  controller: HelplineSimulatorController;
  onRequestExpand?: () => void;
  onCloseStandalone?: () => void;
  onReturnToPhoneMenu?: () => void;
  onSwitchToApplyForm?: () => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;

export const Helpline16699Simulator: React.FC<Helpline16699SimulatorProps> = ({
  variant,
  controller: sim,
  onRequestExpand,
  onCloseStandalone,
  onReturnToPhoneMenu,
  onSwitchToApplyForm,
}) => {
  const isCompact = variant === 'compact';
  const isBn = sim.ctx.language === 'bn';
  const t = COPY[sim.ctx.language];
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Physical keyboard numeric + navigation handler (disabled while typing inside inputs/textareas/selects or while AuthModal is open)
  const {
    state: simState,
    handleKeyInput: simHandleKeyInput,
    repeatCurrentPrompt: simRepeatCurrentPrompt,
    startCall: simStartCall,
  } = sim;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (typeof document !== 'undefined' && document.querySelector('[data-auth-modal="true"]')) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Only handle keyboard when simulator modal is standalone OR compact container has focus
      if (
        isCompact &&
        containerRef.current &&
        !containerRef.current.contains(document.activeElement)
      ) {
        return;
      }

      const key = e.key;
      if (/^[0-9*#]$/.test(key)) {
        e.preventDefault();
        simHandleKeyInput(key);
      } else if (key === 'Backspace') {
        e.preventDefault();
        simHandleKeyInput('BACK');
      } else if (key === 'r' || key === 'R') {
        e.preventDefault();
        simRepeatCurrentPrompt();
      } else if (key === 'Enter' && simState === 'Idle') {
        e.preventDefault();
        simStartCall();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCompact, simState, simHandleKeyInput, simRepeatCurrentPrompt, simStartCall]);

  const urgentBanner = sim.urgentWarningVisible ? (
    <div
      role="alert"
      className="bg-red-50 dark:bg-red-950/45 border border-red-300 dark:border-red-800 rounded-xl p-2.5 text-[11px] text-[#991B1B] dark:text-rose-200 flex items-start gap-2"
    >
      <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
      <div className="space-y-0.5">
        <p className="font-bold">
          {isBn
            ? 'জরুরি নিরাপত্তা সতর্কতা (পারিবারিক সহিংসতা / তাৎক্ষণিক ঝুঁকি)'
            : 'Urgent Safety Notice — Seek Immediate Human Help'}
        </p>
        <p className="leading-relaxed">
          {isBn
            ? 'তাৎক্ষণিক শারীরিক ঝুঁকিতে থাকলে এই ওয়েব সিমুলেশনের ওপর নির্ভর না করে অনুগ্রহ করে ৯৯৯ (জাতীয় জরুরি সেবা), নিকটস্থ থানা, হাসপাতাল বা জেলা লিগাল এইড অফিসে সরাসরি যোগাযোগ করুন। এই সিমুলেটর লাইভ জরুরি সাড়া প্রদান করে না।'
            : 'If you are in immediate physical danger, do not rely on AI or this web simulation — call Bangladesh National Emergency 999, contact local police, visit a hospital, or go directly to your District Legal Aid Office.'}
        </p>
      </div>
    </div>
  ) : null;

  const captionsAndVoiceBar = (
    <div className="bg-[#E6F7F0] dark:bg-[#0D2C22] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-2.5 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <span className="font-semibold text-[#047857] dark:text-[#6EE7B7]">
          {isBn ? 'আইভিআর ক্যাপশন ও ভয়েস প্রম্পট' : 'IVR Captions & Voice Prompt'} ·{' '}
          <span className="font-mono">{sim.state}</span>
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={sim.repeatCurrentPrompt}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] text-[#0A2E23] dark:text-emerald-100 font-medium cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{isBn ? 'পুনরায়' : 'Repeat'}</span>
          </button>
          <button
            type="button"
            onClick={sim.pauseSpeech}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] text-[#0A2E23] dark:text-emerald-100 font-medium cursor-pointer"
          >
            <span>{isBn ? 'বিরতি' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={sim.resumeSpeech}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] text-[#0A2E23] dark:text-emerald-100 font-medium cursor-pointer"
          >
            <span>{isBn ? 'চালু' : 'Resume'}</span>
          </button>
          <button
            type="button"
            onClick={sim.toggleMute}
            aria-label={sim.voiceMuted ? 'Unmute IVR voice prompts' : 'Mute IVR voice prompts'}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] text-[#0A2E23] dark:text-emerald-100 font-medium cursor-pointer"
          >
            {sim.voiceMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            <span>{sim.voiceMuted ? (isBn ? 'মিউট' : 'Muted') : isBn ? 'ভয়েস' : 'Voice'}</span>
          </button>
        </div>
      </div>
      <p className="text-[11px] font-semibold text-[#0A2E23] dark:text-white">
        {sim.promptInfo.title}
      </p>
      <p className="text-[11px] text-[#2B4E42] dark:text-emerald-100/85 leading-relaxed">
        {sim.promptInfo.caption}
      </p>
      {!sim.speechSupported && (
        <p className="text-[10px] text-[#547A6C] dark:text-emerald-200/70">
          {isBn
            ? 'এই ব্রাউজারে speechSynthesis সমর্থিত নয় — সর্বদা লিখিত ক্যাপশন চালু থাকবে।'
            : 'Browser voice playback unavailable — live text captions remain active.'}
        </p>
      )}
    </div>
  );

  const renderStateContent = () => {
    switch (sim.state) {
      case 'Idle':
        return (
          <div className="space-y-3">
            <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 rounded-xl p-2.5 text-[11px] text-amber-950 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                {isBn
                  ? 'ওয়েব-ভিত্তিক ১৬৬৯৯ সিমুলেটর: এটি কোনো বাস্তব টেলিফোন কল করে না বা সরাসরি অপারেটরের সাথে যুক্ত হয় না।'
                  : 'Web Simulation Notice: This interactive simulator does not place real telephone calls or connect to a live telecom gateway.'}
              </span>
            </div>

            <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80">
                  {isBn ? 'হেল্পলাইন ডায়াল নম্বর' : 'Helpline Dial Number'}
                </span>
                <span className="text-[10px] font-mono text-[#059669] dark:text-[#6EE7B7]">
                  NLASO · IVR SIM
                </span>
              </div>
              <input
                type="text"
                readOnly
                value={sim.ctx.dialDigits || '16699'}
                aria-label="Simulated Helpline Dial Buffer"
                className="w-full px-3 py-2 text-center text-xl font-mono font-bold tabular-nums tracking-widest bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg text-[#0A2E23] dark:text-white"
              />
              <div>
                <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80 mb-1">
                  {isBn ? 'আপনার জেলা' : 'District Office'}
                </label>
                <select
                  value={sim.ctx.district}
                  onChange={(e) =>
                    sim.setCtx((prev) => ({ ...prev, district: e.target.value }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                >
                  {BD_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={sim.startCall}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer transition-colors"
              >
                <PhoneCall className="w-4 h-4" />
                <span>
                  {isBn ? '১৬৬৯৯ সিমুলেটেড কল শুরু করুন' : 'Start Simulated 16699 Call'}
                </span>
              </button>
            </div>
          </div>
        );

      case 'Dialing':
        return (
          <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-5 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-[#E6F7F0] dark:bg-[#0B261E] border border-[#10B981] flex items-center justify-center mx-auto">
              <PhoneCall className="w-6 h-6 text-[#059669] dark:text-[#6EE7B7]" />
            </div>
            <div>
              <p className="text-lg font-mono font-bold tabular-nums text-[#0A2E23] dark:text-white">
                {sim.ctx.dialDigits || '16699'}
              </p>
              <p className="text-xs text-[#426357] dark:text-emerald-200/80 mt-0.5">
                {isBn
                  ? 'সিমুলেটেড ১৬৬৯৯ কলের সাথে সংযোগ হচ্ছে...'
                  : 'Connecting simulated 16699 helpline call...'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  sim.setCtx((prev) => ({ ...prev, state: 'LanguageSelection' }))
                }
                className="px-3 py-1.5 text-xs font-semibold text-[#059669] dark:text-[#6EE7B7] bg-[#E6F7F0] dark:bg-[#0B261E] rounded-lg cursor-pointer"
              >
                {isBn ? 'এখনই সংযুক্ত হন' : 'Connect Now'}
              </button>
              <button
                type="button"
                onClick={sim.endCall}
                className="px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-red-50 dark:bg-red-950/40 rounded-lg cursor-pointer"
              >
                {isBn ? 'কল বাতিল' : 'Cancel Call'}
              </button>
            </div>
          </div>
        );

      case 'Connected':
        return (
          <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-5 text-center space-y-3">
            <CheckCircle2 className="w-8 h-8 text-[#059669] dark:text-[#6EE7B7] mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#0A2E23] dark:text-white">
                {isBn
                  ? 'সিমুলেটেড ১৬৬৯৯ কল সংযুক্ত হয়েছে'
                  : 'Connected to 16699 Web Simulator'}
              </p>
              <p className="text-xs text-[#426357] dark:text-emerald-200/80">
                {isBn
                  ? 'ভাষা নির্বাচনের ধাপে যাওয়া হচ্ছে...'
                  : 'Proceeding to interactive language menu...'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                sim.setCtx((prev) => ({ ...prev, state: 'LanguageSelection' }))
              }
              className="px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
            >
              {isBn ? 'ভাষা নির্বাচন করুন' : 'Continue to Language Menu'}
            </button>
          </div>
        );

      case 'LanguageSelection':
        return (
          <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-4 space-y-3">
            <div className="space-y-1">
              <p className="text-xs font-bold text-[#0A2E23] dark:text-white">
                ভাষা নির্বাচন করুন · Select IVR Language
              </p>
              <p className="text-[11px] text-[#426357] dark:text-emerald-200/80">
                Press 1 or 2 on your keypad or keyboard, or tap an option below.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => sim.selectLanguage('bn')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-[#B5E2D1] dark:border-[#1D5242] bg-[#F3FBF7] dark:bg-[#0B261E] hover:border-[#059669] cursor-pointer transition-colors"
              >
                <span className="block text-[10px] font-mono text-[#059669] dark:text-[#6EE7B7]">
                  Key 1
                </span>
                <span className="block text-sm font-bold text-[#0A2E23] dark:text-white">
                  ১. বাংলা (Bangla)
                </span>
              </button>

              <button
                type="button"
                onClick={() => sim.selectLanguage('en')}
                className="min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border border-[#B5E2D1] dark:border-[#1D5242] bg-[#F3FBF7] dark:bg-[#0B261E] hover:border-[#059669] cursor-pointer transition-colors"
              >
                <span className="block text-[10px] font-mono text-[#059669] dark:text-[#6EE7B7]">
                  Key 2
                </span>
                <span className="block text-sm font-bold text-[#0A2E23] dark:text-white">
                  2. English
                </span>
              </button>
            </div>
          </div>
        );

      case 'ServiceMenu':
        if (sim.ctx.serviceSubMode === 'track') {
          return (
            <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#0A2E23] dark:text-white flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-[#059669]" />
                  <span>
                    {isBn ? 'বিদ্যমান মামলার অবস্থা জানুন (অপশন ৫)' : 'Track Existing Case (Option 5)'}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={sim.goBack}
                  className="text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7] hover:underline cursor-pointer"
                >
                  {isBn ? 'মেনুতে ফিরুন' : 'Back to Menu'}
                </button>
              </div>

              {!sim.isAuthenticated ? (
                <div className="bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3 space-y-2 text-center">
                  <Lock className="w-5 h-5 text-[#059669] mx-auto" />
                  <p className="text-xs font-bold text-[#0A2E23] dark:text-white">
                    {isBn ? 'সুরক্ষিত মামলার তথ্য দেখতে সাইন ইন করুন' : 'Sign In Required for Live Case Tracking'}
                  </p>
                  <p className="text-[11px] text-[#426357] dark:text-emerald-200/80">
                    {isBn
                      ? 'গোপনীয়তা ও Firestore নিয়ম রক্ষার্থে অতিথিদের কাছে কোনো মামলার তথ্য প্রদর্শন করা হয় না। সাইন ইন করলে আপনার ১৬৬৯৯ অবস্থা সংরক্ষিত থাকবে।'
                      : 'Private case details are never exposed to unauthenticated guests. Signing in preserves your active 16699 simulator state.'}
                  </p>
                  <button
                    type="button"
                    onClick={sim.handleSignInPreservingState}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                  >
                    <span>{t.signIn}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={sim.trackCodeInput}
                      onChange={(e) => sim.setTrackCodeInput(e.target.value)}
                      placeholder="JC-2026-000001"
                      aria-label={isBn ? 'মামলার কোড (Case ID)' : 'Unified Case ID to track'}
                      className="flex-1 px-2.5 py-2 text-xs font-mono bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void sim.handleTrackCaseLookup()}
                      disabled={sim.trackLoading || !sim.trackCodeInput.trim()}
                      className="px-3 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {sim.trackLoading ? '...' : isBn ? 'খুঁজুন' : 'Lookup'}
                    </button>
                  </div>

                  {sim.cases.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {sim.cases.slice(0, 3).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void sim.handleTrackCaseLookup(item.caseCode)}
                          className="px-2 py-1 text-[10px] font-mono tabular-nums bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#B5E2D1] dark:border-[#1D5242] hover:border-[#059669] rounded cursor-pointer"
                        >
                          {item.caseCode}
                        </button>
                      ))}
                    </div>
                  )}

                  {sim.trackError && (
                    <p className="text-[11px] text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-2">
                      {sim.trackError}
                    </p>
                  )}

                  {sim.trackedCase ? (
                    <div className="bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold tabular-nums text-[#047857] dark:text-[#6EE7B7]">
                          {sim.trackedCase.caseCode}
                        </span>
                        <span className="text-[11px] font-semibold">
                          {sim.trackedCase.status} · {sim.trackedCase.priority}
                        </span>
                      </div>
                      <p className="font-semibold text-[#0A2E23] dark:text-white">
                        {sim.trackedCase.title}
                      </p>
                      <p className="text-[11px] text-[#426357] dark:text-emerald-200/80">
                        {sim.trackedCase.category} · {sim.trackedCase.district} · {sim.trackedCase.channel}
                      </p>
                      {sim.trackedTimeline.length > 0 && (
                        <div className="pt-1.5 border-t border-[#CBECE0] dark:border-[#164638] space-y-1">
                          <p className="text-[10px] font-bold">
                            Authorized Updates ({sim.trackedTimeline.length})
                          </p>
                          {sim.trackedTimeline.slice(-3).map((ev) => (
                            <p key={ev.id} className="text-[10px] text-[#2B4E42] dark:text-emerald-100/85">
                              <span className="font-semibold">{ev.eventType}:</span> {ev.note}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : sim.trackAttempted && !sim.trackLoading && !sim.trackError ? (
                    <p className="text-[11px] text-[#426357] dark:text-emerald-200/80">
                      No authorized case matched{' '}
                      <span className="font-mono font-semibold">
                        {sim.trackCodeInput.trim().toUpperCase()}
                      </span>
                      .
                    </p>
                  ) : null}
                </div>
              )}
            </div>
          );
        }

        return (
          <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#0A2E23] dark:text-white">
                {isBn ? '১৬৬৯৯ প্রধান আইভিআর মেনু' : '16699 Main IVR Menu'}
              </p>
              <span className="text-[10px] font-mono text-[#059669] dark:text-[#6EE7B7]">
                {isBn ? 'কী ১–৫ বা ০ চাপুন' : 'Press 1–5 or 0'}
              </span>
            </div>

            <div className="space-y-1.5">
              {HELPLINE_IVR_MENU_OPTIONS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => sim.selectMenuKey(item.key)}
                  className={`w-full min-h-[42px] text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    item.urgentSafety
                      ? 'bg-red-50/75 dark:bg-red-950/25 border-red-200 dark:border-red-900/70 hover:border-red-500 text-[#7F1D1D] dark:text-rose-200'
                      : 'bg-[#F3FBF7] dark:bg-[#0B261E] border-[#CBECE0] dark:border-[#1D5242] hover:border-[#059669] text-[#0A2E23] dark:text-emerald-50'
                  }`}
                >
                  <span className="text-xs font-semibold leading-snug">
                    {isCompact
                      ? `${item.key}. ${isBn ? item.shortBn : item.shortEn}`
                      : isBn
                        ? item.labelBn
                        : item.labelEn}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-70" />
                </button>
              ))}
            </div>
          </div>
        );

      case 'IssueIntake':
        return (
          <div className="space-y-2.5">
            {urgentBanner}

            <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[#047857] dark:text-[#6EE7B7]">
                  {isBn
                    ? CASE_CATEGORY_LABELS_BN[sim.ctx.category]
                    : sim.ctx.category}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    sim.setCtx((prev) => ({
                      ...prev,
                      language: prev.language === 'en' ? 'bn' : 'en',
                    }))
                  }
                  className="px-2 py-0.5 text-[10px] font-semibold bg-[#E6F7F0] dark:bg-[#0B261E] text-[#059669] dark:text-[#6EE7B7] rounded cursor-pointer"
                >
                  {isBn ? 'Switch to English' : 'বাংলায় লিখুন'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80 mb-0.5">
                    {isBn ? 'জেলা' : 'District'}
                  </label>
                  <select
                    value={sim.ctx.district}
                    onChange={(e) =>
                      sim.setCtx((prev) => ({ ...prev, district: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  >
                    {BD_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80 mb-0.5">
                    {isBn ? 'আইনি বিষয়' : 'Issue Category'}
                  </label>
                  <select
                    value={sim.ctx.category}
                    onChange={(e) =>
                      sim.setCtx((prev) => ({
                        ...prev,
                        category: e.target.value as CaseCategory,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  >
                    {CASE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {isBn ? CASE_CATEGORY_LABELS_BN[cat] : cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80 mb-0.5">
                  {isBn ? 'সংক্ষিপ্ত শিরোনাম (ঐচ্ছিক)' : 'Short Subject (Optional)'}
                </label>
                <input
                  type="text"
                  value={sim.title}
                  onChange={(e) => sim.setTitle(e.target.value)}
                  maxLength={FIELD_LIMITS.TITLE_MAX}
                  placeholder={
                    isBn
                      ? 'যেমন: বকেয়া ভরণপোষণ ও সন্তান সুরক্ষা সহায়তা'
                      : 'e.g. Unpaid family maintenance and protection support'
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-0.5">
                  <label className="text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80">
                    {isBn ? 'আপনার সমস্যার বিবরণ (পাঠানোর আগে যাচাই করুন)' : 'Describe Your Problem (Review Before Sending)'}
                  </label>
                  <span className="text-[10px] font-mono tabular-nums text-[#547A6C] dark:text-emerald-200/70">
                    {sim.narrative.length}/2500
                  </span>
                </div>
                <textarea
                  rows={isCompact ? 3 : 4}
                  value={sim.narrative}
                  onChange={(e) => sim.setNarrative(e.target.value)}
                  maxLength={2500}
                  placeholder={
                    isBn
                      ? 'বাংলায় বা ইংরেজিতে আপনার আইনি সমস্যার বিস্তারিত লিখুন (কমপক্ষে ১০ অক্ষর)...'
                      : 'Describe what happened, where it occurred, and what legal assistance you need (min 10 characters)...'
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              {/* VoiceBridge Reuse */}
              {sim.isAuthenticated ? (
                <VoiceBridgePanel
                  lang={sim.ctx.language}
                  onApplyVoiceTranscript={sim.handleApplyVoiceBridge}
                />
              ) : (
                <div className="bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 text-[#426357] dark:text-emerald-200/80">
                    <Mic className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                    <span>
                      {isBn
                        ? 'ভয়েসব্রিজ বাংলা/আঞ্চলিক ভয়েস রেকর্ডিং ব্যবহার করতে সাইন ইন করুন।'
                        : 'Want to record audio via VoiceBridge? Sign in (your current 16699 draft stays intact).'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={sim.handleSignInPreservingState}
                    className="px-2.5 py-1 text-[10px] font-semibold text-[#059669] bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded cursor-pointer"
                  >
                    {t.signIn}
                  </button>
                </div>
              )}

              {/* Pre-submission Review Summary */}
              {sim.narrative.trim().length > 0 && (
                <div className="bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2 text-[10px] text-[#2B4E42] dark:text-emerald-100/85 space-y-0.5">
                  <p className="font-semibold">
                    {isBn ? 'ইনপুট পর্যালোচনা:' : 'Input Review Summary:'}
                  </p>
                  <p>
                    {sim.ctx.category} · {sim.ctx.district} DLAO · Language:{' '}
                    {sim.ctx.language === 'bn' ? 'বাংলা' : 'English'} ·{' '}
                    <span className="font-mono tabular-nums">
                      {sim.narrative.trim().length} chars
                    </span>
                  </p>
                </div>
              )}

              {sim.aiError && (
                <p className="text-[11px] text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-2">
                  {sim.aiError}
                </p>
              )}

              <button
                type="button"
                onClick={() => void sim.handleRequestAiGuidance()}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {isBn ? '১৬৬৯৯ এআই প্রাথমিক নির্দেশনা পান' : 'Get 16699 AI Preliminary Guidance'}
                </span>
              </button>
            </div>
          </div>
        );

      case 'AiProcessing':
        return (
          <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-6 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-[#059669] mx-auto" />
            <p className="text-xs font-bold text-[#0A2E23] dark:text-white">
              {isBn
                ? 'বাংলাদেশ আইনগত সহায়তা তথ্য যাচাই করা হচ্ছে...'
                : 'Analyzing issue against verified Bangladesh legal aid guidance...'}
            </p>
            <p className="text-[11px] text-[#426357] dark:text-emerald-200/80">
              {isBn
                ? 'অনুগ্রহ করে অপেক্ষা করুন। এটি শুধুমাত্র প্রাথমিক সহায়তা।'
                : 'Please wait. This generates preliminary AI guidance only.'}
            </p>
          </div>
        );

      case 'GuidanceResult':
        return (
          <div className="space-y-2.5">
            {urgentBanner}

            {sim.guidance && (
              <div className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3.5 space-y-3">
                <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 rounded-lg p-2 text-[10px] text-amber-950 dark:text-amber-200 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {sim.guidance.advisoryLabel} — {sim.guidance.uncertaintyNote}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
                  <span>
                    {sim.guidance.category} · {sim.ctx.district}
                  </span>
                  <span className="font-mono">Priority: {sim.guidance.priority}</span>
                </div>

                <p className="text-xs text-[#0A2E23] dark:text-emerald-50 leading-relaxed">
                  {sim.guidance.guidanceSummary}
                </p>

                {sim.guidance.immediateNextSteps.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                      {isBn ? 'পরবর্তী করণীয়:' : 'Immediate Next Steps:'}
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px] text-[#2B4E42] dark:text-emerald-100/90">
                      {sim.guidance.immediateNextSteps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {sim.guidance.recommendedDocuments.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                      {isBn ? 'প্রয়োজনীয় নথিপত্র:' : 'Recommended Documents:'}
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px] text-[#2B4E42] dark:text-emerald-100/90">
                      {sim.guidance.recommendedDocuments.map((docName, idx) => (
                        <li key={idx}>{docName}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2 text-[10px] text-[#426357] dark:text-emerald-200/80 space-y-1">
                  <p className="font-semibold text-[#0A2E23] dark:text-white">
                    {isBn ? 'যোগ্যতা সংক্রান্ত নোট:' : 'Eligibility & Human Review Note:'}
                  </p>
                  <p>{sim.guidance.eligibilityNote}</p>
                </div>

                {sim.guidance.grounded && sim.guidance.citations.length > 0 ? (
                  <div className="pt-2 border-t border-[#CBECE0] dark:border-[#164638] space-y-1">
                    <p className="text-[10px] font-bold text-[#047857] dark:text-[#6EE7B7] flex items-center gap-1">
                      <BookOpenCheck className="w-3.5 h-3.5" />
                      <span>
                        {isBn ? 'যাচাইকৃত আইনি রেফারেন্স:' : 'Verified Grounded Legal References:'}
                      </span>
                    </p>
                    {sim.guidance.citations.map((cite) => (
                      <p key={cite.id} className="text-[10px] text-[#2B4E42] dark:text-emerald-100/85">
                        {isBn ? cite.actTitleBn || cite.actTitle : cite.actTitle} ({cite.section})
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-[10px] italic text-[#547A6C] dark:text-emerald-200/75">
                    {isBn
                      ? 'নির্দিষ্ট আইনি ধারা যাচাইয়ের জন্য অনুমোদিত ডিএলএও কর্মকর্তার মানবিক পর্যালোচনা প্রয়োজন।'
                      : 'No exact statutory snippet was matched automatically; an authorized DLAO officer will confirm applicable provisions.'}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={sim.handleContinueToApplication}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                  >
                    <span>
                      {isBn ? 'আইনি সহায়তা আবেদনে এগিয়ে যান' : 'Continue to Legal Aid Application'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={sim.goBack}
                    className="px-3 py-2 text-xs font-semibold text-[#0A2E23] dark:text-emerald-100 bg-[#E6F7F0] dark:bg-[#0B261E] rounded-lg cursor-pointer"
                  >
                    {isBn ? 'তথ্য সংশোধন' : 'Edit Issue'}
                  </button>
                </div>
              </div>
            )}
          </div>
        );

      case 'ApplicationHandoff':
        return (
          <div className="space-y-2.5">
            {urgentBanner}

            {sim.isStaffBlocked && (
              <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 rounded-xl p-3 text-[11px] text-amber-950 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  {isBn
                    ? 'স্টাফ অ্যাকাউন্ট থেকে নাগরিক আবেদন জমা দেওয়া যায় না। আপনার ১৬৬৯৯ খসড়া সেশন মেমরিতে নিরাপদে সংরক্ষিত রয়েছে।'
                    : 'Staff accounts cannot submit citizen applications. Your Helpline-16699 draft remains safely preserved in session memory.'}
                </span>
              </div>
            )}

            <form
              onSubmit={sim.handleSubmitHelplineApplication}
              className="bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded-xl p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[#047857] dark:text-[#6EE7B7]">
                  Channel: Helpline-16699
                </span>
                <span className="text-[#426357] dark:text-emerald-200/80">
                  {sim.ctx.district} · {sim.guidance?.category || sim.ctx.category}
                </span>
              </div>

              {sim.isUdcMode && (
                <input
                  type="text"
                  value={sim.assistedApplicantName}
                  onChange={(e) => sim.setAssistedApplicantName(e.target.value)}
                  maxLength={FIELD_LIMITS.DISPLAY_NAME_MAX}
                  aria-label={isBn ? 'সহায়তাপ্রাপ্ত নাগরিকের পূর্ণ নাম' : 'Assisted Citizen Full Name'}
                  placeholder={
                    isBn ? 'সহায়তাপ্রাপ্ত নাগরিকের পূর্ণ নাম' : 'Assisted Citizen Full Name (UDC)'
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              )}

              <div>
                <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80 mb-0.5">
                  {isBn ? 'আবেদনের শিরোনাম' : 'Application Title'}
                </label>
                <input
                  type="text"
                  value={sim.title}
                  onChange={(e) => sim.setTitle(e.target.value)}
                  maxLength={FIELD_LIMITS.TITLE_MAX}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-[#426357] dark:text-emerald-200/80 mb-0.5">
                  {isBn ? 'সংরক্ষিত বিবরণ' : 'Preserved Complaint Narrative'}
                </label>
                <textarea
                  rows={3}
                  value={sim.narrative}
                  onChange={(e) => sim.setNarrative(e.target.value)}
                  maxLength={FIELD_LIMITS.SUMMARY_MAX}
                  className="w-full px-2.5 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              {/* Optional Evidence Attachment (Validated via storageValidation) */}
              <div className="bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2 space-y-1">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-semibold text-[#426357] dark:text-emerald-200/80 flex items-center gap-1">
                    <FileText className="w-3 h-3" />
                    {isBn ? 'প্রমাণ নথি (ঐচ্ছিক)' : 'Optional Evidence (PDF/Image, max 15 MB)'}
                  </span>
                  <label className="px-2 py-1 text-[10px] font-semibold text-[#059669] bg-white dark:bg-[#103228] border border-[#B5E2D1] dark:border-[#1D5242] rounded cursor-pointer">
                    <span>{sim.pendingAttachment ? 'Replace' : 'Attach'}</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        e.target.value = '';
                        void sim.handleStageEvidenceFile(f);
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
                {sim.pendingAttachment && (
                  <p className="text-[10px] text-[#047857] dark:text-[#6EE7B7] truncate">
                    Staged: {sim.pendingAttachment.name}
                  </p>
                )}
                {sim.attachmentError && (
                  <p className="text-[10px] text-[#B91C1C]">{sim.attachmentError}</p>
                )}
              </div>

              <label className="flex items-start gap-2 text-[10px] text-[#2B4E42] dark:text-emerald-100/85 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sim.consentConfirmed}
                  onChange={(e) => sim.setConsentConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#059669]"
                />
                <span>{t.consentText}</span>
              </label>

              {sim.submitError && (
                <p className="text-[10px] text-[#B91C1C] bg-red-50 border border-red-200 rounded p-2">
                  {sim.submitError}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={sim.submitting || sim.isStaffBlocked}
                  className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {sim.submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {!sim.isAuthenticated
                      ? isBn
                        ? 'খসড়া নিয়ে সাইন ইন করুন'
                        : 'Sign In & Restore Draft'
                      : isBn
                        ? '১৬৬৯৯ আবেদন জমা দিন'
                        : 'Submit Helpline-16699 Case'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sim.handleOpenCitizenPortalWithDraft();
                    onSwitchToApplyForm?.();
                  }}
                  className="px-3 py-2 text-xs font-semibold text-[#0A2E23] dark:text-emerald-100 bg-[#E6F7F0] dark:bg-[#0B261E] rounded-lg cursor-pointer"
                >
                  {isBn ? 'পূর্ণ পোর্টালে খুলুন' : 'Open Citizen Portal'}
                </button>
              </div>
            </form>
          </div>
        );

      case 'Completed':
        return (
          <div className="bg-white dark:bg-[#103228] border border-[#10B981] rounded-xl p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-[#047857] dark:text-[#6EE7B7]">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <p className="text-sm font-bold">
                {isBn ? 'আবেদন সফলভাবে সংরক্ষিত হয়েছে!' : 'Helpline-16699 Case Created!'}
              </p>
            </div>
            {sim.submittedCase && (
              <div className="space-y-1 text-xs">
                <p>
                  Unified Case ID:{' '}
                  <span className="font-mono font-bold tabular-nums text-[#047857] dark:text-[#6EE7B7]">
                    {sim.submittedCase.caseCode}
                  </span>
                </p>
                <p className="text-[11px] text-[#426357] dark:text-emerald-200/80">
                  Channel: Helpline-16699 · {sim.ctx.district} DLAO · {sim.ctx.category}
                </p>
                {sim.submittedCase.attachmentNote && (
                  <p className="text-[11px] text-[#059669] dark:text-[#6EE7B7]">
                    {sim.submittedCase.attachmentNote}
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  sim.setCtx((prev) => ({
                    ...prev,
                    state: 'ServiceMenu',
                    serviceSubMode: 'track',
                  }));
                  if (sim.submittedCase?.caseCode) {
                    void sim.handleTrackCaseLookup(sim.submittedCase.caseCode);
                  }
                }}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
              >
                {isBn ? 'মামলার অবস্থা দেখুন' : 'Track Case Status'}
              </button>
              <button
                type="button"
                onClick={sim.endCall}
                className="px-3.5 py-2 text-xs font-semibold text-[#0A2E23] dark:text-emerald-100 bg-[#E6F7F0] dark:bg-[#0B261E] rounded-lg cursor-pointer"
              >
                {isBn ? 'নতুন কল শুরু করুন' : 'Start New Simulation'}
              </button>
            </div>
          </div>
        );
    }
  };

  if (isCompact) {
    return (
      <div
        ref={containerRef}
        tabIndex={0}
        aria-label="16699 Legal Aid Helpline Compact Simulator"
        className="space-y-2.5 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-bold text-[#047857] dark:text-[#6EE7B7] flex items-center gap-1">
            <Headphones className="w-3.5 h-3.5" />
            <span>16699 IVR Simulator</span>
          </span>
          <div className="flex items-center gap-1">
            {onRequestExpand && (
              <button
                type="button"
                onClick={onRequestExpand}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-[#B5E2D1] text-[#059669] font-semibold cursor-pointer"
              >
                <Maximize2 className="w-2.5 h-2.5" />
                <span>Full View</span>
              </button>
            )}
          </div>
        </div>

        {captionsAndVoiceBar}
        {renderStateContent()}

        {/* Call Navigation Controls */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[10px]">
          <button
            type="button"
            onClick={() => {
              if (sim.state === 'Idle' && onReturnToPhoneMenu) {
                onReturnToPhoneMenu();
              } else {
                sim.goBack();
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white border border-[#B5E2D1] text-[#0A2E23] font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>{sim.state === 'Idle' ? 'Phone Menu' : 'Back'}</span>
          </button>

          {sim.state !== 'Idle' && (
            <button
              type="button"
              onClick={sim.endCall}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-rose-700 text-white font-semibold cursor-pointer"
            >
              <PhoneOff className="w-3 h-3" />
              <span>End Call</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      aria-label="16699 Legal Aid Helpline Interactive Simulator"
      className="bg-[#F3FBF7] dark:bg-[#0B261E] border border-[#B5E2D1] dark:border-[#1D5242] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] focus:outline-none"
    >
      {/* Simulator Header */}
      <div className="bg-[#062920] text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Headphones className="w-5 h-5 text-[#6EE7B7] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold truncate font-sans">
              {isBn
                ? '১৬৬৯৯ জাতীয় আইনগত সহায়তা হেল্পলাইন সিমুলেটর'
                : '16699 Legal Aid Helpline Simulator'}
            </h3>
            <p className="text-[11px] text-emerald-200/80 truncate">
              {isBn
                ? 'ওয়েব-ভিত্তিক ইন্টারেক্টিভ আইভিআর · বাংলা ও ইংরেজি · এআই ও ডিএলএও সংযোগ'
                : 'Interactive Web IVR Simulation · Bangla & English · Grounded AI & Real Intake'}
            </p>
          </div>
        </div>
        {onCloseStandalone && (
          <button
            type="button"
            onClick={onCloseStandalone}
            aria-label="Close 16699 simulator"
            className="p-2 rounded-lg text-emerald-100 hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Split Workspace: Left IVR Flow / Right Interactive Keypad & Controls */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-3">
          {captionsAndVoiceBar}
          {renderStateContent()}
        </div>

        {/* Interactive Phone Dialpad & Call Navigation */}
        <div className="lg:col-span-4 bg-gradient-to-b from-[#0C3629] via-[#07241B] to-[#041711] rounded-2xl p-4 border border-[#1D5B48] text-white space-y-3">
          <div className="flex items-center justify-between text-[10px] font-mono text-emerald-300/85">
            <span>IVR KEYPAD</span>
            <span className="tabular-nums">
              {sim.state === 'Idle' ? 'READY' : 'SIM CALL ACTIVE'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={sim.startCall}
              className="min-h-[40px] rounded-lg bg-[#059669] hover:bg-[#10B981] text-white flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Call</span>
            </button>
            <button
              type="button"
              onClick={sim.goBack}
              className="min-h-[40px] rounded-lg bg-[#123B2F] hover:bg-[#194E3E] border border-[#1F5947] text-emerald-100 flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <button
              type="button"
              onClick={sim.endCall}
              className="min-h-[40px] rounded-lg bg-rose-700 hover:bg-rose-600 text-white flex items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 font-mono text-sm">
            {KEYPAD_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => sim.handleKeyInput(k)}
                aria-label={`IVR keypad ${k}`}
                className={`min-h-[42px] rounded-lg border font-bold cursor-pointer transition-colors ${
                  sim.lastFlashKey === k
                    ? 'bg-[#10B981] text-white border-[#6EE7B7]'
                    : 'bg-[#0D2E24] hover:bg-[#164A3B] text-emerald-50 border-[#1D5B48]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={sim.repeatCurrentPrompt}
            className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#123B2F] hover:bg-[#194E3E] border border-[#1F5947] text-[11px] font-semibold text-emerald-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isBn ? 'মেনু পুনরায় শুনুন (* / R)' : 'Repeat Menu (* / R)'}</span>
          </button>

          <p className="text-[10px] text-emerald-200/75 leading-relaxed">
            {isBn
              ? 'কীবোর্ড শর্টকাট: সংখ্যা ০–৯ চাপুন, Backspace দিয়ে পেছনে যান, R চেপে পুনরায় শুনুন।'
              : 'Keyboard shortcuts: Press 0–9 to navigate IVR, Backspace to go back, R to repeat.'}
          </p>
        </div>
      </div>
    </div>
  );
};
