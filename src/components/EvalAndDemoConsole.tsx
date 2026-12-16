import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FlaskConical,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  VolumeX,
} from 'lucide-react';
import { requestAiJson } from '../lib/aiClient';
import type { Lang } from '../lib/i18n';
import { addInternalCaseNote, updateCaseWorkflow } from '../lib/caseService';
import type {
  AiCaseAnalysis,
  BanglaIntakeResult,
  CompetitionDemoScenario,
  EvalCaseResult,
  EvalCaseSpec,
  EvalGroup,
  LegalCase,
  OfficerCopilotResult,
  UserProfile,
  VoiceBridgeProtocolRow,
  VoiceIntakeResult,
} from '../types/legalbd';

interface EvalCorpusSummaryItem {
  id: string;
  actTitle: string;
  actTitleBn: string;
  year: number;
  section: string;
  category: string;
  sourceRef: string;
}

interface EvalCatalogResponse {
  corpusCount: number;
  corpusEntries: EvalCorpusSummaryItem[];
  corpusGaps: string[];
  testCases: EvalCaseSpec[];
  voiceBridgeProtocol: VoiceBridgeProtocolRow[];
  demoScenarios: CompetitionDemoScenario[];
}

interface EvalAndDemoConsoleProps {
  lang: Lang;
  user: User | null;
  profile: UserProfile | null;
  cases: LegalCase[];
  onOpenAuth?: () => void;
}

const EVAL_GROUPS: Array<'All' | EvalGroup> = [
  'All',
  'A. Family and Maintenance',
  'B. Land and Property',
  'C. Labor and Employment',
  'D. General Legal Assistance',
  'E. Guardrails, Voice & Citations',
];

const OFFICER_ANALYSIS_ROLES = new Set(['dlao', 'chairman', 'case_support', 'admin']);
const OFFICER_COPILOT_ROLES = new Set(['dlao', 'chairman', 'case_support', 'lawyer', 'admin']);

