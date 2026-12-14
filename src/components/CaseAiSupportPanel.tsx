import React, { useEffect, useState } from 'react';
import {
  BookOpenCheck,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { requestAiJson } from '../lib/aiClient';
import type { Lang } from '../lib/i18n';
import type { LegalCase, LegalCitation } from '../types/legalbd';

interface SupportTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  citations?: LegalCitation[];
}

interface CaseAiSupportPanelProps {
  lang: Lang;
  selectedCase?: LegalCase | null;
  availableCases?: LegalCase[];
  roleLabel?: string;
  compact?: boolean;
  onOpenAuth?: () => void;
}

export const CaseAiSupportPanel: React.FC<CaseAiSupportPanelProps> = ({
  lang,
  selectedCase,
  availableCases,
  compact = false,
  onOpenAuth,
}) => {
  const [chosenCaseId, setChosenCaseId] = useState<string>('');
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<SupportTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastFailedQuestion, setLastFailedQuestion] = useState('');

  const activeCase =
    selectedCase ??
    (availableCases && chosenCaseId
      ? availableCases.find((c) => c.id === chosenCaseId) || null
      : null);

  useEffect(() => {
    setTurns([]);
    setErrorMsg('');
    setLastFailedQuestion('');
  }, [selectedCase?.id, chosenCaseId]);

  const quickPrompts =
    lang === 'bn'
      ? [
          'এই মামলার জন্য কী কী জরুরি কাগজপত্র প্রস্তুত রাখা উচিত?',
          'পারিবারিক আদালত বা এডিআর মধ্যস্থতায় পরবর্তী ধাপ কী?',
          'বিনামূল্যে আইনি সহায়তা পাওয়ার যোগ্যতা ও ১৬৬৯৯ প্রক্রিয়া কী?',
        ]
      : [
          'What supporting documents should be prepared next for this matter?',
          'What legal remedies and ADR mediation options apply under Bangladesh law?',
          'How does NLASO / DLAO eligibility verification work under Legal Aid Act 2000?',
        ];

  const sendQuestion = async (rawPrompt: string) => {
    const clean = rawPrompt.trim();
    if (clean.length < 2 || loading) return;

    setErrorMsg('');
    setLastFailedQuestion('');
    setLoading(true);

    const userTurn: SupportTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setQuestion('');

    try {
      const data = await requestAiJson<{ answer?: string; citations?: LegalCitation[] }>(
        '/api/ai/advice',
        {
          body: {
            question: clean,
            caseId: activeCase?.id || undefined,
            history: turns.slice(-6).map((t) => ({ role: t.role, text: t.text })),
            language: lang,
          },
          fallbackError: 'AI Legal Support failed.',
          onAuthRequired: onOpenAuth,
        }
      );

      const answer = typeof data.answer === 'string' ? data.answer.trim() : '';
      if (!answer) {
        throw new Error('AI Legal Support returned an empty response. Please retry.');
      }

      const citations = Array.isArray(data.citations) ? data.citations : [];
      setTurns((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}`,
          role: 'model',
          text: answer,
          citations,
        },
      ]);
    } catch (err) {
      setLastFailedQuestion(clean);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach AI Legal Support.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendQuestion(question);
  };

  return (
    <div
      className={`bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl ${
        compact ? 'p-4 space-y-3' : 'p-6 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-[#0A2E23] dark:text-white flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#059669] dark:text-[#6EE7B7]" />
            <span>
              {lang === 'bn'
                ? 'রিয়েল এআই লিগ্যাল সাপোর্ট (Gemini + বাংলাদেশ আইন)'
                : 'Real-Time AI Legal Support (Gemini + Bangladesh Statutes)'}
            </span>
          </p>
          <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">
            {activeCase
              ? `Grounded in Case ${activeCase.caseCode} · Advisory support only; DLAO retains final decisions.`
              : 'Ask about Bangladesh legal aid procedures, statutes, or document preparation (advisory only).'}
          </p>
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setTurns([]);
              setErrorMsg('');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#426357] dark:text-emerald-200 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {!selectedCase && availableCases && availableCases.length > 0 && (
        <div>
          <label className="block text-[11px] font-medium text-[#426357] dark:text-emerald-200/80 mb-1">
            Attach Case Context (Optional)
          </label>
          <select
            value={chosenCaseId}
            onChange={(e) => setChosenCaseId(e.target.value)}
            className="w-full px-3 py-2 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
          >
            <option value="">General Bangladesh Legal Aid Query (No Specific Case)</option>
            {availableCases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.caseCode} — {c.title.slice(0, 60)} ({c.status})
              </option>
            ))}
          </select>
        </div>
      )}

      {turns.length === 0 && (
        <div className="flex flex-wrap gap-1.5">
          {quickPrompts.map((sample) => (
            <button
              key={sample}
              type="button"
              disabled={loading}
              onClick={() => sendQuestion(sample)}
              className="text-left text-[11px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] text-[#0A2E23] dark:text-emerald-100 hover:border-[#059669] cursor-pointer disabled:opacity-50"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      {turns.length > 0 && (
        <div
          className={`space-y-2.5 overflow-y-auto pr-1 ${
            compact ? 'max-h-64' : 'max-h-96'
          }`}
        >
          {turns.map((turn) => (
            <div
              key={turn.id}
              className={`rounded-lg p-3 text-xs leading-relaxed ${
                turn.role === 'user'
                  ? 'bg-[#059669] text-white ml-6'
                  : 'bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] text-[#0A2E23] dark:text-slate-200 mr-2 space-y-2'
              }`}
            >
              {turn.role === 'model' && (
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7]">
                  <MessageSquare className="w-3 h-3" />
                  <span>JurisConnect AI Support</span>
                </div>
              )}
              <div className="whitespace-pre-wrap">{turn.text}</div>
              {turn.citations && turn.citations.length > 0 && (
                <div className="pt-2 border-t border-[#E0F3EB] dark:border-[#164638] space-y-1">
                  <p className="text-[10px] font-semibold text-[#B45309] dark:text-amber-400 flex items-center gap-1">
                    <BookOpenCheck className="w-3 h-3" />
                    <span>Grounded Statutory References:</span>
                  </p>
                  {turn.citations.map((cit) => (
                    <p
                      key={cit.id}
                      className="text-[11px] text-[#426357] dark:text-emerald-200/80"
                    >
                      • <strong>{cit.actTitle}</strong> ({cit.section})
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#059669] dark:text-[#6EE7B7] px-2 py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Consulting Gemini AI &amp; Bangladesh Legal Corpus...</span>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center justify-between gap-2 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
          <span>{errorMsg}</span>
          {lastFailedQuestion && (
            <button
              type="button"
              onClick={() => sendQuestion(lastFailedQuestion)}
              disabled={loading}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white dark:bg-[#0B261E] border border-red-200 dark:border-red-700 rounded cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            lang === 'bn'
              ? 'আপনার আইনি সহায়তা প্রশ্ন বাংলায় বা ইংরেজিতে লিখুন...'
              : 'Ask AI Legal Support a question in English or বাংলা...'
          }
          className="flex-1 px-3 py-2 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
          required
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 2}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50 shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          <span>Ask AI</span>
        </button>
      </form>
    </div>
  );
};
