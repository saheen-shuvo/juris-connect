import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileText,
  ListChecks,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { requestAiJson } from '../lib/aiClient';
import { COPY, type Lang } from '../lib/i18n';
import {
  BD_DISTRICTS,
  type AiCaseAnalysis,
  type CaseDocumentRecord,
  type CaseFollowUpTask,
  type CasePriority,
  type CaseStatus,
  type CaseTimelineEvent,
  type HumanDecisionStatus,
  type InternalCaseNote,
  type InternalNoteType,
  type LegalCase,
  type OfficerCopilotResult,
  type UserProfile,
} from '../types/legalbd';
import {
  addCaseTimelineEvent,
  addInternalCaseNote,
  createCaseTask,
  createInterDistrictReferral,
  fetchAuthorizedCaseDocumentBlob,
  subscribeCaseDocuments,
  subscribeCaseTasks,
  subscribeCaseTimeline,
  subscribeInternalCaseNotes,
  updateCaseTaskStatus,
  updateCaseWorkflow,
} from '../lib/caseService';
import { celebrateResolution } from '../lib/confetti';
import { CaseAiSupportPanel } from './CaseAiSupportPanel';
import {
  DocumentPreviewModal,
  type ActiveDocumentPreview,
} from './DocumentPreviewModal';
import { NlasoInstitutionalSeal } from './OfficialEmblems';

interface DlaoDeskProps {
  lang: Lang;
  user: User;
  profile: UserProfile;
  cases: LegalCase[];
  staffRoster: UserProfile[];
  isAdminUser: boolean;
}

