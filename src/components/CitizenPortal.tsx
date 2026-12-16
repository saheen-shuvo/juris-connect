import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Sparkles,
  Send,
  Search,
  Calendar,
  FileText,
  CheckCircle2,
  Shield,
  UserCheck,
  Clock,
  Loader2,
  Database,
  Upload,
  ExternalLink,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { requestAiJson } from '../lib/aiClient';
import { COPY, type Lang } from '../lib/i18n';
import { buildRestoredCitizenPortalState } from '../lib/draftContinuity';
import { canSubmitCitizenDraft } from '../lib/permissions';
import {
  BD_DISTRICTS,
  CASE_CATEGORIES,
  FIELD_LIMITS,
  INTAKE_CHANNELS,
  type ApplicationDraft,
  type BanglaIntakeResult,
  type CaseCategory,
  type CaseDocumentRecord,
  type CasePriority,
  type CaseTimelineEvent,
  type DocumentOcrResult,
  type IntakeChannel,
  type LegalCase,
  type MediationSession,
  type UserProfile,
} from '../types/legalbd';
import {
  addCaseTimelineEvent,
  fetchAuthorizedCaseDocumentBlob,
  seedDemoDataset,
  submitCitizenFollowUp,
  submitLegalCase,
  subscribeCaseDocuments,
  subscribeCaseTimeline,
  updateMediationSession,
  uploadCaseDocument,
} from '../lib/caseService';
import {
  MAX_INLINE_OCR_BYTES,
  validateFileForCaseStorage,
} from '../lib/storageValidation';
import { celebrateApplicationSubmit, celebrateResolution } from '../lib/confetti';
import { CaseAiSupportPanel } from './CaseAiSupportPanel';
import {
  DocumentPreviewModal,
  type ActiveDocumentPreview,
} from './DocumentPreviewModal';
import {
  BangladeshCivicSeal,
  JurisConnectLogo,
} from './OfficialEmblems';
import { VoiceBridgePanel, type VoiceBridgeApplyPayload } from './VoiceBridgePanel';

interface CitizenPortalProps {
  lang: Lang;
  user: User;
  profile: UserProfile;
  cases: LegalCase[];
  mediations: MediationSession[];
  prefill?: ApplicationDraft | null;
  onApplicationSubmitted?: () => void;
}