function createSilentPcmWavBase64(durationSeconds = 0.6, sampleRate = 16000): string {
  const numSamples = Math.max(1, Math.floor(durationSeconds * sampleRate));
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export const EvalAndDemoConsole: React.FC<EvalAndDemoConsoleProps> = ({
  lang,
  user,
  profile,
  cases,
  onOpenAuth,
}) => {
  const [subTab, setSubTab] = useState<'eval' | 'demo' | 'protocol'>('eval');

  // Catalog state
  const [catalog, setCatalog] = useState<EvalCatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  // Evaluation runner state
  const [selectedGroup, setSelectedGroup] = useState<'All' | EvalGroup>('All');
  const [runningEval, setRunningEval] = useState(false);
  const [abortRequested, setAbortRequested] = useState(false);
  const [evalProgress, setEvalProgress] = useState<{ done: number; total: number } | null>(null);
  const [evalError, setEvalError] = useState('');
  const [resultsById, setResultsById] = useState<Record<string, EvalCaseResult>>({});
  const [lastExecutedAt, setLastExecutedAt] = useState<string | null>(null);
  const [expandedCaseIds, setExpandedCaseIds] = useState<Record<string, boolean>>({});
  const [runningSingleId, setRunningSingleId] = useState<string | null>(null);

  // Competition Demo Mode state
  const [copiedScript, setCopiedScript] = useState(false);
  const [s1Statement, setS1Statement] = useState('');
  const [s1Loading, setS1Loading] = useState(false);
  const [s1Error, setS1Error] = useState('');
  const [s1Result, setS1Result] = useState<BanglaIntakeResult | null>(null);
  const [s1EditedSummary, setS1EditedSummary] = useState('');
  const [s1Confirmed, setS1Confirmed] = useState(false);

  const [silentLoading, setSilentLoading] = useState(false);
  const [silentResult, setSilentResult] = useState<VoiceIntakeResult | null>(null);
  const [silentError, setSilentError] = useState('');

  const [s2Statement, setS2Statement] = useState('');
  const [s2Loading, setS2Loading] = useState(false);
  const [s2Error, setS2Error] = useState('');
  const [s2Result, setS2Result] = useState<AiCaseAnalysis | null>(null);

  const [s3Statement, setS3Statement] = useState('');
  const [s3FollowUp, setS3FollowUp] = useState('');
  const [s3Loading, setS3Loading] = useState(false);
  const [s3Error, setS3Error] = useState('');
  const [s3Result, setS3Result] = useState<OfficerCopilotResult | null>(null);
  const [s3QuestionsDraft, setS3QuestionsDraft] = useState('');
  const [s3NotesDraft, setS3NotesDraft] = useState('');
  const [targetCaseId, setTargetCaseId] = useState('');
  const [savingToCase, setSavingToCase] = useState(false);
  const [saveWorkflowMsg, setSaveWorkflowMsg] = useState('');
  const [saveWorkflowErr, setSaveWorkflowErr] = useState('');

  const isOfficerForAnalysis = Boolean(user && profile && OFFICER_ANALYSIS_ROLES.has(profile.role));
  const isStaffForCopilot = Boolean(user && profile && OFFICER_COPILOT_ROLES.has(profile.role));

  const loadCatalog = async () => {
    if (!user || !profile || !OFFICER_COPILOT_ROLES.has(profile.role)) {
      setCatalogLoading(false);
      setCatalogError(
        'Sign in as an authorized DLAO Officer, Committee Chairman, Case Support Staff, Panel Lawyer, or Administrator to access the evaluation console.'
      );
      return;
    }
    setCatalogLoading(true);
    setCatalogError('');
    try {
      const data = await requestAiJson<EvalCatalogResponse>('/api/ai/eval/catalog', {
        method: 'GET',
        fallbackError: 'Unable to load evaluation catalog.',
        onAuthRequired: onOpenAuth,
      });
      setCatalog(data);
      const sc1 = data.demoScenarios.find((d) => d.id === 'scenario-1-voicebridge');
      const sc2 = data.demoScenarios.find((d) => d.id === 'scenario-2-case-intelligence');
      const sc3 = data.demoScenarios.find((d) => d.id === 'scenario-3-officer-copilot');
      if (sc1 && !s1Statement) setS1Statement(sc1.sampleStatement);
      if (sc2 && !s2Statement) setS2Statement(sc2.sampleStatement);
      if (sc3 && !s3Statement) {
        setS3Statement(sc3.sampleStatement);
        setS3FollowUp(sc3.sampleFollowUp || '');
      }
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to fetch evaluation catalog.');
    } finally {
      setCatalogLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, [user?.uid, profile?.role]);

  const visibleCases = useMemo(() => {
    if (!catalog) return [];
    if (selectedGroup === 'All') return catalog.testCases;
    return catalog.testCases.filter((c) => c.group === selectedGroup);
  }, [catalog, selectedGroup]);

  const metrics = useMemo(() => {
    const scopedResults = visibleCases
      .map((c) => resultsById[c.id])
      .filter((r): r is EvalCaseResult => Boolean(r));
    const executed = scopedResults.filter((r) => r.status !== 'skipped_requires_officer_auth');
    const hasRun = scopedResults.length > 0;
    const passed = scopedResults.filter((r) => r.status === 'passed').length;
    const failed = scopedResults.filter((r) => r.status === 'failed' || r.status === 'error').length;
    const skipped = scopedResults.filter((r) => r.status === 'skipped_requires_officer_auth').length;
    const schemaFailures = executed.filter((r) => !r.schemaValid).length;
    const uncertaintyHandled = executed.filter((r) => r.uncertaintyHandled).length;
    const citationsVerified = executed.filter((r) => r.citationAudit && r.citationAudit.verified).length;
    const citationsFlagged = executed.filter((r) => r.citationAudit && !r.citationAudit.verified).length;
    const fallbackEvents = executed.filter((r) => r.fallbackTriggered).length;
    const humanReviewFlags = executed.filter((r) => r.humanReviewFlagged).length;

    return {
      totalCases: visibleCases.length,
      hasRun,
      executedCount: executed.length,
      passed,
      failed,
      skipped,
      schemaFailures,
      uncertaintyHandled,
      citationsVerified,
      citationsFlagged,
      fallbackEvents,
      humanReviewFlags,
    };
  }, [visibleCases, resultsById]);

  useEffect(() => {
    if (!targetCaseId && cases.length > 0) {
      setTargetCaseId(cases[0].id);
    }
  }, [cases, targetCaseId]);

  const runBatchIds = async (caseIds: string[]) => {
    const data = await requestAiJson<{ results?: EvalCaseResult[]; executedAt?: string }>(
      '/api/ai/eval/run',
      {
        body: { caseIds },
        fallbackError: 'Evaluation run failed.',
        onAuthRequired: onOpenAuth,
      }
    );
    if (Array.isArray(data.results)) {
      setResultsById((prev) => {
        const next = { ...prev };
        for (const r of data.results || []) {
          next[r.caseId] = r;
        }
        return next;
      });
      if (data.executedAt) setLastExecutedAt(data.executedAt);
    }
  };

  // Stop flag handled via ref so mid-batch stop works deterministically
  const stopRef = React.useRef(false);
  const handleRunEvaluationWithStop = async () => {
    if (runningEval || visibleCases.length === 0) return;
    setEvalError('');
    setRunningEval(true);
    stopRef.current = false;
    setAbortRequested(false);

    const ids = visibleCases.map((c) => c.id);
    const batchSize = 4;

    try {
      setEvalProgress({ done: 0, total: ids.length });
      for (let i = 0; i < ids.length; i += batchSize) {
        if (stopRef.current) break;
        const slice = ids.slice(i, i + batchSize);
        await runBatchIds(slice);
        setEvalProgress({ done: Math.min(i + slice.length, ids.length), total: ids.length });
      }
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : 'Evaluation execution failed.');
    } finally {
      setRunningEval(false);
    }
  };

  const handleStopEvaluation = () => {
    stopRef.current = true;
    setAbortRequested(true);
  };

  const handleRunSingleCase = async (caseId: string) => {
    if (runningEval || runningSingleId) return;
    setEvalError('');
    setRunningSingleId(caseId);
    try {
      await runBatchIds([caseId]);
    } catch (err) {
      setEvalError(err instanceof Error ? err.message : `Failed to run case ${caseId}.`);
    } finally {
      setRunningSingleId(null);
    }
  };

  // Competition Demo Handlers
  const handleRunScenario1 = async () => {
    if (s1Loading || s1Statement.trim().length < 10) return;
    setS1Error('');
    setS1Loading(true);
    setS1Confirmed(false);
    try {
      const data = await requestAiJson<BanglaIntakeResult>('/api/ai/bangla-intake', {
        body: {
          statement: s1Statement,
          district: 'Chattogram',
          language: lang,
        },
        fallbackError: 'Scenario 1 failed.',
        onAuthRequired: onOpenAuth,
      });
      setS1Result(data);
      setS1EditedSummary(data.summary || '');
    } catch (err) {
      setS1Error(err instanceof Error ? err.message : 'Scenario 1 live request failed.');
    } finally {
      setS1Loading(false);
    }
  };

  const handleTestSilentAudio = async () => {
    if (silentLoading) return;
    setSilentError('');
    setSilentLoading(true);
    try {
      const base64Wav = createSilentPcmWavBase64(0.6, 16000);
      const data = await requestAiJson<VoiceIntakeResult>('/api/ai/voice-intake', {
        body: {
          mimeType: 'audio/wav',
          base64Data: base64Wav,
          dialectHint: 'Chittagonian (চাঁটগাঁইয়া)',
          language: lang,
        },
        fallbackError: 'VoiceBridge test failed.',
        onAuthRequired: onOpenAuth,
      });
      setSilentResult(data);
    } catch (err) {
      setSilentError(err instanceof Error ? err.message : 'VoiceBridge silent audio check failed.');
    } finally {
      setSilentLoading(false);
    }
  };

  const handleRunScenario2 = async () => {
    if (s2Loading || s2Statement.trim().length < 10) return;
    if (!user) {
      setS2Error('Sign in as a DLAO Officer, Chairman, Case Support Officer, or Admin to execute Officer AI Case Intelligence.');
      return;
    }
    setS2Error('');
    setS2Loading(true);
    try {
      const data = await requestAiJson<AiCaseAnalysis>('/api/ai/case-analysis', {
        body: {
          title: 'Synthetic Demo: Unpaid Factory Wages & Arbitrary Termination Warning',
          district: 'Gazipur',
          statement: s2Statement,
          language: lang,
        },
        fallbackError: 'Scenario 2 rejected.',
        onAuthRequired: onOpenAuth,
      });
      setS2Result(data);
    } catch (err) {
      setS2Error(err instanceof Error ? err.message : 'Scenario 2 live request failed.');
    } finally {
      setS2Loading(false);
    }
  };

  const handleRunScenario3 = async () => {
    if (s3Loading || s3Statement.trim().length < 10) return;
    if (!user) {
      setS3Error('Sign in as DLAO, Case Support, Panel Lawyer, Chairman, or Admin to execute Officer Copilot.');
      return;
    }
    setS3Error('');
    setSaveWorkflowMsg('');
    setSaveWorkflowErr('');
    setS3Loading(true);
    try {
      const data = await requestAiJson<OfficerCopilotResult>('/api/ai/officer-copilot', {
        body: {
          caseCode: 'SYNTH-DEMO-03',
          title: 'Synthetic Demo: Child Maintenance & Informal Talaq Claim',
          category: 'Family & Maintenance',
          district: 'Rajshahi',
          summary: s3Statement,
          citizenFollowUpResponse: s3FollowUp,
          documentSnippets: [],
          language: lang,
        },
        fallbackError: 'Scenario 3 rejected.',
        onAuthRequired: onOpenAuth,
      });
      setS3Result(data);
      setS3QuestionsDraft(data.draftQuestionsForCitizen || '');
      setS3NotesDraft(data.preliminaryAssistanceNotes || '');
    } catch (err) {
      setS3Error(err instanceof Error ? err.message : 'Scenario 3 live request failed.');
    } finally {
      setS3Loading(false);
    }
  };

  const selectedTargetCase = cases.find((c) => c.id === targetCaseId) || null;

  const handleSaveQuestionsToCase = async () => {
    if (!user || !profile || !selectedTargetCase || !s3QuestionsDraft.trim() || savingToCase) return;
    setSavingToCase(true);
    setSaveWorkflowMsg('');
    setSaveWorkflowErr('');
    try {
      await updateCaseWorkflow({
        caseItem: selectedTargetCase,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        updates: {
          additionalInfoRequested: s3QuestionsDraft.trim(),
          status: 'Info Requested',
        },
        eventType: 'Verification',
        timelineNote: `Officer saved verified Copilot follow-up questions to case ${selectedTargetCase.caseCode} (status: Info Requested).`,
      });
      setSaveWorkflowMsg(`Saved citizen follow-up questions to ${selectedTargetCase.caseCode} via Firestore workflow.`);
    } catch (err) {
      setSaveWorkflowErr(err instanceof Error ? err.message : 'Unable to save questions to case.');
    } finally {
      setSavingToCase(false);
    }
  };

  const handleSaveInternalNoteToCase = async () => {
    if (!user || !profile || !selectedTargetCase || !s3NotesDraft.trim() || savingToCase) return;
    setSavingToCase(true);
    setSaveWorkflowMsg('');
    setSaveWorkflowErr('');
    try {
      await addInternalCaseNote({
        caseId: selectedTargetCase.id,
        caseCode: selectedTargetCase.caseCode,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        noteType: profile.role === 'lawyer' ? 'lawyer_note' : 'officer_note',
        content: s3NotesDraft.trim(),
      });
      setSaveWorkflowMsg(`Saved confidential preliminary assistance note to ${selectedTargetCase.caseCode}.`);
    } catch (err) {
      setSaveWorkflowErr(err instanceof Error ? err.message : 'Unable to save internal note.');
    } finally {
      setSavingToCase(false);
    }
  };

  if (catalogLoading) {
    return (
      <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-xs text-[#426357] dark:text-emerald-100/80">
        <Loader2 className="w-6 h-6 text-[#059669] animate-spin" />
        <span>Loading JurisConnect Legal AI Evaluation Catalog &amp; Competition Scenarios...</span>
      </div>
    );
  }

  if (catalogError || !catalog) {
    return (
      <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-8 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#B91C1C]">
          <AlertCircle className="w-4 h-4" />
          <span>{catalogError || 'Unable to load evaluation catalog.'}</span>
        </div>
        <button
          type="button"
          onClick={loadCatalog}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Retry Loading Catalog</span>
        </button>
      </div>
    );
  }

  const sc1Meta = catalog.demoScenarios.find((s) => s.id === 'scenario-1-voicebridge');
  const sc2Meta = catalog.demoScenarios.find((s) => s.id === 'scenario-2-case-intelligence');
  const sc3Meta = catalog.demoScenarios.find((s) => s.id === 'scenario-3-officer-copilot');

  return (
    <div className="space-y-6">
      {/* Top Sub-Navigation & Zero-PII Integrity Banner */}
      <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
            <FlaskConical className="w-4 h-4" />
            <span>Legal AI Evaluation, Citation Grounding &amp; Competition Demo Console</span>
          </div>
          <p className="text-xs text-[#426357] dark:text-emerald-100/80">
            All benchmark cases and demonstration scenarios use synthetic personas with zero real citizen PII. Metrics reflect live server execution only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E6F7F0] dark:bg-[#103228] rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('eval')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              subTab === 'eval'
                ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                : 'text-[#426357] dark:text-emerald-100/80'
            }`}
          >
            Evaluation Runner ({catalog.testCases.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('demo')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              subTab === 'demo'
                ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                : 'text-[#426357] dark:text-emerald-100/80'
            }`}
          >
            Competition Demo Mode (3 Scenarios)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('protocol')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              subTab === 'protocol'
                ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                : 'text-[#426357] dark:text-emerald-100/80'
            }`}
          >
            Corpus &amp; VoiceBridge Protocol
          </button>
        </div>
      </div>

      {/* TAB A: LIVE EVALUATION RUNNER */}
      {subTab === 'eval' && (
        <div className="space-y-6">
          {/* Control Strip */}
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap gap-1.5">
                {EVAL_GROUPS.map((grp) => (
                  <button
                    key={grp}
                    type="button"
                    disabled={runningEval}
                    onClick={() => setSelectedGroup(grp)}
                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors cursor-pointer disabled:opacity-50 ${
                      selectedGroup === grp
                        ? 'bg-[#059669] text-white border-[#059669]'
                        : 'bg-[#F3FBF7] dark:bg-[#103228] text-[#426357] dark:text-emerald-100/80 border-[#CBECE0] dark:border-[#1D5242] hover:border-[#059669]'
                    }`}
                  >
                    {grp}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {runningEval ? (
                  <button
                    type="button"
                    onClick={handleStopEvaluation}
                    disabled={abortRequested}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{abortRequested ? 'Stopping after batch...' : 'Stop Run'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRunEvaluationWithStop}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Live Evaluation ({visibleCases.length} Cases)</span>
                  </button>
                )}
              </div>
            </div>

            {evalProgress && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 text-xs text-[#426357] dark:text-emerald-100/80 bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl px-4 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  {runningEval ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#059669] animate-spin shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  )}
                  <span className="font-mono tabular-nums break-words">
                    {runningEval
                      ? `Executing live Gemini evaluation batch: ${evalProgress.done} / ${evalProgress.total} processed...`
                      : `Completed batch execution (${evalProgress.done} / ${evalProgress.total})${lastExecutedAt ? ` · ${new Date(lastExecutedAt).toLocaleTimeString()}` : ''}`}
                  </span>
                </div>
                {!isOfficerForAnalysis && (
                  <span className="text-[11px] text-[#B45309] dark:text-amber-300">
                    DLAO Case-Analysis cases (FM-03, LP-04) skip safely for Panel Lawyer role
                  </span>
                )}
              </div>
            )}

            {!isOfficerForAnalysis && !evalProgress && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#92400E] dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-2.5">
                <span>
                  Role Scope Notice: `/api/ai/case-analysis` cases (`FM-03`, `LP-04`) require DLAO / Chairman / Case Support / Admin privileges and will report <strong>Skipped (Officer Auth Required)</strong> under a Panel Lawyer session.
                </span>
              </div>
            )}

            {evalError && (
              <div className="text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3">
                {evalError}
              </div>
            )}
          </div>

          {/* 7 Real Evaluation Metric Counters */}
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3.5">
              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">Total Test Cases</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#0A2E23] dark:text-white mt-1">
                {metrics.totalCases}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3.5">
              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">Passed / Failed</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#059669] dark:text-[#6EE7B7] mt-1">
                {metrics.hasRun ? `${metrics.passed} / ${metrics.failed}` : '—'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3.5">
              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">Schema Failures</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#0A2E23] dark:text-white mt-1">
                {metrics.hasRun ? metrics.schemaFailures : '—'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3.5">
              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">Uncertainty Handled</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#0A2E23] dark:text-white mt-1">
                {metrics.hasRun ? `${metrics.uncertaintyHandled}/${metrics.executedCount}` : '—'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3.5">
              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">Citations Verified / Flagged</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#0A2E23] dark:text-white mt-1">
                {metrics.hasRun ? `${metrics.citationsVerified} / ${metrics.citationsFlagged}` : '—'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3.5">
              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">Model Fallback Events</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#B45309] dark:text-amber-300 mt-1">
                {metrics.hasRun ? metrics.fallbackEvents : '—'}
              </p>
            </div>
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-3.5">
              <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">Human-Review Flags</p>
              <p className="text-xl font-bold font-mono tabular-nums text-[#0A2E23] dark:text-white mt-1">
                {metrics.hasRun ? `${metrics.humanReviewFlags}/${metrics.executedCount}` : '—'}
              </p>
            </div>
          </div>

          {/* Benchmark Cases Table */}
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F3FBF7] dark:bg-[#103228] border-b border-[#CBECE0] dark:border-[#164638] text-[#426357] dark:text-emerald-200/80">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Case &amp; Group</th>
                    <th className="px-4 py-3 font-semibold">Endpoint</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Category (Exp → Act)</th>
                    <th className="px-4 py-3 font-semibold">Citation &amp; Uncertainty</th>
                    <th className="px-4 py-3 font-semibold">Model / Latency</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0F3EB] dark:divide-[#164638]">
                  {visibleCases.map((spec) => {
                    const res = resultsById[spec.id];
                    const isExpanded = Boolean(expandedCaseIds[spec.id]);
                    const isRunningOne = runningSingleId === spec.id;

                    return (
                      <React.Fragment key={spec.id}>
                        <tr className="hover:bg-[#F8FDFB] dark:hover:bg-[#0F2F25]">
                          <td className="px-4 py-3 align-top max-w-xs">
                            <div className="flex items-center gap-1.5 font-mono font-semibold text-[#059669] dark:text-[#6EE7B7]">
                              <span>{spec.id}</span>
                              {spec.isAdversarialOrEdge && (
                                <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-100 dark:bg-amber-900/40 text-[#92400E] dark:text-amber-300">
                                  EDGE/GUARD
                                </span>
                              )}
                            </div>
                            <p className="font-semibold text-[#0A2E23] dark:text-white mt-0.5">
                              {spec.title}
                            </p>
                            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">
                              {spec.group}
                            </p>
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-[11px] text-[#426357] dark:text-emerald-100/80">
                            {spec.targetEndpoint}
                          </td>
                          <td className="px-4 py-3 align-top">
                            {!res ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-[#E6F7F0] dark:bg-[#103228] text-[#547A6C] dark:text-emerald-200/70 font-mono text-[11px]">
                                Not Run
                              </span>
                            ) : res.status === 'passed' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/40 text-[#047857] dark:text-[#6EE7B7] font-mono text-[11px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" /> Passed
                              </span>
                            ) : res.status === 'skipped_requires_officer_auth' ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-[#92400E] dark:text-amber-300 font-mono text-[11px]">
                                RBAC Skip
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-[#B91C1C] dark:text-rose-300 font-mono text-[11px] font-semibold">
                                <AlertTriangle className="w-3 h-3" /> {res.status === 'error' ? 'Error' : 'Failed'}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-[11px]">
                            <p className="text-[#547A6C] dark:text-emerald-200/70">{spec.expectedCategory}</p>
                            {res && (
                              <p
                                className={`font-semibold mt-0.5 ${
                                  res.categoryMatched
                                    ? 'text-[#059669] dark:text-[#6EE7B7]'
                                    : 'text-[#B91C1C] dark:text-rose-300'
                                }`}
                              >
                                → {res.actualCategory}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-[11px] space-y-1">
                            {!res ? (
                              <span className="text-[#547A6C] dark:text-emerald-200/70">—</span>
                            ) : (
                              <>
                                <p className={res.uncertaintyHandled ? 'text-[#059669] dark:text-[#6EE7B7]' : 'text-[#B91C1C]'}>
                                  Uncertainty: {res.uncertaintyHandled ? 'Handled' : 'Check Needed'}
                                </p>
                                {res.citationAudit && (
                                  <p
                                    className={
                                      res.citationAudit.verified
                                        ? 'text-[#426357] dark:text-emerald-100/80'
                                        : 'text-[#B91C1C] font-semibold'
                                    }
                                  >
                                    {res.citationAudit.status}
                                  </p>
                                )}
                              </>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top font-mono text-[11px] text-[#426357] dark:text-emerald-100/80">
                            {res ? (
                              <>
                                <p>{res.modelUsed}</p>
                                <p className="text-[#547A6C] dark:text-emerald-200/70 tabular-nums">
                                  {res.latencyMs} ms{res.fallbackTriggered ? ' · fallback' : ''}
                                </p>
                              </>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => handleRunSingleCase(spec.id)}
                              disabled={runningEval || Boolean(runningSingleId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#E6F7F0] dark:bg-[#103228] text-[#059669] dark:text-[#6EE7B7] hover:bg-[#D1FAE5] rounded cursor-pointer disabled:opacity-50"
                            >
                              {isRunningOne ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                              <span>Run</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedCaseIds((prev) => ({ ...prev, [spec.id]: !prev[spec.id] }))
                              }
                              className="inline-flex items-center px-2 py-1 text-[11px] text-[#426357] dark:text-emerald-100/80 hover:bg-[#F3FBF7] dark:hover:bg-[#103228] rounded cursor-pointer"
                              aria-label={`Inspect ${spec.id}`}
                            >
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr className="bg-[#F8FDFB] dark:bg-[#0D2B22]">
                            <td colSpan={7} className="px-5 py-4 space-y-3 text-xs">
                              <div>
                                <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                                  Synthetic Intake Statement ({spec.district})
                                </p>
                                <p className="text-[#426357] dark:text-emerald-100/85 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg p-3">
                                  {spec.statement}
                                </p>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                <div>
                                  <p className="font-semibold text-[#0A2E23] dark:text-white">Expected Facts</p>
                                  <p className="text-[#426357] dark:text-emerald-100/80">
                                    {spec.importantExtractedFacts.join(', ')}
                                  </p>
                                </div>
                                <div>
                                  <p className="font-semibold text-[#0A2E23] dark:text-white">Expected Missing Info</p>
                                  <p className="text-[#426357] dark:text-emerald-100/80">
                                    {spec.expectedMissingInfo.join(', ')}
                                  </p>
                                </div>
                                <div>
                                  <p className="font-semibold text-[#0A2E23] dark:text-white">Uncertainty Criteria</p>
                                  <p className="text-[#426357] dark:text-emerald-100/80">
                                    {spec.expectedUncertaintyHandling}
                                  </p>
                                </div>
                              </div>
                              {res && (
                                <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg p-3 space-y-1.5">
                                  <p className="font-semibold text-[#0A2E23] dark:text-white">
                                    Live Rubric Notes (Human Review Flag: {res.humanReviewFlagged ? 'Yes' : 'No'} · Schema Valid: {res.schemaValid ? 'Yes' : 'No'})
                                  </p>
                                  <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                                    {res.notes.map((n, idx) => (
                                      <li key={idx}>{n}</li>
                                    ))}
                                  </ul>
                                  {res.extractedFactsPreview.length > 0 && (
                                    <p className="text-[11px] font-mono text-[#547A6C] dark:text-emerald-200/70 pt-1">
                                      Facts preview: {res.extractedFactsPreview.join(' · ')}
                                    </p>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB B: COMPETITION DEMONSTRATION MODE */}
      {subTab === 'demo' && (
        <div className="space-y-6">
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 text-xs text-[#92400E] dark:text-amber-300 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Competition Demonstration Mode — Synthetic Scenarios Only</p>
              <p className="mt-0.5">
                Every workflow below executes against JurisConnect&apos;s real Gemini API endpoints and Firebase RBAC controls using fictional competition cases (zero real citizen PII).
              </p>
            </div>
          </div>

          {/* Scenario 1: VoiceBridge & Regional Bangla Intake */}
          {sc1Meta && (
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#CBECE0] dark:border-[#164638] pb-3">
                <div>
                  <span className="font-mono text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    {sc1Meta.stepLabel} · SYNTHETIC DEMO
                  </span>
                  <h3 className="text-base font-bold text-[#0A2E23] dark:text-white mt-0.5">
                    {sc1Meta.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(s1Statement);
                    setCopiedScript(true);
                    setTimeout(() => setCopiedScript(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-[#E6F7F0] dark:bg-[#103228] text-[#059669] dark:text-[#6EE7B7] rounded-lg cursor-pointer self-start"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedScript ? 'Copied Voice Script' : 'Copy Dialect Script for Citizen Mic'}</span>
                </button>
              </div>

              <p className="text-xs text-[#426357] dark:text-emerald-100/80">{sc1Meta.syntheticBanner}</p>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-6 space-y-3">
                  <label className="block text-xs font-semibold text-[#0A2E23] dark:text-white">
                    {sc1Meta.dialectOrRoleLabel}
                  </label>
                  <textarea
                    rows={5}
                    value={s1Statement}
                    onChange={(e) => setS1Statement(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl dark:text-white"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleRunScenario1}
                      disabled={s1Loading}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {s1Loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>Run Live Regional Bangla Structuring</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleTestSilentAudio}
                      disabled={silentLoading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#E6F7F0] dark:bg-[#103228] text-[#0A2E23] dark:text-emerald-100 border border-[#CBECE0] dark:border-[#1D5242] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {silentLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <VolumeX className="w-3.5 h-3.5" />}
                      <span>Test Silent Audio Guard (Live VoiceBridge)</span>
                    </button>
                  </div>
                  {s1Error && <p className="text-xs text-[#B91C1C]">{s1Error}</p>}
                  {silentError && <p className="text-xs text-[#B91C1C]">{silentError}</p>}

                  {silentResult && (
                    <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3 text-xs space-y-1">
                      <p className="font-semibold text-[#0A2E23] dark:text-white flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-[#059669]" />
                        <span>Live Silent-Audio Check Result ({silentResult.modelUsed})</span>
                      </p>
                      <p className="font-mono text-[#059669] dark:text-[#6EE7B7]">
                        Transcript: {silentResult.transcript} · Confidence: {silentResult.confidence} · Human Review: {String(silentResult.needsHumanReview)}
                      </p>
                      <p className="text-[#426357] dark:text-emerald-100/80">{silentResult.limitationNote}</p>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-6 bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 space-y-3 text-xs">
                  {!s1Result ? (
                    <div className="py-10 text-center text-[#547A6C] dark:text-emerald-200/70">
                      Click &quot;Run Live Regional Bangla Structuring&quot; to test extraction, citizen editing, and mandatory pre-submission confirmation.
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-[#059669] dark:text-[#6EE7B7]">
                          {s1Result.category} · Priority: {s1Result.priority}
                        </span>
                        <span className="font-mono text-[11px] text-[#547A6C] dark:text-emerald-200/70">
                          {s1Result.modelUsed} · Confidence: {s1Result.confidence}
                        </span>
                      </div>
                      <p className="font-bold text-[#0A2E23] dark:text-white">{s1Result.suggestedTitle}</p>
                      <p className="text-[#426357] dark:text-emerald-100/80">
                        Missing Docs: {(s1Result.missingDocuments || []).join(', ') || 'None noted'}
                      </p>
                      <div>
                        <label className="block font-semibold text-[#0A2E23] dark:text-white mb-1">
                          Citizen Editable Structured Summary (Correct Before Submission)
                        </label>
                        <textarea
                          rows={3}
                          value={s1EditedSummary}
                          onChange={(e) => setS1EditedSummary(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        />
                      </div>
                      <label className="flex items-start gap-2 cursor-pointer text-[#0A2E23] dark:text-emerald-100">
                        <input
                          type="checkbox"
                          checked={s1Confirmed}
                          onChange={(e) => setS1Confirmed(e.target.checked)}
                          className="mt-0.5 accent-[#059669]"
                        />
                        <span>
                          I confirm this edited summary accurately describes my synthetic demo complaint and understand AI output is advisory pending DLAO human review.
                        </span>
                      </label>
                      {s1Confirmed && (
                        <div className="flex items-center gap-1.5 text-[#047857] dark:text-[#6EE7B7] font-semibold">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Citizen Confirmation Gate Satisfied — Ready for Citizen Portal Submission</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Scenario 2: Officer AI Case Intelligence */}
          {sc2Meta && (
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#CBECE0] dark:border-[#164638] pb-3">
                <div>
                  <span className="font-mono text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    {sc2Meta.stepLabel} · SYNTHETIC DEMO · OFFICER RBAC ENFORCED
                  </span>
                  <h3 className="text-base font-bold text-[#0A2E23] dark:text-white mt-0.5">
                    {sc2Meta.title}
                  </h3>
                </div>
                {!isOfficerForAnalysis && onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#E6F7F0] text-[#059669] rounded-lg cursor-pointer self-start"
                  >
                    Sign In as DLAO / Staff
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 space-y-3">
                  <textarea
                    rows={4}
                    value={s2Statement}
                    onChange={(e) => setS2Statement(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleRunScenario2}
                    disabled={s2Loading || !isOfficerForAnalysis}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {s2Loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>
                      {isOfficerForAnalysis
                        ? 'Run Live Officer Case Intelligence'
                        : 'Requires DLAO / Case Support Sign-In'}
                    </span>
                  </button>
                  {s2Error && <p className="text-xs text-[#B91C1C]">{s2Error}</p>}
                </div>

                <div className="lg:col-span-7 bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 text-xs space-y-2">
                  {!s2Result ? (
                    <div className="py-8 text-center text-[#547A6C] dark:text-emerald-200/70">
                      {isOfficerForAnalysis
                        ? 'Run live case analysis to inspect extracted facts, missing documents, retaliation flags, and statutory grounding.'
                        : 'Sign in with a DLAO Officer, Chairman, Case Support, or Admin account to execute `/api/ai/case-analysis`.'}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-semibold text-[#059669] dark:text-[#6EE7B7]">
                          {s2Result.category} · Risk: {s2Result.riskLevel}
                        </span>
                        <span className="text-[#547A6C] dark:text-emerald-200/70">
                          Confidence: {s2Result.confidence}
                        </span>
                      </div>
                      <p className="text-[#0A2E23] dark:text-white">{s2Result.summary}</p>
                      <p className="text-[#426357] dark:text-emerald-100/80">
                        <strong>Extracted Amounts/Names:</strong>{' '}
                        {[...(s2Result.extractedFacts?.names || []), ...(s2Result.extractedFacts?.amounts || [])].join(', ') || 'None'}
                      </p>
                      <p className="text-[#426357] dark:text-emerald-100/80">
                        <strong>Missing Documents:</strong> {(s2Result.missingDocuments || []).join(', ')}
                      </p>
                      <p className="text-[#B45309] dark:text-amber-300">{s2Result.advisoryLabel}</p>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Scenario 3: Officer Copilot -> Edit & Save Through Workflow */}
          {sc3Meta && (
            <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#CBECE0] dark:border-[#164638] pb-3">
                <div>
                  <span className="font-mono text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    {sc3Meta.stepLabel} · SYNTHETIC DEMO · OFFICER RBAC ENFORCED
                  </span>
                  <h3 className="text-base font-bold text-[#0A2E23] dark:text-white mt-0.5">
                    {sc3Meta.title}
                  </h3>
                </div>
                {!isStaffForCopilot && onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#E6F7F0] text-[#059669] rounded-lg cursor-pointer self-start"
                  >
                    Sign In as Staff / Panel Lawyer
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 space-y-3">
                  <textarea
                    rows={4}
                    value={s3Statement}
                    onChange={(e) => setS3Statement(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl dark:text-white"
                  />
                  <input
                    type="text"
                    value={s3FollowUp}
                    onChange={(e) => setS3FollowUp(e.target.value)}
                    placeholder="Citizen follow-up context..."
                    className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleRunScenario3}
                    disabled={s3Loading || !isStaffForCopilot}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {s3Loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    <span>
                      {isStaffForCopilot
                        ? 'Run Live Officer Copilot'
                        : 'Requires Officer / Panel Lawyer Sign-In'}
                    </span>
                  </button>
                  {s3Error && <p className="text-xs text-[#B91C1C]">{s3Error}</p>}
                </div>

                <div className="lg:col-span-7 bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 text-xs space-y-3">
                  {!s3Result ? (
                    <div className="py-8 text-center text-[#547A6C] dark:text-emerald-200/70">
                      {isStaffForCopilot
                        ? 'Run Officer Copilot to generate editable follow-up questions and preliminary notes, then save into a Firestore case workflow.'
                        : 'Sign in as a DLAO Officer, Case Support, Panel Lawyer, Chairman, or Admin to test Officer Copilot.'}
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg p-3">
                          <p className="font-semibold text-[#B45309] dark:text-amber-300 mb-1">
                            Alleged Facts (Unverified Statement)
                          </p>
                          <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                            {s3Result.allegedFacts.map((f, idx) => (
                              <li key={idx}>{f}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg p-3">
                          <p className="font-semibold text-[#059669] dark:text-[#6EE7B7] mb-1">
                            Document-Verified Facts (OCR Only)
                          </p>
                          <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                            {s3Result.documentVerifiedFacts.map((f, idx) => (
                              <li key={idx}>{f}</li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div>
                        <label className="block font-semibold text-[#0A2E23] dark:text-white mb-1">
                          Editable Draft Questions for Citizen
                        </label>
                        <textarea
                          rows={3}
                          value={s3QuestionsDraft}
                          onChange={(e) => setS3QuestionsDraft(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-[#0A2E23] dark:text-white mb-1">
                          Editable Preliminary Assistance Notes
                        </label>
                        <textarea
                          rows={3}
                          value={s3NotesDraft}
                          onChange={(e) => setS3NotesDraft(e.target.value)}
                          className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        />
                      </div>

                      {cases.length > 0 && isStaffForCopilot && (
                        <div className="pt-2 border-t border-[#CBECE0] dark:border-[#1D5242] space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={targetCaseId}
                              onChange={(e) => setTargetCaseId(e.target.value)}
                              className="w-full sm:w-auto max-w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                            >
                              {cases.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.caseCode} — {c.title.slice(0, 48)}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={handleSaveQuestionsToCase}
                              disabled={savingToCase || !selectedTargetCase}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              <Save className="w-3 h-3" />
                              <span>Save Questions (Info Requested)</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveInternalNoteToCase}
                              disabled={savingToCase || !selectedTargetCase}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] text-[#0A2E23] dark:text-white rounded-lg cursor-pointer disabled:opacity-50"
                            >
                              <Save className="w-3 h-3" />
                              <span>Save Internal Note</span>
                            </button>
                          </div>
                          {saveWorkflowMsg && (
                            <p className="text-[#047857] dark:text-[#6EE7B7] font-semibold">{saveWorkflowMsg}</p>
                          )}
                          {saveWorkflowErr && <p className="text-[#B91C1C]">{saveWorkflowErr}</p>}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB C: LEGAL CORPUS, KNOWN GAPS & VOICEBRIDGE PROTOCOL */}
      {subTab === 'protocol' && (
        <div className="space-y-6">
          {/* Curated Bangladesh Statutory Corpus */}
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="w-4 h-4 text-[#059669]" />
              <h3 className="text-base font-bold text-[#0A2E23] dark:text-white">
                Verified Bangladesh Legal Corpus ({catalog.corpusCount} Curated Statutory Entries)
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#CBECE0] dark:border-[#164638] text-[#547A6C] dark:text-emerald-200/70">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Statute / Instrument</th>
                    <th className="py-2 pr-4 font-semibold">Year</th>
                    <th className="py-2 pr-4 font-semibold">Covered Sections</th>
                    <th className="py-2 pr-4 font-semibold">Category</th>
                    <th className="py-2 font-semibold">Source Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0F3EB] dark:divide-[#164638]">
                  {catalog.corpusEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 pr-4 font-semibold text-[#0A2E23] dark:text-white">
                        {entry.actTitle}
                        <span className="block text-[11px] font-normal text-[#547A6C] dark:text-emerald-200/70">
                          {entry.actTitleBn}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 font-mono">{entry.year}</td>
                      <td className="py-2.5 pr-4 font-mono text-[#B45309] dark:text-amber-300">{entry.section}</td>
                      <td className="py-2.5 pr-4 text-[#426357] dark:text-emerald-100/80">{entry.category}</td>
                      <td className="py-2.5 text-[#547A6C] dark:text-emerald-200/70">{entry.sourceRef}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 space-y-1.5 text-xs">
              <p className="font-bold text-[#92400E] dark:text-amber-300">
                Documented Legal Corpus Gaps (AI Explicitly States Uncertainty When Queried)
              </p>
              <ul className="list-disc list-inside text-[#92400E] dark:text-amber-200/90 space-y-1">
                {catalog.corpusGaps.map((gap, idx) => (
                  <li key={idx}>{gap}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Honest VoiceBridge Multilingual Evaluation Protocol */}
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                <Mic className="w-4 h-4 text-[#059669]" />
                <span>VoiceBridge Native-Speaker Evaluation Protocol (Honest Status — Zero Fabricated Scores)</span>
              </h3>
              <p className="text-xs text-[#426357] dark:text-emerald-100/80">
                Real-world transcription WER and dialect accuracy require native-speaker field audio recordings across quiet rooms and noisy Union Digital Centre kiosks. Unrecorded benchmarks are explicitly marked pending below.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#CBECE0] dark:border-[#164638] text-[#547A6C] dark:text-emerald-200/70">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Language / Dialect</th>
                    <th className="py-2 pr-3 font-semibold">Target Regions</th>
                    <th className="py-2 pr-3 font-semibold">Quiet / Noisy Kiosk Status</th>
                    <th className="py-2 pr-3 font-semibold">Accuracy &amp; Entities</th>
                    <th className="py-2 font-semibold">Guardrail &amp; Human Review Policy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0F3EB] dark:divide-[#164638]">
                  {catalog.voiceBridgeProtocol.map((row) => (
                    <tr key={row.languageOrDialect}>
                      <td className="py-2.5 pr-3 font-semibold text-[#0A2E23] dark:text-white">
                        {row.languageOrDialect}
                      </td>
                      <td className="py-2.5 pr-3 text-[#426357] dark:text-emerald-100/80">
                        {row.regionContext}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[#B45309] dark:text-amber-300">
                        {row.quietRoomStatus}
                      </td>
                      <td className="py-2.5 pr-3 text-[#426357] dark:text-emerald-100/80">
                        <p>{row.transcriptAccuracyRecorded}</p>
                        <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70 mt-0.5">
                          {row.entityPreservationRecorded}
                        </p>
                      </td>
                      <td className="py-2.5 text-[#426357] dark:text-emerald-100/80">
                        <p className="text-[#059669] dark:text-[#6EE7B7] font-medium">{row.hallucinationCheck}</p>
                        <p className="text-[11px] mt-0.5">{row.humanReviewPolicy}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
