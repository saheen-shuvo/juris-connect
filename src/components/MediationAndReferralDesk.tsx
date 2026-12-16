import React, { useState } from 'react';
import {
  Handshake,
  Calendar,
  CheckCircle2,
  ArrowRightLeft,
  Scale,
  Loader2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { COPY, type Lang } from '../lib/i18n';
import type {
  CaseReferral,
  LegalCase,
  MediationMode,
  MediationSession,
  UserProfile,
} from '../types/legalbd';
import {
  respondToReferral,
  scheduleMediationSession,
  updateMediationSession,
} from '../lib/caseService';
import { celebrateResolution } from '../lib/confetti';

interface MediationAndReferralDeskProps {
  lang: Lang;
  user: User;
  profile: UserProfile;
  cases: LegalCase[];
  mediations: MediationSession[];
  referrals: CaseReferral[];
  staffRoster: UserProfile[];
  isAdminUser: boolean;
}

export const MediationAndReferralDesk: React.FC<MediationAndReferralDeskProps> = ({
  lang,
  user,
  profile,
  cases,
  mediations,
  referrals,
  staffRoster,
  isAdminUser,
}) => {
  const t = COPY[lang];
  const [imgFailed, setImgFailed] = useState(false);

  const [caseId, setCaseId] = useState(cases[0]?.id || '');
  const [mediatorUid, setMediatorUid] = useState('');
  const [scheduledAt, setScheduledAt] = useState('2026-11-29 10:30 AM');
  const [mode, setMode] = useState<MediationMode>('Hybrid Video');
  const [scheduling, setScheduling] = useState(false);

  const [settlementDrafts, setSettlementDrafts] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const canManage =
    isAdminUser ||
    profile.role === 'dlao' ||
    profile.role === 'mediator' ||
    profile.role === 'case_support' ||
    profile.role === 'chairman';
  const mediators = staffRoster.filter(
    (s) => s.role === 'mediator' || s.role === 'dlao' || s.role === 'lawyer'
  );

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCase = cases.find((c) => c.id === caseId) || cases[0];
    if (!targetCase) return;
    setActionError('');
    setScheduling(true);
    try {
      const chosenMed = mediators.find((m) => m.uid === mediatorUid);
      await scheduleMediationSession({
        caseItem: targetCase,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        mediatorUid: chosenMed?.uid || user.uid,
        mediatorName: chosenMed?.displayName || profile.displayName || 'NLASO Panel Mediator',
        scheduledAt,
        mode,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to schedule mediation session.');
    } finally {
      setScheduling(false);
    }
  };

  const handleSettle = async (session: MediationSession) => {
    setActionError('');
    setUpdatingId(session.id);
    try {
      const terms =
        settlementDrafts[session.id]?.trim() ||
        'Mutual dispute settlement agreed and recorded by DLAO Panel Mediator with voluntary consent of both parties.';
      await updateMediationSession({
        session,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        updates: {
          status: 'Settled',
          respondentConfirmed: true,
          settlementTerms: terms,
        },
      });
      celebrateResolution();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to finalize mediation settlement.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleConfirm = async (
    session: MediationSession,
    field: 'citizenConfirmed' | 'respondentConfirmed'
  ) => {
    setActionError('');
    setUpdatingId(session.id);
    try {
      await updateMediationSession({
        session,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
        updates: { [field]: !session[field] },
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update attendance acknowledgement.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleReferralAction = async (
    referral: CaseReferral,
    status: 'Accepted' | 'Completed' | 'Declined'
  ) => {
    setActionError('');
    setUpdatingId(referral.id);
    try {
      await respondToReferral({
        referral,
        newStatus: status,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
      });
      if (status === 'Accepted' || status === 'Completed') {
        celebrateResolution();
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update inter-district referral.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-10 pb-12">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl overflow-hidden">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[#059669] dark:text-[#6EE7B7] mb-1">
              Alternative Dispute Resolution · Portal Attendance &amp; Notes · Inter-District Transfers
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0A2E23] dark:text-white tracking-tight mb-3">
              {t.mediationTitle}
            </h2>
            <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed max-w-xl">
              Schedule in-person or hybrid ADR sessions, record voluntary portal attendance acknowledgements and settlement notes, and manage inter-district referrals without losing the Unified Case ID.
            </p>
          </div>
          <div className="flex flex-wrap gap-6 pt-6 mt-6 border-t border-[#CBECE0] dark:border-[#164638] text-xs font-mono tabular-nums">
            <div>
              <span className="text-[#547A6C] dark:text-emerald-200/70 block font-sans">Active Mediations</span>
              <span className="text-lg font-bold text-[#0A2E23] dark:text-white">{mediations.length}</span>
            </div>
            <div>
              <span className="text-[#547A6C] dark:text-emerald-200/70 block font-sans">Settled Cases</span>
              <span className="text-lg font-bold text-[#059669] dark:text-[#6EE7B7]">
                {mediations.filter((m) => m.status === 'Settled').length}
              </span>
            </div>
            <div>
              <span className="text-[#547A6C] dark:text-emerald-200/70 block font-sans">Inter-District Referrals</span>
              <span className="text-lg font-bold text-[#B45309] dark:text-amber-400">{referrals.length}</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 min-h-[220px] bg-[#E6F7F0] dark:bg-[#103228]">
          {!imgFailed ? (
            <img
              src="/src/assets/images/mediation_resolution_room_1795179097684.jpg"
              alt="JurisConnect Mediation and Dispute Resolution Chamber"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-[#0A2E23] text-white">
              <Scale className="w-10 h-10" />
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div className="text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl p-3">
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {canManage && (
          <form
            onSubmit={handleSchedule}
            className="lg:col-span-4 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 sm:p-6 space-y-4"
          >
          <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#059669]" />
            <span>Schedule Mediation Session</span>
          </h3>

          <div>
            <label className="block text-xs text-[#426357] dark:text-emerald-100/80 mb-1">Select Case</label>
            <select
              value={caseId || cases[0]?.id || ''}
              onChange={(e) => setCaseId(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
              required
            >
              {cases.length === 0 ? (
                <option value="">No active cases available</option>
              ) : (
                cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.caseCode} — {c.title.slice(0, 42)}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#426357] dark:text-emerald-100/80 mb-1">Assign Mediator</label>
            <select
              value={mediatorUid}
              onChange={(e) => setMediatorUid(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
            >
              <option value="">NLASO Panel Mediator (Self / Default)</option>
              {mediators.map((m) => (
                <option key={m.uid} value={m.uid}>
                  {m.displayName} ({m.district})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#426357] dark:text-emerald-100/80 mb-1">Session Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as MediationMode)}
                className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
              >
                <option value="Hybrid Video">Hybrid Video</option>
                <option value="In-Person DLAO">In-Person DLAO</option>
                <option value="UDC Room">UDC Room</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#426357] dark:text-emerald-100/80 mb-1">Date &amp; Time</label>
              <input
                type="text"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg font-mono dark:text-white"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={scheduling || cases.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
          >
            {scheduling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Handshake className="w-3.5 h-3.5" />}
            <span>Schedule Mediation</span>
          </button>
        </form>
        )}

        <div className={`${canManage ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
          <h3 className="text-lg font-bold text-[#0A2E23] dark:text-white">Live Mediation Sessions</h3>
          {mediations.length === 0 ? (
            <div className="bg-white dark:bg-[#0B261E] border border-dashed border-[#CBECE0] dark:border-[#1D5242] rounded-2xl p-8 text-center text-xs text-[#547A6C] dark:text-emerald-200/70">
              No mediation sessions scheduled yet. Schedule one on the left or seed demo cases from the Citizen Portal.
            </div>
          ) : (
            <div className="space-y-4">
              {mediations.map((m) => (
                <div
                  key={m.id}
                  className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
                        {m.caseCode} · {m.district}
                      </span>
                      <h4 className="text-base font-bold text-[#0A2E23] dark:text-white mt-0.5">
                        Mediator: {m.mediatorName}
                      </h4>
                    </div>
                    <div className="sm:text-right">
                      <span className="text-xs font-semibold text-[#0A2E23] dark:text-slate-200">
                        {m.status} · {m.mode}
                      </span>
                      <p className="text-xs font-mono text-[#547A6C] dark:text-emerald-200/70">{m.scheduledAt}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#426357] dark:text-emerald-100/80">
                    <span>
                      Citizen Portal Attendance: {m.citizenConfirmed ? 'Acknowledged' : 'Awaiting'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Respondent Attendance: {m.respondentConfirmed ? 'Recorded' : 'Pending'}
                    </span>
                  </div>

                  {m.settlementTerms && (
                    <div className="bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl p-3.5 text-xs text-[#0A2E23] dark:text-slate-200">
                      <span className="font-semibold text-[#059669] dark:text-[#6EE7B7] block mb-1">
                        Recorded Mediation Notes &amp; Terms (Subject to Physical/DLAO Verification)
                      </span>
                      {m.settlementTerms}
                    </div>
                  )}

                  {m.status !== 'Settled' && (
                    <div className="space-y-3 pt-2 border-t border-[#E0F3EB] dark:border-[#164638]">
                      <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70">
                        Portal confirmations record voluntary attendance intent only; legal settlements require review by the assigned DLAO / Mediator.
                      </p>
                      {canManage && (
                        <textarea
                          rows={2}
                          value={settlementDrafts[m.id] || ''}
                          onChange={(e) =>
                            setSettlementDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                          }
                          placeholder="Document mediator notes, settlement terms & follow-up obligations..."
                          className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                        />
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleConfirm(m, 'citizenConfirmed')}
                          disabled={updatingId === m.id}
                          className="px-3 py-1.5 text-xs font-medium bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] dark:hover:bg-[#164638] text-[#0A2E23] dark:text-slate-200 rounded-lg cursor-pointer"
                        >
                          {m.citizenConfirmed
                            ? 'Attendance Acknowledged ✓'
                            : 'Acknowledge Voluntary Attendance'}
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleConfirm(m, 'respondentConfirmed')}
                              disabled={updatingId === m.id}
                              className="px-3 py-1.5 text-xs font-medium bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] dark:hover:bg-[#164638] text-[#0A2E23] dark:text-slate-200 rounded-lg cursor-pointer"
                            >
                              {m.respondentConfirmed
                                ? 'Respondent Recorded ✓'
                                : 'Mark Respondent Present'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSettle(m)}
                              disabled={updatingId === m.id}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Record Settled Outcome</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <section className="space-y-4 border-t border-[#CBECE0] dark:border-[#164638] pt-8">
        <div>
          <h3 className="text-xl font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-[#B45309]" />
            <span>{t.referralTitle}</span>
          </h3>
          <p className="text-xs text-[#426357] dark:text-emerald-100/80 mt-1">
            Initiate transfers inside Case Desk; receive and acknowledge incoming inter-district case packages below.
          </p>
        </div>

        {referrals.length === 0 ? (
          <div className="bg-white dark:bg-[#0B261E] border border-dashed border-[#CBECE0] dark:border-[#1D5242] rounded-2xl p-8 text-center text-xs text-[#547A6C] dark:text-emerald-200/70">
            No active inter-district referrals.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {referrals.map((r) => (
              <div
                key={r.id}
                className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-5 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    {r.caseCode}
                  </span>
                  <span className="font-semibold text-[#B45309] dark:text-amber-400">{r.status}</span>
                </div>
                <p className="text-sm font-bold text-[#0A2E23] dark:text-white">
                  {r.fromDistrict} DLAO → {r.toDistrict} DLAO
                </p>
                <p className="text-xs text-[#426357] dark:text-emerald-100/80 leading-relaxed">{r.reason}</p>
                <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">
                  Requested by {r.requestedByName}
                  {r.acknowledgedByName ? ` · Acknowledged by ${r.acknowledgedByName}` : ''}
                </p>
                {canManage && r.status === 'Pending' && (
                  <div className="flex flex-wrap gap-2 pt-2">
                    <button
                      type="button"
                      disabled={updatingId === r.id}
                      onClick={() => handleReferralAction(r, 'Accepted')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      Accept &amp; Transfer Case
                    </button>
                    <button
                      type="button"
                      disabled={updatingId === r.id}
                      onClick={() => handleReferralAction(r, 'Declined')}
                      className="px-3 py-1.5 text-xs font-medium text-stone-700 dark:text-slate-200 bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] dark:hover:bg-[#164638] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                )}
                {canManage && r.status === 'Accepted' && (
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      disabled={updatingId === r.id}
                      onClick={() => handleReferralAction(r, 'Completed')}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065F46] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      Mark Transfer Completed
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