export const DlaoDesk: React.FC<DlaoDeskProps> = ({
  lang,
  user,
  profile,
  cases,
  staffRoster,
  isAdminUser,
}) => {
  const t = COPY[lang];
  const [search, setSearch] = useState('');
  const [districtFilter, setDistrictFilter] = useState<string>('All');
  const [priorityFilter, setPriorityFilter] = useState<string>('All');
  const [selected, setSelected] = useState<LegalCase | null>(cases[0] || null);

  const [timeline, setTimeline] = useState<CaseTimelineEvent[]>([]);
  const [caseDocs, setCaseDocs] = useState<CaseDocumentRecord[]>([]);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [docAccessError, setDocAccessError] = useState('');
  const [docPreview, setDocPreview] = useState<ActiveDocumentPreview | null>(null);
  const [internalNotes, setInternalNotes] = useState<InternalCaseNote[]>([]);
  const [tasks, setTasks] = useState<CaseFollowUpTask[]>([]);

  const [lawyerUid, setLawyerUid] = useState('');
  const [lawyerName, setLawyerName] = useState('');
  const [hearingDate, setHearingDate] = useState('');
  const [newStatus, setNewStatus] = useState<CaseStatus>('Under Review');
  const [newPriority, setNewPriority] = useState<CasePriority>('Normal');
  const [humanDecision, setHumanDecision] = useState<HumanDecisionStatus>('Approved');
  const [overrideAi, setOverrideAi] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [infoRequestDraft, setInfoRequestDraft] = useState('');
  const [officerNote, setOfficerNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [workflowMsg, setWorkflowMsg] = useState('');
  const [workflowErr, setWorkflowErr] = useState('');

  const [internalNoteType, setInternalNoteType] = useState<InternalNoteType>(
    profile.role === 'lawyer' ? 'lawyer_note' : 'officer_note'
  );
  const [internalNoteText, setInternalNoteText] = useState('');
  const [savingInternal, setSavingInternal] = useState(false);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState('2026-12-01');
  const [taskAssignee, setTaskAssignee] = useState(profile.displayName);
  const [savingTask, setSavingTask] = useState(false);

  const [referDistrict, setReferDistrict] = useState<string>('Sylhet');
  const [referReason, setReferReason] = useState('');
  const [referring, setReferring] = useState(false);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');

  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotError, setCopilotError] = useState('');
  const [copilotResult, setCopilotResult] = useState<OfficerCopilotResult | null>(null);
  const [copilotQuestionsDraft, setCopilotQuestionsDraft] = useState('');
  const [copilotNotesDraft, setCopilotNotesDraft] = useState('');
  const [copilotNotice, setCopilotNotice] = useState('');

  const selectedIdRef = useRef<string | null>(selected?.id || null);
  selectedIdRef.current = selected?.id || null;

  const isDlaoOrAdmin =
    isAdminUser || profile.role === 'dlao' || profile.role === 'chairman';
  const isLawyer = profile.role === 'lawyer';
  const isCaseSupport = profile.role === 'case_support';
  const canReadConfidential = isDlaoOrAdmin || isLawyer || isCaseSupport;
  const canManageDecision = isDlaoOrAdmin || isCaseSupport;

  useEffect(() => {
    if (!selected && cases.length > 0) {
      setSelected(cases[0]);
    } else if (selected) {
      const fresh = cases.find((c) => c.id === selected.id);
      if (fresh) setSelected(fresh);
    }
  }, [cases]);

  useEffect(() => {
    if (!selected) {
      setTimeline([]);
      setCaseDocs([]);
      setInternalNotes([]);
      setTasks([]);
      return;
    }
    setNewStatus(selected.status);
    setNewPriority(selected.priority);
    setHearingDate(selected.nextHearingDate || '');
    setLawyerUid(selected.assignedLawyerUid || '');
    setLawyerName(selected.assignedLawyerName || '');
    setHumanDecision(selected.humanDecision || 'Approved');
    setOverrideAi(Boolean(selected.aiDecisionOverride));
    setOverrideReason(selected.aiOverrideReason || '');
    setInfoRequestDraft(selected.additionalInfoRequested || '');
    setAiError('');
    setCopilotResult(null);
    setCopilotError('');
    setCopilotQuestionsDraft('');
    setCopilotNotesDraft('');
    setCopilotNotice('');
    setWorkflowMsg('');
    setWorkflowErr('');

    const unsubs: Array<() => void> = [];
    unsubs.push(subscribeCaseTimeline(selected.id, setTimeline));
    unsubs.push(subscribeCaseDocuments(selected.id, setCaseDocs));
    if (canReadConfidential) {
      unsubs.push(subscribeInternalCaseNotes(selected.id, setInternalNotes));
      unsubs.push(subscribeCaseTasks(selected.id, setTasks));
    }
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [selected?.id, canReadConfidential]);

  const lawyers = staffRoster.filter((s) => s.role === 'lawyer');

  const filtered = cases.filter((c) => {
    const q = search.trim().toLowerCase();
    const matchSearch =
      !q ||
      c.caseCode.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.applicantName.toLowerCase().includes(q);
    const matchDist = districtFilter === 'All' || c.district === districtFilter;
    const matchPrio = priorityFilter === 'All' || c.priority === priorityFilter;
    return matchSearch && matchDist && matchPrio;
  });

  const handleExportCsv = () => {
    const headers = [
      'Case ID',
      'District',
      'Category',
      'Priority',
      'Status',
      'Decision',
      'Applicant',
      'Assigned Lawyer',
      'Channel',
    ];
    const rows = filtered.map((c) => [
      c.caseCode,
      c.district,
      c.category,
      c.priority,
      c.status,
      c.humanDecision || 'Pending',
      c.applicantName,
      c.assignedLawyerName || 'Unassigned',
      c.channel,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jurisconnect-cases-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAssignAndApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setWorkflowErr('');
    setWorkflowMsg('');

    if (overrideAi && overrideReason.trim().length < 5) {
      setWorkflowErr('Please record a clear reason (min 5 characters) when overriding AI suggestions.');
      return;
    }

    setSaving(true);
    try {
      const chosenLawyer = lawyers.find((l) => l.uid === lawyerUid);
      const resolvedLawyerName =
        chosenLawyer?.displayName || lawyerName.trim() || selected.assignedLawyerName || '';
      const resolvedLawyerUid = chosenLawyer?.uid || lawyerUid.trim() || selected.assignedLawyerUid || '';

      const effectiveStatus: CaseStatus =
        humanDecision === 'Additional Info Requested'
          ? 'Info Requested'
          : resolvedLawyerUid && newStatus === 'Submitted'
            ? 'Assigned'
            : newStatus;

      const isApproved = humanDecision === 'Approved' || Boolean(resolvedLawyerUid);

      await updateCaseWorkflow({
        caseItem: selected,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        updates: {
          eligibilityVerified: isApproved,
          status: effectiveStatus,
          priority: newPriority,
          humanDecision,
          humanDecisionBy: profile.displayName,
          humanDecisionAt: new Date().toISOString(),
          aiDecisionOverride: overrideAi,
          ...(overrideAi ? { aiOverrideReason: overrideReason.trim() } : {}),
          ...(infoRequestDraft.trim() ? { additionalInfoRequested: infoRequestDraft.trim() } : {}),
          ...(resolvedLawyerUid ? { assignedLawyerUid: resolvedLawyerUid } : {}),
          ...(resolvedLawyerName ? { assignedLawyerName: resolvedLawyerName } : {}),
          ...(hearingDate ? { nextHearingDate: hearingDate } : {}),
        },
        eventType: effectiveStatus === 'Resolved' ? 'Resolution' : 'Assignment',
        timelineNote:
          officerNote.trim() ||
          `Human decision: ${humanDecision} (${effectiveStatus})${
            resolvedLawyerName ? `; assigned Panel Lawyer: ${resolvedLawyerName}` : ''
          }${infoRequestDraft.trim() ? `; info requested from citizen` : ''}.`,
      });
      if (effectiveStatus === 'Assigned' || effectiveStatus === 'Resolved') {
        celebrateResolution();
      }
      setOfficerNote('');
      setWorkflowMsg(`Saved human decision & workflow updates for ${selected.caseCode}.`);
    } catch (err) {
      setWorkflowErr(err instanceof Error ? err.message : 'Failed to update case workflow.');
    } finally {
      setSaving(false);
    }
  };

  const handleLawyerUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setWorkflowErr('');
    setWorkflowMsg('');
    try {
      await updateCaseWorkflow({
        caseItem: selected,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        updates: {
          status: newStatus,
          ...(hearingDate ? { nextHearingDate: hearingDate } : {}),
        },
        eventType: 'Hearing',
        timelineNote:
          officerNote.trim() ||
          `Panel Lawyer updated status to ${newStatus}${hearingDate ? ` (Hearing: ${hearingDate})` : ''}.`,
      });
      setOfficerNote('');
      setWorkflowMsg(`Panel Lawyer update logged for ${selected.caseCode}.`);
    } catch (err) {
      setWorkflowErr(err instanceof Error ? err.message : 'Failed to update case.');
    } finally {
      setSaving(false);
    }
  };

  const handleProgressReport = async () => {
    if (!selected || officerNote.trim().length < 3 || saving) return;
    setWorkflowErr('');
    setWorkflowMsg('');
    setSaving(true);
    try {
      await addCaseTimelineEvent({
        caseId: selected.id,
        caseCode: selected.caseCode,
        caseOwnerUid: selected.applicantUid,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        eventType: 'Hearing',
        note: officerNote.trim(),
      });
      setOfficerNote('');
      setWorkflowMsg('Added public timeline progress note.');
    } catch (err) {
      setWorkflowErr(err instanceof Error ? err.message : 'Unable to post timeline update.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddInternalNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || internalNoteText.trim().length < 2 || savingInternal) return;
    setWorkflowErr('');
    setSavingInternal(true);
    try {
      await addInternalCaseNote({
        caseId: selected.id,
        caseCode: selected.caseCode,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        noteType: internalNoteType,
        content: internalNoteText.trim(),
      });
      setInternalNoteText('');
    } catch (err) {
      setWorkflowErr(err instanceof Error ? err.message : 'Unable to save confidential note.');
    } finally {
      setSavingInternal(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || taskTitle.trim().length < 2 || savingTask) return;
    setWorkflowErr('');
    setSavingTask(true);
    try {
      await createCaseTask({
        caseId: selected.id,
        caseCode: selected.caseCode,
        title: taskTitle.trim(),
        assignedToName: taskAssignee.trim() || profile.displayName,
        dueDate: taskDue,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
      });
      setTaskTitle('');
    } catch (err) {
      setWorkflowErr(err instanceof Error ? err.message : 'Unable to create follow-up task.');
    } finally {
      setSavingTask(false);
    }
  };

  const handleReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || referReason.trim().length < 4 || referring) return;
    setWorkflowErr('');
    setReferring(true);
    try {
      await createInterDistrictReferral({
        caseItem: selected,
        toDistrict: referDistrict,
        reason: referReason.trim(),
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
      });
      setReferReason('');
    } catch (err) {
      setWorkflowErr(err instanceof Error ? err.message : 'Unable to initiate inter-district referral.');
    } finally {
      setReferring(false);
    }
  };

  const handleOfficerAiReview = async () => {
    if (!selected || aiLoading) return;
    const targetCase = selected;
    const targetCaseId = selected.id;
    setAiLoading(true);
    setAiError('');
    try {
      const documentSnippets = caseDocs
        .map((d) =>
          [d.documentTitle, d.ocrSummary, d.ocrExtractedText]
            .filter(Boolean)
            .join(' — ')
        )
        .filter((s) => s.trim().length > 0);

      const analysis = await requestAiJson<AiCaseAnalysis>('/api/ai/case-analysis', {
        body: {
          caseId: targetCase.id,
          statement: targetCase.summary,
          title: targetCase.title,
          district: targetCase.district,
          language: lang,
          documentSnippets,
        },
        fallbackError: 'AI case analysis failed.',
      });
      if (canManageDecision) {
        await updateCaseWorkflow({
          caseItem: targetCase,
          actorUid: user.uid,
          actorName: profile.displayName,
          actorRole: profile.role,
          updates: {
            aiRiskLevel: analysis.riskLevel,
            aiConfidence: analysis.confidence,
            aiSummary: analysis.summary,
            aiNextSteps: analysis.recommendedAction,
            missingDocs: analysis.missingDocuments,
            aiAnalysis: analysis,
          },
          eventType: 'Verification',
          timelineNote: `Officer ran structured Gemini Case Analysis (${analysis.confidence} confidence). Advisory only — awaiting human decision.`,
        });
      }
    } catch (err) {
      if (selectedIdRef.current === targetCaseId) {
        setAiError(err instanceof Error ? err.message : 'Unable to complete Gemini Case Analysis.');
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleRunOfficerCopilot = async () => {
    if (!selected || copilotLoading) return;
    const targetCase = selected;
    const targetCaseId = selected.id;
    setCopilotLoading(true);
    setCopilotError('');
    setCopilotNotice('');
    try {
      const documentSnippets = caseDocs
        .map((d) =>
          [d.documentTitle, d.ocrSummary, d.ocrExtractedText]
            .filter(Boolean)
            .join(' — ')
        )
        .filter((s) => s.trim().length > 0);

      const parsed = await requestAiJson<OfficerCopilotResult>('/api/ai/officer-copilot', {
        body: {
          caseId: targetCase.id,
          caseCode: targetCase.caseCode,
          title: targetCase.title,
          category: targetCase.category,
          district: targetCase.district,
          summary: targetCase.summary,
          citizenFollowUpResponse: targetCase.citizenFollowUpResponse,
          documentSnippets,
          language: lang,
        },
        fallbackError: 'Officer Copilot failed.',
      });

      if (selectedIdRef.current !== targetCaseId) {
        return;
      }
      setCopilotResult(parsed);
      setCopilotQuestionsDraft(parsed.draftQuestionsForCitizen || '');
      setCopilotNotesDraft(parsed.preliminaryAssistanceNotes || '');
    } catch (err) {
      if (selectedIdRef.current === targetCaseId) {
        setCopilotError(err instanceof Error ? err.message : 'Unable to reach Officer Copilot.');
      }
    } finally {
      setCopilotLoading(false);
    }
  };

  const analysis = selected?.aiAnalysis;

  const deskHeading = isLawyer
    ? 'Panel Lawyer Assigned Case Desk'
    : isCaseSupport
      ? 'Case Support Register & Coordination Desk'
      : t.dlaoDeskTitle;

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#CBECE0] dark:border-[#164638] pb-5">
        <div className="flex items-center gap-3.5">
          <NlasoInstitutionalSeal className="w-11 h-11 shrink-0 hidden sm:flex" />
          <div>
            <p className="text-xs font-medium text-[#059669] dark:text-[#6EE7B7] mb-1">
              {isLawyer
                ? 'Assigned Cases Only · Evidence Viewer · Confidential Legal Notes · Deadlines'
                : isCaseSupport
                  ? 'Case Register · Status Tracking · Follow-Up Tasks · CSV Reporting'
                  : 'Human-Supervised AI Intelligence · Eligibility · Lawyer Assignment · Inter-District Transfer'}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0A2E23] dark:text-white tracking-tight">
              {deskHeading}
            </h2>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-[#426357] dark:text-emerald-100/80">
          <span>Total: {cases.length}</span>
          <span aria-hidden="true">·</span>
          <span>Urgent: {cases.filter((c) => c.priority === 'Urgent').length}</span>
          <span aria-hidden="true">·</span>
          <span>Resolved: {cases.filter((c) => c.status === 'Resolved').length}</span>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 font-sans text-xs font-semibold text-[#0A2E23] dark:text-white bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] hover:border-[#059669] rounded-lg cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#059669]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Institutional Context Strip with Real Dhaka Legal Aid Office Photo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl overflow-hidden shadow-xs">
        <div className="lg:col-span-4 h-36 lg:h-auto min-h-[140px] bg-gradient-to-br from-[#064E3B] to-[#059669] flex items-center justify-center relative">
          <img
            src="/src/assets/images/hero_legal_aid_dhaka_1795179094861.jpg"
            alt="District Legal Aid Office in Bangladesh"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-8 p-5 sm:p-6 flex flex-col justify-center space-y-1.5">
          <p className="text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
            {profile.district} District Legal Aid Office · {isLawyer ? 'Panel Advocate Chamber' : 'DLAO Operations Desk'}
          </p>
          <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
            {isLawyer
              ? 'Review assigned client evidence, record confidential legal strategy notes, and coordinate hearing dates under Bangladesh Bar Council standards.'
              : 'Verify citizen eligibility under the Legal Aid Services Act 2000, assign Bar Council panel advocates, and manage inter-district referrals.'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-4">
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Case ID, applicant, or title..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
          />
        </div>
        <select
          value={districtFilter}
          onChange={(e) => setDistrictFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
        >
          <option value="All">All Districts (64 Offices)</option>
          {BD_DISTRICTS.map((d) => (
            <option key={d} value={d}>
              {d} District
            </option>
          ))}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
        >
          <option value="All">All Priorities</option>
          <option value="Urgent">Urgent Priority</option>
          <option value="High">High Priority</option>
          <option value="Normal">Normal Priority</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Queue */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl divide-y divide-[#CBECE0] dark:divide-[#164638] max-h-[780px] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#547A6C] dark:text-emerald-200/70">
              {isLawyer
                ? 'No cases are currently assigned to your Panel Lawyer account.'
                : 'No cases match the current filters.'}
            </div>
          ) : (
            filtered.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelected(c)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  selected?.id === c.id
                    ? 'bg-[#F3FBF7] dark:bg-[#103228]'
                    : 'hover:bg-[#ECFDF5] dark:hover:bg-[#103228]/70'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-mono tabular-nums font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    {c.caseCode}
                  </span>
                  <span
                    className={`font-medium ${
                      c.priority === 'Urgent'
                        ? 'text-[#DC2626] dark:text-rose-400'
                        : 'text-[#426357] dark:text-emerald-100/80'
                    }`}
                  >
                    {c.priority} · {c.status}
                  </span>
                </div>
                <p className="text-sm font-semibold text-[#0A2E23] dark:text-white line-clamp-1">
                  {c.title}
                </p>
                <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 mt-1">
                  {c.applicantName} · {c.district} · {c.channel}
                  {c.attachedDocCount ? ` · ${c.attachedDocCount} doc(s)` : ''}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Right Detail Workspace */}
        <div className="lg:col-span-7 space-y-6 min-w-0">
          {selected ? (
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 sm:p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#CBECE0] dark:border-[#164638] pb-4">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    {selected.caseCode} · {selected.category}
                  </p>
                  <h3 className="text-lg sm:text-xl font-bold text-[#0A2E23] dark:text-white mt-1 break-words">
                    {selected.title}
                  </h3>
                  <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 mt-1 break-words">
                    Applicant: {selected.applicantName} · District: {selected.district}
                    {selected.transferredFromDistrict
                      ? ` (Transferred from ${selected.transferredFromDistrict})`
                      : ''}
                    {selected.assignedLawyerName ? ` · Advocate: ${selected.assignedLawyerName}` : ''}
                  </p>
                </div>

                {canManageDecision && (
                  <button
                    type="button"
                    onClick={handleOfficerAiReview}
                    disabled={aiLoading}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#B45309] dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 border border-amber-200 dark:border-amber-800 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {aiLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{aiLoading ? 'Analyzing...' : 'Run Case Analysis (Gemini)'}</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#0A2E23] dark:text-white">
                  Citizen Complaint Narrative
                </p>
                <p className="text-sm text-[#2B4E42] dark:text-emerald-100/90 leading-relaxed">
                  {selected.summary}
                </p>
                {selected.citizenFollowUpResponse && (
                  <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3 text-xs">
                    <span className="font-semibold text-[#059669] dark:text-[#6EE7B7] block">
                      Applicant Follow-Up Clarification:
                    </span>
                    <span className="text-[#0A2E23] dark:text-emerald-100">
                      {selected.citizenFollowUpResponse}
                    </span>
                  </div>
                )}
              </div>

              {/* Uploaded Case Documents Viewer (Firebase Storage + OCR) */}
              <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#0A2E23] dark:text-white flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span>Uploaded Evidence &amp; Documents ({caseDocs.length})</span>
                </p>
                {docAccessError && (
                  <p className="text-[11px] text-[#B91C1C] dark:text-rose-300 font-medium">
                    {docAccessError}
                  </p>
                )}
                {caseDocs.length === 0 ? (
                  <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">
                    No files uploaded yet. You may still proceed with review or request additional documents below.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {caseDocs.map((d) => (
                      <div
                        key={d.id}
                        className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#0A2E23] dark:text-white break-all">
                            {d.documentTitle} ({d.fileName})
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              if (openingDocId) return;
                              setDocAccessError('');
                              setOpeningDocId(d.id);
                              try {
                                const { blob, mimeType } = await fetchAuthorizedCaseDocumentBlob(d);
                                setDocPreview({ record: d, blob, mimeType });
                              } catch (err) {
                                setDocAccessError(
                                  err instanceof Error ? err.message : 'Unable to open document.'
                                );
                              } finally {
                                setOpeningDocId(null);
                              }
                            }}
                            disabled={openingDocId === d.id}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7] hover:underline shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            {openingDocId === d.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <ExternalLink className="w-3 h-3" />
                            )}
                            <span>{openingDocId === d.id ? 'Opening...' : 'Open File'}</span>
                          </button>
                        </div>
                        {d.ocrSummary && (
                          <p className="text-[11px] text-[#426357] dark:text-emerald-100/80">
                            OCR Summary ({d.ocrConfidence || 'Extracted'}): {d.ocrSummary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {aiError && (
                <div className="flex items-center justify-between gap-3 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3">
                  <span>{aiError}</span>
                  <button
                    type="button"
                    onClick={handleOfficerAiReview}
                    className="inline-flex items-center gap-1 font-semibold underline shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Retry Analysis
                  </button>
                </div>
              )}

              {/* 10-Field Explainable Gemini Case Intelligence */}
              {(analysis || selected.aiSummary) && (
                <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-[#0A2E23] dark:text-white border-b border-[#CBECE0] dark:border-[#1D5242] pb-2">
                    <span className="flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-[#B45309]" />
                      Advisory Gemini Case Intelligence (Human Decision Required)
                    </span>
                    <span className="font-mono text-[#B45309] dark:text-amber-400">
                      Risk: {analysis?.riskLevel || selected.aiRiskLevel || 'Moderate'} · Confidence:{' '}
                      {analysis?.confidence || selected.aiConfidence || 'Moderate'}
                    </span>
                  </div>

                  <p className="text-[#2B4E42] dark:text-emerald-100/90 leading-relaxed">
                    <strong>Applicant Allegation Summary (Unverified):</strong>{' '}
                    {analysis?.summary || selected.aiSummary}
                  </p>

                  {analysis && (
                    <>
                      {(analysis.incidentDate || analysis.incidentLocation || analysis.assistanceRequested) && (
                        <div className="bg-white/70 dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5 space-y-1">
                          {(analysis.incidentDate || analysis.incidentLocation) && (
                            <p className="text-[#426357] dark:text-emerald-100/80">
                              <strong>Reported Date/Location:</strong> {analysis.incidentDate || 'Not specified'} ·{' '}
                              {analysis.incidentLocation || 'Not specified'}
                            </p>
                          )}
                          {analysis.assistanceRequested && (
                            <p className="text-[#426357] dark:text-emerald-100/80">
                              <strong>Relief / Assistance Sought:</strong> {analysis.assistanceRequested}
                            </p>
                          )}
                        </div>
                      )}

                      {analysis.preservedStatement && (
                        <div className="bg-white/70 dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5">
                          <p className="font-semibold text-[#0A2E23] dark:text-white mb-0.5">
                            Preserved Original Citizen Input (Before AI Structuring)
                          </p>
                          <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/80 whitespace-pre-wrap">
                            {analysis.preservedStatement}
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <div>
                          <p className="font-semibold text-[#0A2E23] dark:text-white">
                            Relevant Parties &amp; Dates (Alleged)
                          </p>
                          <p className="text-[#426357] dark:text-emerald-100/80">
                            Parties: {analysis.relevantParties?.join(', ') || analysis.extractedFacts?.names?.join(', ') || 'See complaint'}
                          </p>
                          <p className="text-[#426357] dark:text-emerald-100/80">
                            Dates/Amounts:{' '}
                            {[...(analysis.extractedFacts?.dates || []), ...(analysis.extractedFacts?.amounts || [])].join(' · ') || 'None specified'}
                          </p>
                        </div>
                        <div>
                          <p className="font-semibold text-[#0A2E23] dark:text-white">
                            Citizen Alleged Facts (Needs Verification)
                          </p>
                          <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80">
                            {(analysis.extractedFacts?.keyFacts || []).slice(0, 4).map((f, i) => (
                              <li key={i}>{f}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <p className="font-semibold text-[#0A2E23] dark:text-white">
                            Missing Info &amp; Required Docs
                          </p>
                          <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80">
                            {[...(analysis.missingInformation || []), ...(analysis.missingDocuments || [])]
                              .slice(0, 5)
                              .map((m, i) => (
                                <li key={i}>{m}</li>
                              ))}
                          </ul>
                        </div>
                        <div>
                          <p className="font-semibold text-[#B45309] dark:text-amber-300">
                            Safety &amp; Accessibility Concerns
                          </p>
                          <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80">
                            {(analysis.safetyAndAccessibilityConcerns || ['None flagged']).map((s, i) => (
                              <li key={i}>{s}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="bg-white/70 dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5 space-y-1">
                        <p className="font-semibold text-[#0A2E23] dark:text-white">
                          Document-Backed Traceability vs. Uncertainties
                        </p>
                        <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/80">
                          Attached Evidence Files: {caseDocs.length > 0 ? `${caseDocs.length} uploaded document(s)` : '0 uploaded — all statements above remain unverified citizen allegations.'}
                        </p>
                        {analysis.evidenceReferences?.length > 0 && (
                          <ul className="list-disc list-inside text-[#547A6C] dark:text-emerald-200/80">
                            {analysis.evidenceReferences.map((ref, i) => (
                              <li key={i}>{ref}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <p className="text-[#547A6C] dark:text-emerald-200/70">
                        <strong>Uncertainty Note:</strong> {analysis.uncertaintyNote}
                      </p>
                    </>
                  )}

                  {(analysis?.recommendedAction || selected.aiNextSteps) && (
                    <p className="text-[#059669] dark:text-[#6EE7B7] font-medium pt-1 border-t border-[#CBECE0] dark:border-[#1D5242]">
                      Suggested Administrative Next Steps: {analysis?.recommendedAction || selected.aiNextSteps}
                    </p>
                  )}
                </div>
              )}

              {/* Legal Aid Officer Copilot (Strictly Staff / Panel Lawyer Only, Editable Drafts) */}
              {canReadConfidential && (
                <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBECE0] dark:border-[#1D5242] pb-2">
                    <div>
                      <p className="font-bold text-[#0A2E23] dark:text-white flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#059669]" />
                        <span>Legal Aid Officer Copilot (Editable Human-Reviewed Drafts)</span>
                      </p>
                      <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/75">
                        Separates applicant allegations from document-verified facts and prepares editable follow-up questions &amp; intake notes.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRunOfficerCopilot}
                      disabled={copilotLoading}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {copilotLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>{copilotLoading ? 'Drafting Copilot...' : 'Generate Officer Copilot Draft'}</span>
                    </button>
                  </div>

                  {copilotError && (
                    <div className="flex items-center justify-between gap-2 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                      <span>{copilotError}</span>
                      <button
                        type="button"
                        onClick={handleRunOfficerCopilot}
                        className="inline-flex items-center gap-1 font-semibold underline shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry
                      </button>
                    </div>
                  )}

                  {copilotResult && (
                    <div className="space-y-3">
                      <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg p-2.5 text-[11px] text-[#92400E] dark:text-amber-300 font-medium">
                        {copilotResult.humanReviewNotice}
                      </div>

                      <p className="text-[#2B4E42] dark:text-emerald-100/90 leading-relaxed">
                        <strong>Copilot Case Brief:</strong> {copilotResult.caseSummary}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5">
                          <p className="font-semibold text-[#B45309] dark:text-amber-300 mb-1">
                            Applicant Allegations (Unverified)
                          </p>
                          <ul className="list-disc list-inside text-[11px] text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                            {copilotResult.allegedFacts.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5">
                          <p className="font-semibold text-[#059669] dark:text-[#6EE7B7] mb-1">
                            Document-Verified Facts (From Uploaded Files)
                          </p>
                          <ul className="list-disc list-inside text-[11px] text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                            {copilotResult.documentVerifiedFacts.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      {(copilotResult.missingInformation.length > 0 ||
                        copilotResult.uncertaintiesRequiringHumanReview.length > 0) && (
                        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-lg p-2.5 space-y-1 text-[11px]">
                          {copilotResult.missingInformation.length > 0 && (
                            <p className="text-[#426357] dark:text-emerald-100/80">
                              <strong>Missing Information:</strong>{' '}
                              {copilotResult.missingInformation.join(' · ')}
                            </p>
                          )}
                          {copilotResult.uncertaintiesRequiringHumanReview.length > 0 && (
                            <p className="text-[#92400E] dark:text-amber-300">
                              <strong>Uncertainties Requiring Human Review:</strong>{' '}
                              {copilotResult.uncertaintiesRequiringHumanReview.join(' · ')}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-[#0A2E23] dark:text-white">
                          Draft Questions for Citizen (Edit before applying)
                        </label>
                        <textarea
                          rows={3}
                          value={copilotQuestionsDraft}
                          onChange={(e) => setCopilotQuestionsDraft(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        />
                        {canManageDecision && (
                          <button
                            type="button"
                            onClick={() => {
                              setInfoRequestDraft(copilotQuestionsDraft);
                              setCopilotNotice(
                                'Copied draft questions into "Additional information request for Citizen" below. Review and save Human Decision when ready.'
                              );
                            }}
                            className="px-3 py-1 text-[11px] font-semibold text-[#0A2E23] dark:text-white bg-[#E6F7F0] dark:bg-[#164638] hover:bg-[#D1FAE5] rounded-md cursor-pointer"
                          >
                            Use in Citizen Info Request
                          </button>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-semibold text-[#0A2E23] dark:text-white">
                          Preliminary Assistance Notes (Edit before saving)
                        </label>
                        <textarea
                          rows={3}
                          value={copilotNotesDraft}
                          onChange={(e) => setCopilotNotesDraft(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setInternalNoteText(copilotNotesDraft);
                              setCopilotNotice(
                                'Copied note into "Confidential Staff & Lawyer Notes" below. Review and click Save Confidential Note.'
                              );
                            }}
                            className="px-3 py-1 text-[11px] font-semibold text-[#0A2E23] dark:text-white bg-[#E6F7F0] dark:bg-[#164638] hover:bg-[#D1FAE5] rounded-md cursor-pointer"
                          >
                            Copy to Confidential Staff Note
                          </button>
                          {(canManageDecision || isLawyer) && (
                            <button
                              type="button"
                              onClick={() => {
                                setOfficerNote(copilotNotesDraft);
                                setCopilotNotice(
                                  'Copied note into public timeline input below. Review before posting.'
                                );
                              }}
                              className="px-3 py-1 text-[11px] font-semibold text-[#0A2E23] dark:text-white bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] hover:border-[#059669] rounded-md cursor-pointer"
                            >
                              Copy to Public Timeline Note
                            </button>
                          )}
                        </div>
                      </div>

                      {copilotResult.retrievedLaws?.length > 0 && (
                        <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/80">
                          <strong>Grounded Statutes Cited:</strong>{' '}
                          {copilotResult.retrievedLaws
                            .map((l) => `${l.actTitle} (${l.section})`)
                            .join(' · ')}
                        </p>
                      )}

                      {copilotNotice && (
                        <p className="text-[11px] font-medium text-[#059669] dark:text-[#6EE7B7]">
                          {copilotNotice}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Real-Time Case-Aware Bilingual AI Legal Support for Staff & Panel Lawyers */}
              <CaseAiSupportPanel
                lang={lang}
                selectedCase={selected}
                roleLabel={profile.role}
                compact
              />

              {/* Human Officer Decision, AI Override & Lawyer Assignment */}
              {canManageDecision ? (
                <form
                  onSubmit={handleAssignAndApprove}
                  className="space-y-4 border-t border-[#CBECE0] dark:border-[#164638] pt-5"
                >
                  <h4 className="text-sm font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-[#059669]" />
                    <span>Human Decision, AI Review Override &amp; Lawyer Assignment</span>
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">
                        Human Officer Decision
                      </label>
                      <select
                        value={humanDecision}
                        onChange={(e) => setHumanDecision(e.target.value as HumanDecisionStatus)}
                        className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                      >
                        <option value="Approved">Approved for Legal Aid</option>
                        <option value="Additional Info Requested">Request Additional Info</option>
                        <option value="On Hold">On Hold / Verification</option>
                        <option value="Referred">Referred</option>
                        <option value="Pending">Pending Review</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">
                        Case Status
                      </label>
                      <select
                        value={newStatus}
                        onChange={(e) => setNewStatus(e.target.value as CaseStatus)}
                        className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                      >
                        {[
                          'Submitted',
                          'Under Review',
                          'Info Requested',
                          'Assigned',
                          'Mediation',
                          'Hearing',
                          'Resolved',
                        ].map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">
                        Priority
                      </label>
                      <select
                        value={newPriority}
                        onChange={(e) => setNewPriority(e.target.value as CasePriority)}
                        className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                      >
                        <option value="Normal">Normal</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">
                        Assign Panel Lawyer (Roster)
                      </label>
                      <select
                        value={lawyerUid}
                        onChange={(e) => setLawyerUid(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                      >
                        <option value="">-- Select Registered Panel Lawyer --</option>
                        {lawyers.map((l) => (
                          <option key={l.uid} value={l.uid}>
                            {l.displayName} ({l.district})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">
                        Next Hearing Date
                      </label>
                      <div className="relative">
                        <Calendar className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="date"
                          value={hearingDate}
                          onChange={(e) => setHearingDate(e.target.value)}
                          className="w-full pl-9 pr-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg font-mono dark:text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {!lawyerUid && (
                    <input
                      type="text"
                      value={lawyerName}
                      onChange={(e) => setLawyerName(e.target.value)}
                      placeholder="Or enter Panel Lawyer name manually (note: select roster user so lawyer@gmail.com sees it)"
                      className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                    />
                  )}

                  {/* Request Additional Info from Citizen */}
                  <input
                    type="text"
                    value={infoRequestDraft}
                    onChange={(e) => setInfoRequestDraft(e.target.value)}
                    placeholder="Additional information request for Citizen (optional, shown on Citizen Portal)..."
                    className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />

                  {/* Override AI with Recorded Reason */}
                  <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-[#0A2E23] dark:text-emerald-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={overrideAi}
                        onChange={(e) => setOverrideAi(e.target.checked)}
                        className="accent-[#059669]"
                      />
                      <span>Override AI Recommendation / Risk Rating (logs mandatory human reason)</span>
                    </label>
                    {overrideAi && (
                      <input
                        type="text"
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="Mandatory reason for overriding AI suggestion..."
                        className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        required
                      />
                    )}
                  </div>

                  <input
                    type="text"
                    value={officerNote}
                    onChange={(e) => setOfficerNote(e.target.value)}
                    placeholder="Public timeline update or hearing instruction..."
                    className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />

                  {workflowErr && (
                    <p className="text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                      {workflowErr}
                    </p>
                  )}
                  {workflowMsg && (
                    <p className="text-xs text-[#059669] dark:text-[#6EE7B7] bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg p-2.5">
                      {workflowMsg}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving...' : 'Save Human Decision & Assign'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleProgressReport}
                      disabled={saving || officerNote.trim().length < 3}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0A2E23] dark:text-white bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] dark:hover:bg-[#164638] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Post Timeline Update</span>
                    </button>
                  </div>
                </form>
              ) : isLawyer ? (
                <form
                  onSubmit={handleLawyerUpdate}
                  className="space-y-3 border-t border-[#CBECE0] dark:border-[#164638] pt-5"
                >
                  <h4 className="text-sm font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-[#059669]" />
                    <span>Panel Lawyer Hearing &amp; Progress Update</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={newStatus}
                      onChange={(e) => setNewStatus(e.target.value as CaseStatus)}
                      className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                    >
                      {['Assigned', 'Mediation', 'Hearing', 'Resolved'].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={hearingDate}
                      onChange={(e) => setHearingDate(e.target.value)}
                      className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg font-mono dark:text-white"
                    />
                  </div>
                  <input
                    type="text"
                    value={officerNote}
                    onChange={(e) => setOfficerNote(e.target.value)}
                    placeholder="Legal representation update for case timeline..."
                    className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />
                  {workflowMsg && (
                    <p className="text-xs text-[#059669] dark:text-[#6EE7B7]">{workflowMsg}</p>
                  )}
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {saving ? 'Updating...' : 'Save Lawyer Update'}
                  </button>
                </form>
              ) : null}

              {/* Confidential Internal Notes (Strictly Hidden from Citizens in Rules & UI) */}
              {canReadConfidential && (
                <div className="border-t border-[#CBECE0] dark:border-[#164638] pt-5 space-y-3">
                  <h4 className="text-sm font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                    <Lock className="w-4 h-4 text-[#B45309]" />
                    <span>Confidential Staff &amp; Lawyer Notes (Hidden from Citizens)</span>
                  </h4>
                  <form onSubmit={handleAddInternalNote} className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={internalNoteType}
                        onChange={(e) => setInternalNoteType(e.target.value as InternalNoteType)}
                        className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                      >
                        <option value="officer_note">Confidential Officer Note</option>
                        <option value="risk_assessment">Internal Risk Assessment</option>
                        <option value="lawyer_note">Private Lawyer Observation</option>
                        <option value="support_note">Case Support Coordination</option>
                      </select>
                      <input
                        type="text"
                        value={internalNoteText}
                        onChange={(e) => setInternalNoteText(e.target.value)}
                        placeholder="Add restricted internal note (not visible to applicant)..."
                        className="sm:col-span-2 px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingInternal}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0A2E23] hover:bg-[#059669] dark:bg-[#164638] dark:hover:bg-[#059669] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {savingInternal ? 'Saving...' : 'Save Confidential Note'}
                    </button>
                  </form>
                  {internalNotes.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {internalNotes.map((n) => (
                        <div
                          key={n.id}
                          className="text-xs bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/50 rounded-lg p-2.5"
                        >
                          <span className="font-mono text-[10px] uppercase text-[#B45309] dark:text-amber-400 font-semibold">
                            {n.noteType.replace('_', ' ')} · {n.authorName} ({n.authorRole})
                          </span>
                          <p className="text-[#0A2E23] dark:text-emerald-100 mt-0.5">{n.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Follow-Up Tasks & Deadlines */}
              {canReadConfidential && (
                <div className="border-t border-[#CBECE0] dark:border-[#164638] pt-5 space-y-3">
                  <h4 className="text-sm font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-[#059669]" />
                    <span>Legal Follow-Up Tasks &amp; Deadlines ({tasks.length})</span>
                  </h4>
                  <form onSubmit={handleCreateTask} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="Task (e.g. Collect Kabinnama)"
                      className="sm:col-span-2 px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                      required
                    />
                    <input
                      type="text"
                      value={taskAssignee}
                      onChange={(e) => setTaskAssignee(e.target.value)}
                      placeholder="Assignee"
                      className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                    />
                    <input
                      type="date"
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                      className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg font-mono dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={savingTask}
                      className="sm:col-span-4 justify-self-start px-3.5 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {savingTask ? 'Adding...' : 'Add Follow-Up Task'}
                    </button>
                  </form>
                  {tasks.length > 0 && (
                    <div className="space-y-1.5">
                      {tasks.map((tk) => (
                        <div
                          key={tk.id}
                          className="flex items-center justify-between gap-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg px-3 py-2"
                        >
                          <div>
                            <p className="font-semibold text-[#0A2E23] dark:text-white">{tk.title}</p>
                            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">
                              {tk.assignedToName} · Due: {tk.dueDate}
                            </p>
                          </div>
                          <select
                            value={tk.status}
                            onChange={async (e) => {
                              setWorkflowErr('');
                              try {
                                await updateCaseTaskStatus({
                                  caseId: selected.id,
                                  caseCode: selected.caseCode,
                                  taskId: tk.id,
                                  status: e.target.value as 'Open' | 'In Progress' | 'Completed',
                                  actorUid: user.uid,
                                  actorName: profile.displayName,
                                  actorRole: profile.role,
                                });
                              } catch (err) {
                                setWorkflowErr(err instanceof Error ? err.message : 'Unable to update task status.');
                              }
                            }}
                            className="px-2 py-1 text-[11px] bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded dark:text-white"
                          >
                            <option value="Open">Open</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Inter-District Referral */}
              {isDlaoOrAdmin && (
                <form
                  onSubmit={handleReferral}
                  className="space-y-3 border-t border-[#CBECE0] dark:border-[#164638] pt-5"
                >
                  <h4 className="text-sm font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                    <ArrowRightLeft className="w-4 h-4 text-[#B45309]" />
                    <span>Inter-District Case Referral (Preserves {selected.caseCode})</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select
                      value={referDistrict}
                      onChange={(e) => setReferDistrict(e.target.value)}
                      className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                    >
                      {BD_DISTRICTS.filter((d) => d !== selected.district).map((d) => (
                        <option key={d} value={d}>
                          Transfer to {d}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={referReason}
                      onChange={(e) => setReferReason(e.target.value)}
                      placeholder="Referral justification..."
                      className="sm:col-span-2 px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={referring}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {referring ? 'Initiating Transfer...' : 'Initiate Digital Transfer'}
                  </button>
                </form>
              )}

              {/* Public Activity Timeline */}
              <div className="border-t border-[#CBECE0] dark:border-[#164638] pt-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#0A2E23] dark:text-white">
                  Case Audit Timeline ({timeline.length})
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {timeline.map((ev) => (
                    <div
                      key={ev.id}
                      className="text-xs text-[#426357] dark:text-emerald-100/80 border-b border-[#E0F3EB] dark:border-[#164638] pb-2"
                    >
                      <span className="font-semibold text-[#0A2E23] dark:text-white">
                        {ev.eventType} · {ev.actorName}:
                      </span>{' '}
                      {ev.note}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-10 text-center text-sm text-[#547A6C] dark:text-emerald-200/70">
              Select a case from the queue to inspect documents, run AI analysis, or manage decisions.
            </div>
          )}
        </div>
      </div>

      <DocumentPreviewModal preview={docPreview} onClose={() => setDocPreview(null)} />
    </div>
  );
};