export const CitizenPortal: React.FC<CitizenPortalProps> = ({
  lang,
  user,
  profile,
  cases,
  mediations,
  prefill,
  onApplicationSubmitted,
}) => {
  const t = COPY[lang];
  const isUdcMode = profile.role === 'udc';
  const canSubmitApplication = canSubmitCitizenDraft(profile.role);
  const initialRestored = React.useMemo(
    () =>
      buildRestoredCitizenPortalState(prefill, {
        isUdcMode,
        defaultDistrict: profile.district || 'Dhaka',
      }),
    // Only used for initial field defaults; reactive updates handled in useEffect below.
    []
  );

  const [channel, setChannel] = useState<IntakeChannel>(initialRestored.channel);
  const [assistedApplicantName, setAssistedApplicantName] = useState('');
  const [district, setDistrict] = useState<string>(initialRestored.district);
  const [category, setCategory] = useState<CaseCategory>(initialRestored.category);
  const [priority, setPriority] = useState<CasePriority>(initialRestored.priority);
  const [title, setTitle] = useState(initialRestored.title);
  const [summary, setSummary] = useState(initialRestored.summary);
  const [consentConfirmed, setConsentConfirmed] = useState(true);
  const [safeContact, setSafeContact] = useState(true);
  const [safeContactWindow, setSafeContactWindow] = useState('Daytime (10:00 AM - 4:00 PM)');
  const [pendingAttachment, setPendingAttachment] = useState<File | null>(null);
  const [pendingAudioAttachment, setPendingAudioAttachment] = useState<File | null>(null);
  const [runOcrOnSubmit, setRunOcrOnSubmit] = useState(true);

  const [originalCitizenInput, setOriginalCitizenInput] = useState(
    initialRestored.originalCitizenInput
  );
  const [voiceMetadata, setVoiceMetadata] = useState<{
    detectedLanguage: string;
    confidence: string;
  } | null>(null);

  const [aiResult, setAiResult] = useState<BanglaIntakeResult | null>(initialRestored.aiResult);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiReviewConfirmed, setAiReviewConfirmed] = useState(false);

  const [aiSummaryEdit, setAiSummaryEdit] = useState(initialRestored.aiSummaryEdit);
  const [incidentDateEdit, setIncidentDateEdit] = useState(initialRestored.incidentDateEdit);
  const [incidentLocationEdit, setIncidentLocationEdit] = useState(
    initialRestored.incidentLocationEdit
  );
  const [assistanceRequestedEdit, setAssistanceRequestedEdit] = useState(
    initialRestored.assistanceRequestedEdit
  );
  const [peopleInvolvedEdit, setPeopleInvolvedEdit] = useState(initialRestored.peopleInvolvedEdit);
  const [importantFactsEdit, setImportantFactsEdit] = useState(initialRestored.importantFactsEdit);
  const [followUpAnswers, setFollowUpAnswers] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [voiceResetKey, setVoiceResetKey] = useState(0);

  const [searchId, setSearchId] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [selectedCase, setSelectedCase] = useState<LegalCase | null>(null);
  const [timeline, setTimeline] = useState<CaseTimelineEvent[]>([]);
  const [caseDocs, setCaseDocs] = useState<CaseDocumentRecord[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [docTitleInput, setDocTitleInput] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [docPreview, setDocPreview] = useState<ActiveDocumentPreview | null>(null);
  const [docUploadNotice, setDocUploadNotice] = useState('');
  const [docUploadError, setDocUploadError] = useState('');
  const [followUpText, setFollowUpText] = useState('');
  const [sendingFollowUp, setSendingFollowUp] = useState(false);
  const [lawyerImgFailed, setLawyerImgFailed] = useState(false);

  useEffect(() => {
    if (!prefill) return;
    const restored = buildRestoredCitizenPortalState(prefill, {
      isUdcMode,
      defaultDistrict: profile.district || 'Dhaka',
    });
    setChannel(restored.channel);
    setDistrict(restored.district);
    setCategory(restored.category);
    setPriority(restored.priority);
    if (restored.title) setTitle(restored.title);
    if (restored.summary) setSummary(restored.summary);
    if (restored.originalCitizenInput) {
      setOriginalCitizenInput(restored.originalCitizenInput);
    }
    if (restored.aiResult) {
      setAiResult(restored.aiResult);
      setAiReviewConfirmed(false);
      setAiSummaryEdit(restored.aiSummaryEdit);
      setIncidentDateEdit(restored.incidentDateEdit);
      setIncidentLocationEdit(restored.incidentLocationEdit);
      setAssistanceRequestedEdit(restored.assistanceRequestedEdit);
      setPeopleInvolvedEdit(restored.peopleInvolvedEdit);
      setImportantFactsEdit(restored.importantFactsEdit);
    }
  }, [prefill, isUdcMode, profile.district]);

  useEffect(() => {
    if (!selectedCase) {
      setTimeline([]);
      setCaseDocs([]);
      return;
    }
    const unsubTimeline = subscribeCaseTimeline(selectedCase.id, setTimeline);
    const unsubDocs = subscribeCaseDocuments(selectedCase.id, setCaseDocs);
    return () => {
      unsubTimeline();
      unsubDocs();
    };
  }, [selectedCase?.id]);

  useEffect(() => {
    if (!selectedCase) return;
    const updated = cases.find((c) => c.id === selectedCase.id);
    if (updated) setSelectedCase(updated);
  }, [cases]);

  const loadRuralMaintenanceDemo = () => {
    setChannel(isUdcMode ? 'UDC-Kiosk' : 'Web');
    setDistrict('Rajshahi');
    setCategory('Family & Maintenance');
    setPriority('High');
    if (isUdcMode) setAssistedApplicantName('Amena Begum');
    setTitle('Unpaid Maintenance & Eviction Petition — Bagha, Rajshahi (Demo)');
    setSummary(
      'আমার নাম আমেনা বেগম, গ্রাম: বাঘা, জেলা: রাজশাহী। আমার স্বামী করিম মিয়া গত ৮ মাস ধরে আমার ও আমাদের ৫ বছরের সন্তানের কোনো ভরণপোষণ দিচ্ছেন না এবং আমাকে বাড়ি থেকে বের করে দিয়েছেন। আমার কাছে কাবিননামার একটি কপি আছে কিন্তু ইউনিয়ন পরিষদের আয় সনদ এখনো সংগ্রহ করা হয়নি।'
    );
  };

  const handleApplyVoiceTranscript = (payload: VoiceBridgeApplyPayload) => {
    setOriginalCitizenInput(payload.originalTranscript);
    setSummary(payload.editableText);
    setPendingAudioAttachment(payload.attachAudio ? payload.audioFile : null);
    setVoiceMetadata({
      detectedLanguage: payload.detectedLanguage,
      confidence: payload.confidence,
    });
    setAiReviewConfirmed(false);
    setSubmitError('');
  };

  const handleAiTriage = async () => {
    if (aiLoading) return;
    setAiError('');
    if (summary.trim().length < 10) {
      setAiError('Please enter at least 10 characters in the issue description first.');
      return;
    }
    const rawBeforeTriage = originalCitizenInput.trim() || summary.trim();
    if (!originalCitizenInput.trim()) {
      setOriginalCitizenInput(rawBeforeTriage);
    }
    setAiLoading(true);
    try {
      const parsed = await requestAiJson<BanglaIntakeResult>('/api/ai/bangla-intake', {
        body: { statement: summary, title, district, language: lang },
        fallbackError: 'AI triage failed.',
      });
      setAiResult(parsed);
      setAiReviewConfirmed(false);
      setAiSummaryEdit(parsed.summary || '');
      setIncidentDateEdit(parsed.incidentDate || '');
      setIncidentLocationEdit(parsed.incidentLocation || '');
      setAssistanceRequestedEdit(parsed.assistanceRequested || '');
      setPeopleInvolvedEdit(
        (parsed.relevantParties && parsed.relevantParties.length > 0
          ? parsed.relevantParties
          : parsed.extractedFacts?.names || []
        ).join(', ')
      );
      setImportantFactsEdit((parsed.extractedFacts?.keyFacts || []).join('\n'));
      if (CASE_CATEGORIES.includes(parsed.category)) {
        setCategory(parsed.category);
      }
      if (['Normal', 'High', 'Urgent'].includes(parsed.priority)) {
        setPriority(parsed.priority);
      }
      if (!title.trim() && parsed.suggestedTitle) {
        setTitle(parsed.suggestedTitle);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI triage service.');
    } finally {
      setAiLoading(false);
    }
  };

  const extractOcrIfSupported = async (file: File): Promise<DocumentOcrResult | null> => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      return null;
    }
    if (file.size > MAX_INLINE_OCR_BYTES) {
      throw new Error('File exceeds 3.2 MB inline OCR limit (uploaded to Storage without OCR).');
    }
    const base64Data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        resolve(str.includes(',') ? str.split(',')[1] : str);
      };
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.readAsDataURL(file);
    });

    return requestAiJson<DocumentOcrResult>('/api/ai/document-ocr', {
      body: {
        fileName: file.name,
        mimeType: file.type,
        base64Data,
        language: lang,
      },
      fallbackError: 'Document OCR failed.',
    });
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitNotice('');

    if (!canSubmitApplication) {
      setSubmitError(
        lang === 'bn'
          ? 'অননুমোদিত ভূমিকা: শুধুমাত্র নাগরিক বা ইউডিসি অ্যাকাউন্ট আবেদন জমা দিতে পারে।'
          : 'Unauthorized role: Only Citizen or UDC accounts can submit citizen legal-aid applications.'
      );
      return;
    }

    if (!consentConfirmed) {
      setSubmitError('Informed consent is required to register a legal aid application.');
      return;
    }
    if ((aiResult || voiceMetadata) && !aiReviewConfirmed) {
      setSubmitError(
        'Please review the VoiceBridge / AI-structured complaint fields and check the confirmation box before submitting.'
      );
      return;
    }
    if (isUdcMode && assistedApplicantName.trim().length < 2) {
      setSubmitError('Please enter the assisted citizen’s full name (min 2 characters).');
      return;
    }
    if (title.trim().length < FIELD_LIMITS.TITLE_MIN) {
      setSubmitError(`Title must be at least ${FIELD_LIMITS.TITLE_MIN} characters.`);
      return;
    }
    if (summary.trim().length < FIELD_LIMITS.SUMMARY_MIN) {
      setSubmitError(`Description must be at least ${FIELD_LIMITS.SUMMARY_MIN} characters.`);
      return;
    }

    setSubmitting(true);
    try {
      const applicantName = isUdcMode
        ? `${assistedApplicantName.trim()} (via UDC)`
        : profile.displayName;

      const preservedRaw = (
        originalCitizenInput ||
        aiResult?.preservedStatement ||
        summary
      )
        .trim()
        .slice(0, 2400);

      const finalNarrative = followUpAnswers.trim()
        ? `${summary.trim()}\n\nCitizen Follow-Up Answers: ${followUpAnswers.trim()}`.slice(
            0,
            FIELD_LIMITS.SUMMARY_MAX
          )
        : summary.trim();

      const editedParties = peopleInvolvedEdit
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);

      const editedFacts = importantFactsEdit
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 10);

      const confirmedAiAnalysis = aiResult
        ? {
            ...aiResult,
            category,
            priority,
            suggestedTitle: title.trim(),
            summary: (aiSummaryEdit.trim() || aiResult.summary).slice(0, 1400),
            incidentDate: incidentDateEdit.trim() || aiResult.incidentDate,
            incidentLocation: incidentLocationEdit.trim() || aiResult.incidentLocation,
            assistanceRequested: assistanceRequestedEdit.trim() || aiResult.assistanceRequested,
            relevantParties: editedParties.length > 0 ? editedParties : aiResult.relevantParties,
            extractedFacts: {
              ...aiResult.extractedFacts,
              keyFacts:
                editedFacts.length > 0 ? editedFacts : aiResult.extractedFacts?.keyFacts || [],
            },
            ...(followUpAnswers.trim()
              ? { citizenClarifications: followUpAnswers.trim().slice(0, 1000) }
              : {}),
            preservedStatement: preservedRaw,
            ...(voiceMetadata
              ? {
                  voiceLanguage: voiceMetadata.detectedLanguage,
                  voiceConfidence: voiceMetadata.confidence,
                }
              : {}),
          }
        : voiceMetadata
          ? {
              category,
              priority,
              riskLevel: 'Pending Officer Triage',
              suggestedTitle: title.trim(),
              summary: finalNarrative.slice(0, 1400),
              extractedFacts: {
                names: [],
                dates: [],
                locations: [],
                amounts: [],
                keyFacts: [],
              },
              relevantParties: [],
              missingInformation: [],
              missingDocuments: [],
              safetyAndAccessibilityConcerns: [],
              recommendedAction: 'Review citizen-edited VoiceBridge intake transcript.',
              confidence: voiceMetadata.confidence,
              uncertaintyNote:
                'Transcribed via VoiceBridge and reviewed by citizen; requires DLAO officer verification.',
              evidenceReferences: ['Citizen VoiceBridge audio intake'],
              preservedStatement: preservedRaw,
              voiceLanguage: voiceMetadata.detectedLanguage,
              voiceConfidence: voiceMetadata.confidence,
              advisoryLabel:
                'Citizen-reviewed VoiceBridge submission — original verbatim transcript preserved separately.',
              analyzedAt: new Date().toISOString(),
            }
          : undefined;

      const created = await submitLegalCase({
        applicantUid: user.uid,
        applicantName,
        ...(isUdcMode
          ? {
              filedByUid: user.uid,
              filedByName: profile.displayName,
              filedByRole: profile.role,
            }
          : {}),
        actorRole: profile.role,
        channel,
        district,
        category,
        priority,
        title,
        summary: finalNarrative,
        consentConfirmed,
        safeContactPreferred: safeContact,
        safeContactWindow: safeContact ? safeContactWindow : 'Standard contact',
        aiRiskLevel: confirmedAiAnalysis?.riskLevel,
        aiConfidence: confirmedAiAnalysis?.confidence,
        aiSummary: confirmedAiAnalysis?.summary,
        aiNextSteps: confirmedAiAnalysis?.recommendedAction,
        missingDocs: confirmedAiAnalysis?.missingDocuments,
        aiAnalysis: confirmedAiAnalysis,
      });

      const attachmentNotes: string[] = [];
      if (pendingAttachment) {
        let ocrResult: DocumentOcrResult | null = null;
        if (runOcrOnSubmit) {
          try {
            ocrResult = await extractOcrIfSupported(pendingAttachment);
          } catch (ocrErr) {
            attachmentNotes.push(
              `Document uploaded without OCR (${ocrErr instanceof Error ? ocrErr.message : 'OCR skipped'})`
            );
          }
        }
        try {
          await uploadCaseDocument({
            caseId: created.id,
            caseCode: created.caseCode,
            caseOwnerUid: user.uid,
            file: pendingAttachment,
            actorUid: user.uid,
            actorName: profile.displayName,
            actorRole: profile.role,
            ocrResult,
          });
          attachmentNotes.push('Supporting document uploaded to Firebase Storage');
        } catch (uploadErr) {
          attachmentNotes.push(
            `Document upload failed (${uploadErr instanceof Error ? uploadErr.message : 'Storage error'})`
          );
        }
      }

      if (pendingAudioAttachment) {
        try {
          await uploadCaseDocument({
            caseId: created.id,
            caseCode: created.caseCode,
            caseOwnerUid: user.uid,
            file: pendingAudioAttachment,
            documentTitle: `VoiceBridge Audio (${voiceMetadata?.detectedLanguage || 'Voice Intake'})`,
            actorUid: user.uid,
            actorName: profile.displayName,
            actorRole: profile.role,
          });
          attachmentNotes.push('Voice recording uploaded to Firebase Storage');
        } catch (audioErr) {
          attachmentNotes.push(
            `Voice audio upload skipped (${audioErr instanceof Error ? audioErr.message : 'Storage error'})`
          );
        }
      }

      const attachmentMsg =
        attachmentNotes.length > 0 ? ` ${attachmentNotes.join('. ')}.` : '';

      celebrateApplicationSubmit();
      setSubmitNotice(
        `Application registered! Unified Case ID: ${created.caseCode}. Queued for human DLAO officer review (never auto-rejected).${attachmentMsg}`
      );
      setTitle('');
      setSummary('');
      setAssistedApplicantName('');
      setPendingAttachment(null);
      setPendingAudioAttachment(null);
      setOriginalCitizenInput('');
      setVoiceMetadata(null);
      setAiResult(null);
      setAiReviewConfirmed(false);
      setAiSummaryEdit('');
      setIncidentDateEdit('');
      setIncidentLocationEdit('');
      setAssistanceRequestedEdit('');
      setPeopleInvolvedEdit('');
      setImportantFactsEdit('');
      setFollowUpAnswers('');
      setVoiceResetKey((k) => k + 1);
      onApplicationSubmitted?.();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDocumentOrNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || noteInput.trim().length < 2 || addingNote) return;
    setDocUploadError('');
    setAddingNote(true);
    try {
      await addCaseTimelineEvent({
        caseId: selectedCase.id,
        caseCode: selectedCase.caseCode,
        caseOwnerUid: selectedCase.applicantUid,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        eventType: docTitleInput.trim() ? 'Document' : 'Application',
        note: noteInput.trim(),
        documentTitle: docTitleInput.trim() || undefined,
      });
      setNoteInput('');
      setDocTitleInput('');
    } catch (err) {
      setDocUploadError(err instanceof Error ? err.message : 'Unable to post timeline update.');
    } finally {
      setAddingNote(false);
    }
  };

  const handlePendingAttachmentChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    setSubmitError('');
    if (!file) {
      setPendingAttachment(null);
      return;
    }
    const validation = await validateFileForCaseStorage(file, 'document');
    if (!validation.ok) {
      setSubmitError(validation.error);
      return;
    }
    const normalizedFile =
      file.type === validation.mimeType
        ? file
        : new File([file], file.name, { type: validation.mimeType });
    setPendingAttachment(normalizedFile);
  };

  const handleUploadCaseDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedCase || uploadingDoc) return;
    setDocUploadNotice('');
    setDocUploadError('');

    const validation = await validateFileForCaseStorage(file, 'document');
    if (!validation.ok) {
      setDocUploadError(validation.error);
      return;
    }
    const normalizedFile =
      file.type === validation.mimeType
        ? file
        : new File([file], file.name, { type: validation.mimeType });

    setUploadingDoc(true);
    try {
      let ocrResult: DocumentOcrResult | null = null;
      let ocrWarning = '';
      try {
        ocrResult = await extractOcrIfSupported(normalizedFile);
      } catch (ocrErr) {
        ocrWarning = ` (AI OCR unavailable: ${
          ocrErr instanceof Error ? ocrErr.message : 'OCR error'
        })`;
      }

      await uploadCaseDocument({
        caseId: selectedCase.id,
        caseCode: selectedCase.caseCode,
        caseOwnerUid: selectedCase.applicantUid,
        file: normalizedFile,
        documentTitle: docTitleInput.trim() || undefined,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        ocrResult,
      });
      setDocTitleInput('');
      setDocUploadNotice(
        `Uploaded "${normalizedFile.name}" to Firebase Storage and linked to ${selectedCase.caseCode}.${ocrWarning}`
      );
    } catch (err) {
      setDocUploadError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleOpenCaseDocument = async (record: CaseDocumentRecord) => {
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

  const handleSubmitFollowUpResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase || followUpText.trim().length < 3 || sendingFollowUp) return;
    setDocUploadError('');
    setSendingFollowUp(true);
    try {
      await submitCitizenFollowUp({
        caseItem: selectedCase,
        responseText: followUpText,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
      });
      setFollowUpText('');
      celebrateApplicationSubmit();
    } catch (err) {
      setDocUploadError(err instanceof Error ? err.message : 'Unable to send clarification.');
    } finally {
      setSendingFollowUp(false);
    }
  };

  const handleConfirmMediation = async (session: MediationSession) => {
    try {
      await updateMediationSession({
        session,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        updates: { citizenConfirmed: true },
      });
      celebrateResolution();
    } catch (err) {
      setDocUploadError(err instanceof Error ? err.message : 'Unable to acknowledge mediation.');
    }
  };

  const handleSeedDemo = async () => {
    if (seeding) return;
    setSubmitError('');
    setSeeding(true);
    try {
      await seedDemoDataset(user, profile);
      celebrateApplicationSubmit();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to load demo dataset.');
    } finally {
      setSeeding(false);
    }
  };

  const filteredCases = cases.filter((c) => {
    const matchesSearch =
      !searchId.trim() ||
      c.caseCode.toLowerCase().includes(searchId.toLowerCase()) ||
      c.title.toLowerCase().includes(searchId.toLowerCase()) ||
      c.district.toLowerCase().includes(searchId.toLowerCase());
    const matchesStatus = statusFilter === 'All' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-10 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#CBECE0] dark:border-[#164638] pb-5">
        <div className="flex items-center gap-3.5">
          <BangladeshCivicSeal className="w-11 h-11 shrink-0 hidden sm:flex" />
          <div>
            <p className="text-xs font-medium text-[#059669] dark:text-[#6EE7B7] mb-1">
              {isUdcMode
                ? 'UDC Entrepreneur Assisted Filing · Consent Confirmation · Unified Case ID'
                : 'One Citizen · One Unified Case ID · Bangla-First AI & Firebase Storage Intake'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0A2E23] dark:text-white tracking-tight">
              {isUdcMode ? 'UDC Entrepreneur Assisted Intake Desk' : t.navCitizen}
            </h2>
          </div>
        </div>
        {canSubmitApplication && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadRuralMaintenanceDemo}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#B45309] dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load Rural Demo (বাংলা)</span>
            </button>
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0A2E23] dark:text-slate-200 bg-white dark:bg-[#0B261E] border border-[#B5E2D1] dark:border-[#1D5242] hover:border-[#059669] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {seeding ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Database className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              )}
              <span>{t.loadDemoBtn} (Fictional)</span>
            </button>
          </div>
        )}
      </div>

      {/* Citizen Consultation Visual Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl overflow-hidden shadow-xs">
        <div className="lg:col-span-4 h-36 lg:h-auto min-h-[140px] bg-gradient-to-br from-[#064E3B] to-[#059669] flex items-center justify-center">
          <img
            src="/src/assets/images/citizen_aid_consultation_1797399440729.jpg"
            alt="Citizen consulting with legal aid advocate"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-8 p-5 sm:p-6 flex flex-col justify-center space-y-1.5">
          <p className="text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
            {isUdcMode
              ? 'Union Digital Centre Assisted Intake · Legal Aid Act 2000'
              : 'Free Government Legal Aid · National Helpline 16699'}
          </p>
          <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
            {isUdcMode
              ? 'Assist rural citizens to submit structured legal aid applications in Bangla with consent verification and instant Unified Case ID tracking.'
              : 'Apply confidentially in Bangla or English, upload supporting documents, and follow every DLAO review, panel lawyer assignment, and hearing milestone.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Application Form (Citizen / UDC only) */}
        {canSubmitApplication ? (
          <motion.form
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            onSubmit={handleSubmitApplication}
            className="lg:col-span-5 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 sm:p-7 space-y-5"
          >
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-[#0A2E23] dark:text-white">
              {isUdcMode ? 'Assisted Citizen Application (UDC)' : t.newApplication}
            </h3>
            <span className="text-xs font-mono text-[#547A6C] dark:text-emerald-200/70">
              {isUdcMode ? 'UDC Kiosk' : '16699 / Web'}
            </span>
          </div>

          {isUdcMode && (
            <div>
              <label className="block text-xs font-medium text-[#426357] dark:text-emerald-100/80 mb-1.5">
                Assisted Citizen Full Name
              </label>
              <input
                type="text"
                value={assistedApplicantName}
                onChange={(e) => setAssistedApplicantName(e.target.value)}
                maxLength={120}
                placeholder="e.g., Amena Begum (Assisted at Union Digital Centre)"
                className="w-full px-3.5 py-2 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
                required
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#426357] dark:text-emerald-100/80 mb-1.5">
                Intake Channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as IntakeChannel)}
                className="w-full px-3 py-2 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              >
                {INTAKE_CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#426357] dark:text-emerald-100/80 mb-1.5">
                District Legal Aid Office
              </label>
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              >
                {BD_DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#426357] dark:text-emerald-100/80 mb-1.5">
                Dispute Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CaseCategory)}
                className="w-full px-3 py-2 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              >
                {CASE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#426357] dark:text-emerald-100/80 mb-1.5">
                Urgency Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as CasePriority)}
                className="w-full px-3 py-2 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              >
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>

          <VoiceBridgePanel
            lang={lang}
            onApplyVoiceTranscript={handleApplyVoiceTranscript}
            resetTrigger={voiceResetKey}
          />

          <div>
            <label className="block text-xs font-medium text-[#426357] dark:text-emerald-100/80 mb-1.5">
              Case Title
            </label>
            <input
              type="text"
              value={title}
              maxLength={FIELD_LIMITS.TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Unpaid Maintenance & Protection Petition"
              className="w-full px-3.5 py-2 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              required
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[#426357] dark:text-emerald-100/80">
                Legal Complaint (Natural বাংলা or English)
              </label>
              <button
                type="button"
                onClick={handleAiTriage}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-400 hover:underline cursor-pointer disabled:opacity-50"
              >
                {aiLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{t.aiPreTriage}</span>
              </button>
            </div>
            <textarea
              rows={4}
              value={summary}
              maxLength={FIELD_LIMITS.SUMMARY_MAX}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="আপনার সমস্যার বিস্তারিত বাংলায় বা ইংরেজিতে লিখুন..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              required
            />
          </div>

          {aiError && (
            <div className="flex items-center justify-between gap-2 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-3">
              <span>{aiError}</span>
              <button
                type="button"
                onClick={handleAiTriage}
                className="inline-flex items-center gap-1 font-semibold underline shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Retry
              </button>
            </div>
          )}

          {aiResult && (
            <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#0A2E23] dark:text-white border-b border-[#CBECE0] dark:border-[#1D5242] pb-2">
                <span>AI Complaint Structuring — Citizen Review ({aiResult.confidence})</span>
                <span className="font-mono text-[#B45309] dark:text-amber-400">
                  Risk: {aiResult.riskLevel}
                </span>
              </div>

              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/80">
                Review and edit any extracted field below before confirming. Your original statement is preserved separately.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-100/80 mb-1">
                    Incident Date / Duration
                  </label>
                  <input
                    type="text"
                    value={incidentDateEdit}
                    onChange={(e) => setIncidentDateEdit(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-100/80 mb-1">
                    Incident Location
                  </label>
                  <input
                    type="text"
                    value={incidentLocationEdit}
                    onChange={(e) => setIncidentLocationEdit(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-100/80 mb-1">
                  People / Parties Involved (comma-separated)
                </label>
                <input
                  type="text"
                  value={peopleInvolvedEdit}
                  onChange={(e) => setPeopleInvolvedEdit(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-100/80 mb-1">
                  Structured Case Summary (Editable)
                </label>
                <textarea
                  rows={2}
                  value={aiSummaryEdit}
                  onChange={(e) => setAiSummaryEdit(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-100/80 mb-1">
                  Key Facts Extracted (1 per line, editable)
                </label>
                <textarea
                  rows={2}
                  value={importantFactsEdit}
                  onChange={(e) => setImportantFactsEdit(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-100/80 mb-1">
                  Legal Assistance Requested
                </label>
                <input
                  type="text"
                  value={assistanceRequestedEdit}
                  onChange={(e) => setAssistanceRequestedEdit(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>

              {(aiResult.missingInformation?.length > 0 || aiResult.missingDocuments?.length > 0) && (
                <div className="bg-white/80 dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5 space-y-1">
                  {aiResult.missingInformation?.length > 0 && (
                    <p className="text-[11px] text-[#426357] dark:text-emerald-100/80">
                      <strong>Missing Information:</strong> {aiResult.missingInformation.join(' · ')}
                    </p>
                  )}
                  {aiResult.missingDocuments?.length > 0 && (
                    <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/75">
                      <strong>Helpful Docs (Optional at Intake):</strong> {aiResult.missingDocuments.join(' · ')}
                    </p>
                  )}
                  <p className="text-[11px] text-[#059669] dark:text-[#6EE7B7]">
                    Note: Missing documents never block or reject your application.
                  </p>
                </div>
              )}

              {aiResult.followUpQuestions && aiResult.followUpQuestions.length > 0 && (
                <div className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5 space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#92400E] dark:text-amber-300">
                    Optional Follow-Up Questions to Clarify Your Case:
                  </p>
                  <ul className="list-disc list-inside text-[11px] text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                    {aiResult.followUpQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                  <textarea
                    rows={2}
                    value={followUpAnswers}
                    onChange={(e) => setFollowUpAnswers(e.target.value)}
                    placeholder="Optional: answer any of the questions above in Bangla or English..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-amber-200 dark:border-amber-700 rounded-lg dark:text-white"
                  />
                </div>
              )}

              <div className="bg-white/80 dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5">
                <p className="text-[11px] font-semibold text-[#0A2E23] dark:text-white mb-0.5">
                  Preserved Original Citizen Input (Kept Separately from AI Interpretation)
                </p>
                <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/80 whitespace-pre-wrap">
                  {originalCitizenInput || aiResult.preservedStatement || summary}
                </p>
              </div>
            </div>
          )}

          {/* Optional Initial Supporting Document Attachment (Firebase Storage + OCR) */}
          <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#0A2E23] dark:text-white">
                Attach Supporting Document (Optional)
              </span>
              {pendingAttachment && (
                <button
                  type="button"
                  onClick={() => setPendingAttachment(null)}
                  className="text-[11px] text-[#B91C1C] hover:underline cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
            <label className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-white dark:bg-[#0B261E] border border-dashed border-[#B5E2D1] dark:border-[#1D5242] rounded-lg cursor-pointer hover:border-[#059669]">
              <span className="truncate text-[#426357] dark:text-emerald-100/80">
                {pendingAttachment
                  ? `${pendingAttachment.name} (${Math.round(pendingAttachment.size / 1024)} KB)`
                  : 'Select PDF, JPG, PNG, or WebP (Max 15 MB Storage · 3.2 MB OCR)...'}
              </span>
              <Upload className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp"
                onChange={handlePendingAttachmentChange}
                className="hidden"
              />
            </label>
            {pendingAttachment && (
              <label className="flex items-center gap-2 text-[11px] text-[#426357] dark:text-emerald-200/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={runOcrOnSubmit}
                  onChange={(e) => setRunOcrOnSubmit(e.target.checked)}
                  className="accent-[#059669]"
                />
                <span>Run Gemini OCR text extraction alongside Firebase Storage upload</span>
              </label>
            )}
            {pendingAudioAttachment && (
              <div className="flex items-center justify-between gap-2 text-[11px] bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg px-2.5 py-1.5">
                <span className="truncate text-[#059669] dark:text-[#6EE7B7]">
                  Voice recording queued for Storage: {pendingAudioAttachment.name}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingAudioAttachment(null)}
                  className="text-[#B91C1C] hover:underline shrink-0 cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-1">
            {(aiResult || voiceMetadata) && (
              <label className="flex items-start gap-2.5 text-xs font-medium text-[#0A2E23] dark:text-emerald-100 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={aiReviewConfirmed}
                  onChange={(e) => setAiReviewConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#059669]"
                />
                <span>
                  I have reviewed and confirm these VoiceBridge / AI-structured complaint details reflect my actual statement before submission.
                </span>
              </label>
            )}
            <label className="flex items-start gap-2.5 text-xs text-[#426357] dark:text-emerald-100/80 cursor-pointer">
              <input
                type="checkbox"
                checked={safeContact}
                onChange={(e) => setSafeContact(e.target.checked)}
                className="mt-0.5 accent-[#059669]"
              />
              <span>{t.safeContactText}</span>
            </label>
            {safeContact && (
              <input
                type="text"
                value={safeContactWindow}
                onChange={(e) => setSafeContactWindow(e.target.value)}
                maxLength={120}
                placeholder="Safe contact hours / discreet note..."
                className="w-full px-3 py-1.5 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
              />
            )}
            <label className="flex items-start gap-2.5 text-xs text-[#426357] dark:text-emerald-100/80 cursor-pointer">
              <input
                type="checkbox"
                checked={consentConfirmed}
                onChange={(e) => setConsentConfirmed(e.target.checked)}
                className="mt-0.5 accent-[#059669]"
              />
              <span>{t.consentText}</span>
            </label>
          </div>

          {submitError && (
            <p className="text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-3">
              {submitError}
            </p>
          )}
          {submitNotice && (
            <p className="text-xs text-[#059669] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3 font-medium">
              {submitNotice}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || ((Boolean(aiResult) || Boolean(voiceMetadata)) && !aiReviewConfirmed)}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{t.submitApplication}</span>
          </button>
          </motion.form>
        ) : (
          <div className="lg:col-span-5 bg-white dark:bg-[#0B261E] border border-amber-300 dark:border-amber-800 rounded-2xl p-6 space-y-2">
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white">
              {lang === 'bn'
                ? 'শুধুমাত্র নাগরিক ও ইউডিসি অ্যাকাউন্টের জন্য'
                : 'Citizen & UDC Submission Restricted'}
            </h3>
            <p className="text-xs text-[#426357] dark:text-emerald-200/80 leading-relaxed">
              {lang === 'bn'
                ? 'এই অ্যাকাউন্ট থেকে নাগরিক আইনি সহায়তা আবেদন জমা দেওয়া অনুমোদিত নয়।'
                : 'Your current account role cannot submit citizen legal-aid applications.'}
            </p>
          </div>
        )}

        {/* Right: Live Cases, Storage Docs & Follow-Up Tracker */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-[#0A2E23] dark:text-white">
                {isUdcMode ? 'UDC Filed Applications' : t.myCases}{' '}
                <span className="font-mono tabular-nums text-sm text-[#547A6C] dark:text-emerald-200/70">
                  ({filteredCases.length})
                </span>
              </h3>

              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchId}
                  onChange={(e) => setSearchId(e.target.value)}
                  placeholder={t.caseTrackerPlaceholder}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E6F7F0] dark:bg-[#103228] rounded-lg">
              {[
                'All',
                'Submitted',
                'Under Review',
                'Info Requested',
                'Assigned',
                'Mediation',
                'Resolved',
              ].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                      : 'text-[#426357] dark:text-emerald-100/80 hover:text-[#0A2E23] dark:hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {filteredCases.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-[#CBECE0] dark:border-[#1D5242] rounded-xl">
                <FileText className="w-8 h-8 text-stone-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-[#0A2E23] dark:text-white">
                  No matching legal aid cases yet
                </p>
                <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 mt-1">
                  Submit an application on the left or click &quot;Load Rural Demo (বাংলা)&quot; to begin.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#CBECE0] dark:divide-[#164638]">
                {filteredCases.map((c) => {
                  const isSelected = selectedCase?.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCase(c)}
                      className={`w-full text-left py-4 px-3 rounded-lg transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#F3FBF7] dark:bg-[#103228]'
                          : 'hover:bg-[#ECFDF5] dark:hover:bg-[#103228]/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1">
                        <span className="font-mono tabular-nums text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
                          {c.caseCode}
                        </span>
                        <span className="text-xs font-medium text-[#0A2E23] dark:text-slate-200">
                          {c.status} · {c.priority}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-[#0A2E23] dark:text-white line-clamp-1">
                        {c.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#547A6C] dark:text-emerald-200/70 mt-1">
                        <span>{c.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{c.district}</span>
                        <span aria-hidden="true">·</span>
                        <span>{c.channel}</span>
                        {c.additionalInfoRequested && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#B45309] dark:text-amber-400 font-semibold">
                              Action Requested
                            </span>
                          </>
                        )}
                        {c.assignedLawyerName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#0A2E23] dark:text-emerald-300 font-medium">
                              {c.assignedLawyerName}
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selectedCase && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 sm:p-6 space-y-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CBECE0] dark:border-[#164638] pb-4">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    {selectedCase.caseCode} · {selectedCase.district}
                  </p>
                  <h4 className="text-lg font-bold text-[#0A2E23] dark:text-white mt-1 break-words">
                    {selectedCase.title}
                  </h4>
                  <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70 mt-0.5">
                    Safe Contact: {selectedCase.safeContactPreferred ? selectedCase.safeContactWindow || 'Enabled' : 'Standard'}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">Current Stage</p>
                  <p className="text-sm font-bold text-[#0A2E23] dark:text-white">
                    {selectedCase.status}
                  </p>
                  {selectedCase.humanDecision && (
                    <p className="text-[11px] text-[#059669] dark:text-[#6EE7B7]">
                      Officer Decision: {selectedCase.humanDecision}
                    </p>
                  )}
                </div>
              </div>

              <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
                {selectedCase.summary}
              </p>

              {(selectedCase.aiAnalysis?.preservedStatement ||
                selectedCase.aiAnalysis?.incidentDate ||
                selectedCase.aiAnalysis?.assistanceRequested) && (
                <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3.5 text-xs space-y-1.5">
                  <p className="font-semibold text-[#0A2E23] dark:text-white">
                    Confirmed Structured Details &amp; Preserved Input
                  </p>
                  {selectedCase.aiAnalysis.incidentDate && (
                    <p className="text-[#426357] dark:text-emerald-100/80">
                      <strong>Incident Date:</strong> {selectedCase.aiAnalysis.incidentDate}
                      {selectedCase.aiAnalysis.incidentLocation
                        ? ` · Location: ${selectedCase.aiAnalysis.incidentLocation}`
                        : ''}
                    </p>
                  )}
                  {selectedCase.aiAnalysis.assistanceRequested && (
                    <p className="text-[#426357] dark:text-emerald-100/80">
                      <strong>Assistance Requested:</strong>{' '}
                      {selectedCase.aiAnalysis.assistanceRequested}
                    </p>
                  )}
                  {selectedCase.aiAnalysis.preservedStatement && (
                    <p className="text-[#547A6C] dark:text-emerald-200/75 pt-1 border-t border-[#CBECE0] dark:border-[#1D5242]">
                      <strong>Preserved Original Statement:</strong>{' '}
                      {selectedCase.aiAnalysis.preservedStatement}
                    </p>
                  )}
                </div>
              )}

              {/* DLAO Follow-Up / Additional Information Request Banner (Beneficiary-Safe) */}
              {selectedCase.additionalInfoRequested && (
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-start gap-2 text-xs text-[#92400E] dark:text-amber-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">DLAO Requested Additional Information</p>
                      <p className="mt-0.5">{selectedCase.additionalInfoRequested}</p>
                    </div>
                  </div>
                  {selectedCase.citizenFollowUpResponse && (
                    <p className="text-xs text-[#059669] dark:text-emerald-300 bg-white/80 dark:bg-[#0B261E] p-2.5 rounded-lg">
                      Your Submitted Response: {selectedCase.citizenFollowUpResponse}
                    </p>
                  )}
                  <form onSubmit={handleSubmitFollowUpResponse} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={followUpText}
                      onChange={(e) => setFollowUpText(e.target.value)}
                      placeholder="Reply with clarification or missing details..."
                      className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#103228] border border-amber-300 dark:border-amber-700 rounded-lg dark:text-white"
                      required
                    />
                    <button
                      type="submit"
                      disabled={sendingFollowUp}
                      className="px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {sendingFollowUp ? 'Sending...' : 'Send Clarification'}
                    </button>
                  </form>
                </div>
              )}

              {/* Upload Supporting Document to Firebase Storage + Gemini OCR */}
              <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#0A2E23] dark:text-white">
                      Upload Supporting Evidence (PDF / JPG / PNG / WebP · Max 15 MB)
                    </p>
                    <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">
                      Documents are saved securely in Firebase Storage (inline Gemini OCR up to 3.2 MB) for DLAO &amp; Panel Lawyer review.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer whitespace-nowrap shrink-0">
                    {uploadingDoc ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingDoc ? 'Uploading...' : 'Upload Document'}</span>
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      onChange={handleUploadCaseDocument}
                      disabled={uploadingDoc}
                      className="hidden"
                    />
                  </label>
                </div>

                {docUploadNotice && (
                  <p className="text-[11px] text-[#059669] dark:text-[#6EE7B7] font-medium">
                    {docUploadNotice}
                  </p>
                )}
                {docUploadError && (
                  <p className="text-[11px] text-[#B91C1C] dark:text-rose-300 font-medium">
                    {docUploadError}
                  </p>
                )}

                {caseDocs.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[#CBECE0] dark:border-[#1D5242]">
                    <p className="text-[11px] font-semibold text-[#0A2E23] dark:text-white">
                      Uploaded Case Documents ({caseDocs.length})
                    </p>
                    {caseDocs.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-start justify-between gap-3 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#0A2E23] dark:text-white truncate">
                            {d.documentTitle}
                          </p>
                          <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70 break-all">
                            {d.fileName} · {Math.max(1, Math.round(d.sizeBytes / 1024))} KB
                            {d.ocrConfidence ? ` · OCR: ${d.ocrConfidence}` : ''}
                          </p>
                          {d.ocrSummary && (
                            <p className="text-[11px] text-[#426357] dark:text-emerald-100/80 mt-1">
                              {d.ocrSummary}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenCaseDocument(d)}
                          disabled={openingDocId === d.id}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7] hover:underline shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {openingDocId === d.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <ExternalLink className="w-3 h-3" />
                          )}
                          <span>{openingDocId === d.id ? 'Opening...' : 'View'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-stone-200 dark:bg-slate-700 shrink-0">
                    {!lawyerImgFailed ? (
                      <img
                        src="/src/assets/images/lawyer_advocate_portrait_1795179096367.jpg"
                        alt="Assigned panel advocate"
                        referrerPolicy="no-referrer"
                        onError={() => setLawyerImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <UserCheck className="w-5 h-5 text-stone-500" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">
                      Assigned Panel Advocate
                    </p>
                    <p className="text-sm font-semibold text-[#0A2E23] dark:text-white truncate">
                      {selectedCase.assignedLawyerName || 'Pending DLAO Assignment'}
                    </p>
                  </div>
                </div>

                <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 flex items-center gap-3.5">
                  <Calendar className="w-5 h-5 text-[#B45309] shrink-0" />
                  <div>
                    <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">
                      Next Hearing / Eligibility
                    </p>
                    <p className="text-sm font-semibold text-[#0A2E23] dark:text-white font-mono tabular-nums">
                      {selectedCase.nextHearingDate || 'To be scheduled'}
                    </p>
                    <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">
                      {selectedCase.eligibilityVerified
                        ? 'Eligibility Approved by Officer'
                        : 'Human Officer Review in Progress'}
                    </p>
                  </div>
                </div>
              </div>

              {mediations
                .filter((m) => m.caseId === selectedCase.id)
                .map((m) => (
                  <div
                    key={m.id}
                    className="bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
                        Digital Mediation Scheduled ({m.mode})
                      </p>
                      <p className="text-sm font-medium text-[#0A2E23] dark:text-white">
                        {m.scheduledAt} · Mediator: {m.mediatorName}
                      </p>
                    </div>
                    {!m.citizenConfirmed ? (
                      <button
                        type="button"
                        onClick={() => handleConfirmMediation(m)}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg whitespace-nowrap cursor-pointer"
                      >
                        Acknowledge Attendance
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
                        <CheckCircle2 className="w-4 h-4" /> Attendance Acknowledged
                      </span>
                    )}
                  </div>
                ))}

              <CaseAiSupportPanel
                lang={lang}
                selectedCase={selectedCase}
                roleLabel={profile.role}
                compact
              />

              <div className="border-t border-[#CBECE0] dark:border-[#164638] pt-4 space-y-4">
                <p className="text-xs font-semibold text-[#0A2E23] dark:text-white flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#059669]" />
                  <span>Real-Time Case Timeline ({timeline.length})</span>
                </p>

                <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                  {timeline.map((ev) => (
                    <div
                      key={ev.id}
                      className="text-xs border-b border-[#E0F3EB] dark:border-[#164638] pb-2.5"
                    >
                      <div className="flex items-center justify-between text-[#547A6C] dark:text-emerald-200/70 mb-0.5">
                        <span className="font-semibold text-[#0A2E23] dark:text-slate-200">
                          {ev.eventType} · {ev.actorName} ({ev.actorRole})
                        </span>
                      </div>
                      {ev.documentTitle && (
                        <p className="font-mono text-[11px] text-[#059669] dark:text-[#6EE7B7] mb-0.5">
                          Attachment Ref: {ev.documentTitle}
                        </p>
                      )}
                      <p className="text-[#426357] dark:text-emerald-100/80 leading-relaxed">{ev.note}</p>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddDocumentOrNote} className="space-y-2.5 pt-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={docTitleInput}
                      maxLength={160}
                      onChange={(e) => setDocTitleInput(e.target.value)}
                      placeholder="Document Title (optional, e.g. NID / Kabinnama)"
                      className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
                    />
                    <input
                      type="text"
                      value={noteInput}
                      maxLength={FIELD_LIMITS.NOTE_MAX}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Add beneficiary update or question..."
                      className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={addingNote}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>{addingNote ? 'Posting...' : 'Post Beneficiary Update'}</span>
                  </button>
                </form>
              </div>
            </motion.div>
          )}
        </div>
      </div>

      <DocumentPreviewModal preview={docPreview} onClose={() => setDocPreview(null)} />
    </div>
  );
};
