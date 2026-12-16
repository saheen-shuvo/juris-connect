import React, { useState } from 'react';
import {
  BarChart3,
  ShieldAlert,
  Users,
  FileSearch,
  Sparkles,
  Send,
  Loader2,
  ClipboardList,
  Upload,
  BookOpenCheck,
  AlertCircle,
  CheckCircle2,
  FileScan,
  Download,
  RotateCcw,
  Briefcase,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { COPY, type Lang } from '../lib/i18n';
import {
  BD_DISTRICTS,
  type AuditLog,
  type BanglaIntakeResult,
  type CommitteeDecision,
  type CommitteeExceptionType,
  type DocumentOcrResult,
  type LegalCase,
  type MediationSession,
  type RagResponse,
  type UserProfile,
  type UserRole,
} from '../types/legalbd';
import { requestAiJson } from '../lib/aiClient';
import {
  createCommitteeDecision,
  updateUserRoleByAdmin,
  deleteUserByAdmin,
  type AdminDirectoryErrorKind,
} from '../lib/caseService';
import { filterAdminUsers, paginateItems } from '../lib/permissions';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../lib/firebase';
import {
  MAX_INLINE_OCR_BYTES,
  validateFileForCaseStorage,
} from '../lib/storageValidation';
import { CaseAiSupportPanel } from './CaseAiSupportPanel';
import { EvalAndDemoConsole } from './EvalAndDemoConsole';
import {
  BangladeshCivicSeal,
  NlasoInstitutionalSeal,
} from './OfficialEmblems';

interface SupervisoryConsoleProps {
  lang: Lang;
  user: User;
  profile: UserProfile;
  cases: LegalCase[];
  mediations: MediationSession[];
  decisions: CommitteeDecision[];
  auditLogs: AuditLog[];
  allUsers: UserProfile[];
  allUsersLoading?: boolean;
  allUsersError?: string | null;
  allUsersErrorKind?: AdminDirectoryErrorKind | null;
  onRefreshAllUsers?: () => void;
  isAdminUser: boolean;
}

export const SupervisoryConsole: React.FC<SupervisoryConsoleProps> = ({
  lang,
  user,
  profile,
  cases,
  mediations,
  decisions,
  auditLogs,
  allUsers,
  allUsersLoading = false,
  allUsersError = null,
  allUsersErrorKind = null,
  onRefreshAllUsers,
  isAdminUser,
}) => {
  const t = COPY[lang];

  const [decTitle, setDecTitle] = useState('');
  const [decDistrict, setDecDistrict] = useState<string>('Dhaka');
  const [decDate, setDecDate] = useState('2026-11-22');
  const [decType, setDecType] = useState<CommitteeExceptionType>('Committee Resolution');
  const [decResolution, setDecResolution] = useState('');
  const [savingDec, setSavingDec] = useState(false);

  const [decError, setDecError] = useState('');
  const [roleError, setRoleError] = useState('');
  const [roleNotice, setRoleNotice] = useState('');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [provisionUid, setProvisionUid] = useState('');
  const [provisionName, setProvisionName] = useState('');
  const [provisionDistrict, setProvisionDistrict] = useState<string>('Dhaka');
  const [provisionRole, setProvisionRole] = useState<UserRole>('udc');
  const [provisioningUser, setProvisioningUser] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<string>('all');
  const [userDistrictFilter, setUserDistrictFilter] = useState<string>('all');
  const [userPage, setUserPage] = useState<number>(1);
  const [deletingUser, setDeletingUser] = useState<UserProfile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteConfirm = async () => {
    if (!deletingUser || !isAdminUser) return;
    setIsDeleting(true);
    setRoleError('');
    setRoleNotice('');
    try {
      await deleteUserByAdmin(deletingUser.uid);
      setRoleNotice(`Successfully deleted user account: ${deletingUser.displayName} (${deletingUser.uid})`);
      setDeletingUser(null);
      onRefreshAllUsers?.();
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Unable to delete user account.');
    } finally {
      setIsDeleting(false);
    }
  };

  const isBootstrappedAdmin = Boolean(
    user.emailVerified &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  const canSupervise =
    isAdminUser || profile.role === 'dlao' || profile.role === 'chairman';

  const districtBreakdown = Object.entries(
    cases.reduce<
      Record<string, { total: number; resolved: number; urgent: number; pending: number }>
    >((acc, c) => {
      if (!acc[c.district]) {
        acc[c.district] = { total: 0, resolved: 0, urgent: 0, pending: 0 };
      }
      acc[c.district].total += 1;
      if (c.status === 'Resolved') acc[c.district].resolved += 1;
      else acc[c.district].pending += 1;
      if (c.priority === 'Urgent') acc[c.district].urgent += 1;
      return acc;
    }, {})
  );

  const lawyerWorkload = Object.entries(
    cases.reduce<
      Record<string, { name: string; total: number; urgent: number; resolved: number }>
    >((acc, c) => {
      const key = c.assignedLawyerName?.trim();
      if (!key) return acc;
      if (!acc[key]) {
        acc[key] = { name: key, total: 0, urgent: 0, resolved: 0 };
      }
      acc[key].total += 1;
      if (c.status === 'Resolved') acc[key].resolved += 1;
      if (c.priority === 'Urgent' && c.status !== 'Resolved') acc[key].urgent += 1;
      return acc;
    }, {})
  );

  const handleExportOversightCsv = () => {
    const header = [
      'District',
      'Total Cases',
      'Open/Active',
      'Urgent',
      'Resolved',
      'Resolution Rate %',
    ];
    const rows = districtBreakdown.map(([dist, stats]) => {
      const rate = stats.total > 0 ? Math.round((stats.resolved / stats.total) * 100) : 0;
      return [dist, stats.total, stats.pending, stats.urgent, stats.resolved, `${rate}%`];
    });
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jurisconnect-oversight-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decTitle.trim() || !decResolution.trim()) return;
    setDecError('');
    setSavingDec(true);
    try {
      await createCommitteeDecision({
        title: decTitle.trim(),
        district: decDistrict,
        meetingDate: decDate,
        resolution: decResolution.trim(),
        exceptionType: decType,
        actorUid: user.uid,
        actorName: profile.displayName,
        actorRole: profile.role,
      });
      setDecTitle('');
      setDecResolution('');
    } catch (err) {
      setDecError(err instanceof Error ? err.message : 'Unable to record committee decision.');
    } finally {
      setSavingDec(false);
    }
  };

  const districtFilterOptions = Array.from(
    new Set<string>([
      ...BD_DISTRICTS,
      ...allUsers.map((u) => (u.district || '').trim()).filter(Boolean),
    ])
  ).sort((a, b) => a.localeCompare(b));

  const filteredUsers = filterAdminUsers(allUsers, {
    search: userSearch,
    role: userRoleFilter,
    district: userDistrictFilter,
  });

  const paginatedUsers = paginateItems(filteredUsers, userPage, 15);

  const handleRoleChange = async (targetUid: string, newRole: UserRole) => {
    if (!isAdminUser) {
      setRoleError('Only verified administrators can modify user roles.');
      return;
    }
    setRoleError('');
    setRoleNotice('');
    setUpdatingUid(targetUid);
    try {
      await updateUserRoleByAdmin({
        targetUid,
        newRole,
        actorUid: user.uid,
        actorName: profile.displayName,
      });
      setRoleNotice(`Updated role to "${newRole}" via verified admin provisioning.`);
      onRefreshAllUsers?.();
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Unable to update user role.');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleProvisionByUid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminUser) {
      setRoleError('Only verified administrators can provision user roles.');
      return;
    }
    const cleanUid = provisionUid.trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(cleanUid)) {
      setRoleError('Please enter a valid Firebase User UID.');
      return;
    }
    setRoleError('');
    setRoleNotice('');
    setProvisioningUser(true);
    try {
      await updateUserRoleByAdmin({
        targetUid: cleanUid,
        newRole: provisionRole,
        displayName: provisionName.trim() || undefined,
        district: provisionDistrict,
        actorUid: user.uid,
        actorName: profile.displayName,
      });
      setRoleNotice(`Provisioned "${cleanUid}" with role "${provisionRole}" (${provisionDistrict}).`);
      setProvisionUid('');
      setProvisionName('');
      onRefreshAllUsers?.();
    } catch (err) {
      setRoleError(err instanceof Error ? err.message : 'Unable to provision user profile.');
    } finally {
      setProvisioningUser(false);
    }
  };

  return (
    <div className="space-y-10 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#CBECE0] dark:border-[#164638] pb-5">
        <div className="flex items-center gap-3.5">
          <NlasoInstitutionalSeal className="w-11 h-11 shrink-0 hidden sm:flex" />
          <div>
            <p className="text-xs font-medium text-[#059669] dark:text-[#6EE7B7] mb-1">
              NLASO Monitoring · District Chairman Supervision · Audit Trail
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0A2E23] dark:text-white tracking-tight">
              {t.supervisoryTitle}
            </h2>
          </div>
        </div>
        {canSupervise && (
          <button
            type="button"
            onClick={handleExportOversightCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] hover:bg-[#ECFDF5] dark:hover:bg-[#103228] rounded-lg text-[#0A2E23] dark:text-emerald-100 cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#059669]" />
            <span>Export Oversight CSV</span>
          </button>
        )}
      </div>

      {/* Formal Supervisory Hall Visual Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl overflow-hidden shadow-xs">
        <div className="lg:col-span-4 h-36 lg:h-auto min-h-[140px] bg-gradient-to-br from-[#064E3B] to-[#059669] flex items-center justify-center">
          <img
            src="/src/assets/images/supervisory_committee_hall_1797399441788.jpg"
            alt="District Legal Aid Committee supervisory conference hall"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="lg:col-span-8 p-5 sm:p-6 flex flex-col justify-center space-y-1.5">
          <p className="text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
            District Legal Aid Committee &amp; NLASO Oversight
          </p>
          <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
            Monitor district caseload resolution metrics, record formal committee resolutions under the Legal Aid Services Act 2000, and inspect immutable RBAC audit trails.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-5">
          <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">Total Active &amp; Filed Cases</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0A2E23] dark:text-white">{cases.length}</p>
        </div>
        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-5">
          <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">Resolved / Settled</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#059669] dark:text-[#6EE7B7]">
            {cases.filter((c) => c.status === 'Resolved').length}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-5">
          <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">ADR Mediation Sessions</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#B45309] dark:text-amber-400">
            {mediations.length}
          </p>
        </div>
        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-xl p-5">
          <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 mb-1">Recorded Audit Events</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#0A2E23] dark:text-white">
            {auditLogs.length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-6 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-5">
          <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#059669]" />
            <span>District-Level Case Monitoring</span>
          </h3>
          {districtBreakdown.length === 0 ? (
            <p className="text-xs text-[#547A6C] dark:text-emerald-200/70 py-6">No district case metrics recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#CBECE0] dark:border-[#164638] text-[#547A6C] dark:text-emerald-200/70 text-left">
                    <th className="py-2 font-medium">District</th>
                    <th className="py-2 font-medium text-right">Cases</th>
                    <th className="py-2 font-medium text-right">Active</th>
                    <th className="py-2 font-medium text-right">Urgent</th>
                    <th className="py-2 font-medium text-right">Resolved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E0F3EB] dark:divide-[#164638]">
                  {districtBreakdown.map(([dist, stats]) => (
                    <tr key={dist} className="hover:bg-[#ECFDF5] dark:hover:bg-[#103228]/70">
                      <td className="py-2.5 font-medium text-[#0A2E23] dark:text-slate-200">{dist}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{stats.total}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#426357] dark:text-emerald-100/80">
                        {stats.pending}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#DC2626] dark:text-rose-400">
                        {stats.urgent}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#059669] dark:text-[#6EE7B7]">
                        {stats.resolved}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="pt-4 border-t border-[#CBECE0] dark:border-[#164638] space-y-2.5">
            <h4 className="text-xs font-bold text-[#0A2E23] dark:text-white flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#059669]" />
              <span>Panel Lawyer Assignment Workload</span>
            </h4>
            {lawyerWorkload.length === 0 ? (
              <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">
                No panel lawyers assigned to active cases yet.
              </p>
            ) : (
              <div className="space-y-1.5">
                {lawyerWorkload.map(([, lw]) => (
                  <div
                    key={lw.name}
                    className="flex flex-wrap items-center justify-between gap-1.5 text-xs bg-[#F3FBF7] dark:bg-[#103228] px-3 py-2 rounded-lg"
                  >
                    <span className="font-medium text-[#0A2E23] dark:text-white">{lw.name}</span>
                    <span className="font-mono text-[11px] text-[#426357] dark:text-emerald-100/80">
                      Total: {lw.total} · Urgent Open: {lw.urgent} · Resolved: {lw.resolved}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#B45309]" />
            <span>District Committee Decisions &amp; Exceptions</span>
          </h3>

          {canSupervise && (
            <form onSubmit={handleCreateDecision} className="space-y-3 pb-4 border-b border-[#CBECE0] dark:border-[#164638]">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={decDistrict}
                  onChange={(e) => setDecDistrict(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                >
                  {BD_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={decType}
                  onChange={(e) => setDecType(e.target.value as CommitteeExceptionType)}
                  className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                >
                  <option value="Committee Resolution">Committee Resolution</option>
                  <option value="Overdue Escalation">Overdue Escalation</option>
                  <option value="Citizen Complaint">Citizen Complaint</option>
                  <option value="Policy Directive">Policy Directive</option>
                </select>
                <input
                  type="date"
                  value={decDate}
                  onChange={(e) => setDecDate(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg font-mono dark:text-white"
                />
              </div>
              <input
                type="text"
                value={decTitle}
                onChange={(e) => setDecTitle(e.target.value)}
                placeholder="Decision or exception title..."
                className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                required
              />
              <textarea
                rows={2}
                value={decResolution}
                onChange={(e) => setDecResolution(e.target.value)}
                placeholder="Committee resolution or supervisory directive..."
                className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                required
              />
              <button
                type="submit"
                disabled={savingDec}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] dark:bg-[#059669] dark:hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingDec ? 'Recording...' : 'Record Committee Decision'}
              </button>
              {decError && (
                <p className="text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-2.5">
                  {decError}
                </p>
              )}
            </form>
          )}

          <div className="space-y-3 max-h-64 overflow-y-auto">
            {decisions.length === 0 ? (
              <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">No committee decisions logged yet.</p>
            ) : (
              decisions.map((d) => (
                <div key={d.id} className="text-xs border-b border-[#E0F3EB] dark:border-[#164638] pb-3">
                  <div className="flex items-center justify-between text-[#547A6C] dark:text-emerald-200/70 mb-0.5">
                    <span>
                      {d.district} · {d.exceptionType}
                    </span>
                    <span className="font-mono">{d.meetingDate}</span>
                  </div>
                  <p className="font-semibold text-[#0A2E23] dark:text-white">{d.title}</p>
                  <p className="text-[#426357] dark:text-emerald-100/80 mt-0.5">{d.resolution}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {(isAdminUser || canSupervise) && (
        <section className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#059669]" />
                <span>
                  {isAdminUser ? 'RBAC Role Management' : 'Registered Legal Aid Personnel Directory'} (
                  {allUsers.length} Profiles)
                </span>
              </h3>
              {isAdminUser && (
                <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/70 mt-1">
                  Lists all existing Firestore user profiles across all districts and roles. Auth-only accounts appear once they first sign in or after provisioning their UID below.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-[#547A6C] dark:text-emerald-200/70">
                {isAdminUser ? 'Admin Verified Access' : 'Chairman / DLAO Supervisory View'}
              </span>
              {onRefreshAllUsers && (
                <button
                  type="button"
                  onClick={onRefreshAllUsers}
                  disabled={allUsersLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] hover:bg-[#ECFDF5] dark:hover:bg-[#164638] rounded-lg text-[#0A2E23] dark:text-emerald-100 cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className={`w-3.5 h-3.5 text-[#059669] ${allUsersLoading ? 'animate-spin' : ''}`} />
                  <span>{allUsersLoading ? 'Refreshing...' : 'Refresh'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-4">
            {isAdminUser && (
              <form
                onSubmit={handleProvisionByUid}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3"
              >
                <input
                  type="text"
                  value={provisionUid}
                  onChange={(e) => setProvisionUid(e.target.value)}
                  placeholder="Firebase Auth UID (e.g. for missing profile)"
                  className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg font-mono dark:text-white"
                  required
                />
                <input
                  type="text"
                  value={provisionName}
                  onChange={(e) => setProvisionName(e.target.value)}
                  placeholder="Full Name (optional)"
                  className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
                <select
                  value={provisionDistrict}
                  onChange={(e) => setProvisionDistrict(e.target.value)}
                  className="sm:col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                >
                  {BD_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  value={provisionRole}
                  onChange={(e) => setProvisionRole(e.target.value as UserRole)}
                  className="sm:col-span-1 px-2 py-1.5 text-xs bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                >
                  <option value="citizen">citizen</option>
                  <option value="udc">udc</option>
                  <option value="dlao">dlao</option>
                  <option value="lawyer">lawyer</option>
                  <option value="chairman">chairman</option>
                  <option value="case_support">case_support</option>
                  <option value="mediator">mediator</option>
                  {isBootstrappedAdmin && <option value="admin">admin</option>}
                </select>
                <button
                  type="submit"
                  disabled={provisioningUser}
                  className="sm:col-span-2 px-3 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {provisioningUser ? 'Saving...' : 'Provision UID'}
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
              <div className="sm:col-span-5 relative">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    setUserPage(1);
                  }}
                  placeholder="Search by name, email, or Firebase UID..."
                  className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                />
              </div>
              <div className="sm:col-span-3">
                <select
                  value={userRoleFilter}
                  onChange={(e) => {
                    setUserRoleFilter(e.target.value);
                    setUserPage(1);
                  }}
                  aria-label="Filter directory by role"
                  className="w-full px-2.5 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                >
                  <option value="all">All Roles</option>
                  <option value="citizen">citizen</option>
                  <option value="udc">udc</option>
                  <option value="dlao">dlao</option>
                  <option value="lawyer">lawyer</option>
                  <option value="chairman">chairman</option>
                  <option value="case_support">case_support</option>
                  <option value="mediator">mediator</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <select
                  value={userDistrictFilter}
                  onChange={(e) => {
                    setUserDistrictFilter(e.target.value);
                    setUserPage(1);
                  }}
                  aria-label="Filter directory by district"
                  className="w-full px-2.5 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
                >
                  <option value="all">All Districts</option>
                  {districtFilterOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 text-right text-[11px] font-mono text-[#547A6C] dark:text-emerald-200/70">
                Showing {filteredUsers.length} of {allUsers.length}
              </div>
            </div>

            {allUsersError && (
              <div className="rounded-lg bg-[#FEF2F2] dark:bg-red-950/40 border border-[#FECACA] dark:border-red-800 px-3 py-2.5 text-xs text-[#DC2626] dark:text-rose-300 flex items-center justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      {allUsersErrorKind === 'unauthenticated'
                        ? 'Session Authentication Required (HTTP 401)'
                        : allUsersErrorKind === 'unauthorized'
                          ? 'Directory Access Denied (HTTP 403)'
                          : 'User Directory Backend Loading Error'}
                    </p>
                    <p>{allUsersError}</p>
                  </div>
                </div>
                {onRefreshAllUsers && (
                  <button
                    type="button"
                    onClick={onRefreshAllUsers}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-[#0B261E] border border-[#FECACA] dark:border-red-700 rounded-md hover:bg-red-50 cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {roleError && (
              <div className="rounded-lg bg-[#FEF2F2] dark:bg-red-950/40 border border-[#FECACA] dark:border-red-800 px-3 py-2 text-xs text-[#DC2626] dark:text-rose-300">
                {roleError}
              </div>
            )}
            {roleNotice && (
              <div className="rounded-lg bg-[#ECFDF5] dark:bg-emerald-950/40 border border-[#A7F3D0] dark:border-emerald-700 px-3 py-2 text-xs text-[#059669] dark:text-[#6EE7B7]">
                {roleNotice}
              </div>
            )}

            {allUsersLoading && allUsers.length === 0 ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#547A6C] dark:text-emerald-200/70">
                <Loader2 className="w-4 h-4 animate-spin text-[#059669]" />
                <span>Loading user directory from Firestore...</span>
              </div>
            ) : allUsersError && allUsers.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#991B1B] dark:text-rose-200 border border-dashed border-[#FECACA] dark:border-red-800/70 bg-[#FEF2F2]/40 dark:bg-red-950/20 rounded-xl px-4">
                {allUsersErrorKind === 'unauthorized' || allUsersErrorKind === 'unauthenticated'
                  ? 'Directory listing could not be displayed because authorization failed. Please ensure your account session is verified and authorized.'
                  : 'Directory profiles could not be retrieved right now due to a server or Firestore connection error. Use Retry above once connectivity recovers.'}
              </div>
            ) : allUsers.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#547A6C] dark:text-emerald-200/70 border border-dashed border-[#CBECE0] dark:border-[#1D5242] rounded-xl px-4">
                No Firestore user profiles found yet. Users appear automatically after signing in for the first time or when provisioned by UID above.
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#547A6C] dark:text-emerald-200/70 border border-dashed border-[#CBECE0] dark:border-[#1D5242] rounded-xl px-4 space-y-2">
                <p>No user profiles match the current search or filter criteria.</p>
                <button
                  type="button"
                  onClick={() => {
                    setUserSearch('');
                    setUserRoleFilter('all');
                    setUserDistrictFilter('all');
                    setUserPage(1);
                  }}
                  className="px-3 py-1 text-xs font-medium text-[#059669] bg-[#ECFDF5] dark:bg-[#103228] border border-[#A7F3D0] dark:border-[#1D5242] rounded-md cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto space-y-3">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#CBECE0] dark:border-[#164638] text-[#547A6C] dark:text-emerald-200/70 text-left">
                      <th className="py-2 pr-3 font-medium">Name &amp; Firebase UID</th>
                      {isAdminUser && <th className="py-2 pr-3 font-medium">Email</th>}
                      <th className="py-2 pr-3 font-medium">District</th>
                      <th className="py-2 pr-3 font-medium">Bar / Specialization</th>
                      <th className="py-2 font-medium text-right">Assigned Role</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E0F3EB] dark:divide-[#164638]">
                    {paginatedUsers.items.map((u) => {
                      const isSelfBootstrapped = isBootstrappedAdmin && u.uid === user.uid;
                      const canEditTarget =
                        isAdminUser &&
                        !isSelfBootstrapped &&
                        (isBootstrappedAdmin || u.role !== 'admin');
                      return (
                        <tr key={u.uid} className="hover:bg-[#F3FBF7] dark:hover:bg-[#103228]/60">
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-[#0A2E23] dark:text-white flex items-center gap-1.5">
                              <span>{u.displayName}</span>
                              {u.uid === user.uid && (
                                <span className="px-1.5 py-0.5 text-[10px] font-mono bg-[#ECFDF5] dark:bg-[#103228] text-[#059669] dark:text-[#6EE7B7] border border-[#A7F3D0] dark:border-[#1D5242] rounded">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[11px] text-[#547A6C] dark:text-emerald-200/70 break-all">
                              {u.uid}
                            </div>
                          </td>
                          {isAdminUser && (
                            <td className="py-2.5 pr-3 text-[#426357] dark:text-emerald-100/80">
                              {u.email ? (
                                <span className="font-mono text-[11px]">{u.email}</span>
                              ) : (
                                <span className="text-[11px] text-[#547A6C] dark:text-emerald-200/50 italic">
                                  Not recorded
                                </span>
                              )}
                            </td>
                          )}
                          <td className="py-2.5 pr-3 text-[#426357] dark:text-emerald-100/80">
                            {u.district}
                          </td>
                          <td className="py-2.5 pr-3 text-[#547A6C] dark:text-emerald-200/70">
                            {u.barCouncilId || u.specialization || 'General'}
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {canEditTarget ? (
                                <>
                                  <select
                                    value={u.role}
                                    disabled={updatingUid === u.uid}
                                    onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                                    className="px-2.5 py-1 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-md dark:text-white disabled:opacity-50"
                                  >
                                    <option value="citizen">citizen</option>
                                    <option value="dlao">dlao</option>
                                    <option value="udc">udc</option>
                                    <option value="lawyer">lawyer</option>
                                    <option value="chairman">chairman</option>
                                    <option value="case_support">case_support</option>
                                    <option value="mediator">mediator</option>
                                    {(isBootstrappedAdmin || u.role === 'admin') && (
                                      <option value="admin">admin</option>
                                    )}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingUser(u)}
                                    title="Delete User Account"
                                    className="p-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-md transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <span className="font-mono text-xs text-[#059669] dark:text-[#6EE7B7]">
                                  {u.role}
                                  {isSelfBootstrapped ? ' (primary)' : ''}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {paginatedUsers.totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 border-t border-[#E0F3EB] dark:border-[#164638] text-xs text-[#547A6C] dark:text-emerald-200/70">
                    <span className="font-mono">
                      Page {paginatedUsers.currentPage} of {paginatedUsers.totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={paginatedUsers.currentPage <= 1}
                        onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                        className="px-2.5 py-1 bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-md disabled:opacity-40 cursor-pointer"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={paginatedUsers.currentPage >= paginatedUsers.totalPages}
                        onClick={() =>
                          setUserPage((p) => Math.min(paginatedUsers.totalPages, p + 1))
                        }
                        className="px-2.5 py-1 bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-md disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {deletingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white dark:bg-[#0A2E23] border border-[#CBECE0] dark:border-[#1D5242] rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3 text-red-600 dark:text-red-400">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-semibold text-[#0A2E23] dark:text-white">
                Confirm Account Deletion
              </h3>
            </div>
            <div className="space-y-2 text-xs text-[#426357] dark:text-emerald-100/90">
              <p>
                You are about to permanently delete the following user account from Firebase Authentication and Firestore:
              </p>
              <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3 space-y-1 font-mono text-[11px]">
                <div><span className="font-semibold">Name:</span> {deletingUser.displayName}</div>
                <div><span className="font-semibold">UID:</span> {deletingUser.uid}</div>
                <div><span className="font-semibold">Email:</span> {deletingUser.email || 'Not recorded'}</div>
                <div><span className="font-semibold">Role:</span> {deletingUser.role}</div>
              </div>
              <p className="text-red-600 dark:text-red-400 font-medium">
                Warning: This action is permanent and cannot be undone.
              </p>
              <p className="text-[#547A6C] dark:text-emerald-200/70 text-[11px]">
                Note: Historical legal cases, mediation records, case documents, and audit logs will remain preserved for legal traceability and audit compliance.
              </p>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#CBECE0] dark:border-[#1D5242]">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeletingUser(null)}
                className="px-4 py-2 text-xs font-medium bg-gray-100 dark:bg-emerald-900/30 text-gray-700 dark:text-emerald-200 rounded-xl hover:bg-gray-200 dark:hover:bg-emerald-900/55 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteConfirm}
                className="px-4 py-2 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-md flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isDeleting ? 'Deleting Account...' : 'Permanently Delete Account'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <section className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
        <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#0A2E23] dark:text-[#6EE7B7]" />
          <span>Immutable Activity &amp; Audit Trail</span>
        </h3>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-[#547A6C] dark:text-emerald-200/70">No audit entries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#CBECE0] dark:border-[#164638] text-[#547A6C] dark:text-emerald-200/70 text-left">
                  <th className="py-2 font-medium">Action</th>
                  <th className="py-2 font-medium">Actor</th>
                  <th className="py-2 font-medium">Target</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E0F3EB] dark:divide-[#164638]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 font-mono text-[#059669] dark:text-[#6EE7B7] font-medium">{log.action}</td>
                    <td className="py-2 text-[#0A2E23] dark:text-slate-200">
                      {log.actorName} ({log.actorRole})
                    </td>
                    <td className="py-2 font-mono text-[#426357] dark:text-emerald-100/80">{log.targetId}</td>
                    <td className="py-2 text-[#426357] dark:text-emerald-100/80">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

interface AiLegalAssistantProps {
  lang: Lang;
  cases: LegalCase[];
  user?: User | null;
  profile?: UserProfile | null;
  onOpenAuth?: () => void;
}

export const AiLegalAssistant: React.FC<AiLegalAssistantProps> = ({
  lang,
  cases,
  user = null,
  profile = null,
  onOpenAuth,
}) => {
  const t = COPY[lang];
  const [aiTab, setAiTab] = useState<'bangla' | 'ocr' | 'rag' | 'support' | 'eval'>('bangla');

  // 1. Bangla-First AI Legal Understanding
  const [statement, setStatement] = useState('');
  const [intakeDistrict, setIntakeDistrict] = useState('Rajshahi');
  const [banglaResult, setBanglaResult] = useState<BanglaIntakeResult | null>(null);
  const [banglaLoading, setBanglaLoading] = useState(false);
  const [banglaError, setBanglaError] = useState('');

  // 2. Document Intelligence OCR
  const [ocrResult, setOcrResult] = useState<DocumentOcrResult | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState('');
  const [uploadedName, setUploadedName] = useState('');
  const [lastOcrFile, setLastOcrFile] = useState<File | null>(null);

  // 3. Bangladesh Legal RAG
  const [ragQuery, setRagQuery] = useState('');
  const [ragResult, setRagResult] = useState<RagResponse | null>(null);
  const [ragLoading, setRagLoading] = useState(false);
  const [ragError, setRagError] = useState('');

  const isEvalAuthorized = Boolean(
    user &&
      profile &&
      ['admin', 'chairman', 'dlao', 'case_support', 'lawyer'].includes(profile.role)
  );

  const loadRuralDemoNarrative = () => {
    setIntakeDistrict('Rajshahi');
    setStatement(
      'আমার নাম আমেনা বেগম, গ্রাম: বাঘা, জেলা: রাজশাহী। আমার স্বামী করিম মিয়া গত ৮ মাস ধরে আমার ও আমাদের ৫ বছরের সন্তানের কোনো ভরণপোষণ দিচ্ছেন না এবং আমাকে বাড়ি থেকে বের করে দিয়েছেন। আমার কাছে কাবিননামার একটি কপি আছে কিন্তু ইউনিয়ন পরিষদের আয় সনদ এখনো সংগ্রহ করা হয়নি। আমাকে জরুরি আইনি সহায়তা দিন।'
    );
  };

  const executeBanglaIntake = async () => {
    if (!statement.trim() || banglaLoading) return;
    setBanglaError('');
    setBanglaLoading(true);
    try {
      const data = await requestAiJson<BanglaIntakeResult>('/api/ai/bangla-intake', {
        body: { statement, district: intakeDistrict, language: lang },
        fallbackError: 'Bangla intake failed.',
        onAuthRequired: onOpenAuth,
      });
      setBanglaResult(data);
    } catch (err) {
      setBanglaError(err instanceof Error ? err.message : 'Unable to reach Bangla AI service.');
    } finally {
      setBanglaLoading(false);
    }
  };

  const runBanglaIntake = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeBanglaIntake();
  };

  const processOcrFile = async (file: File) => {
    setOcrError('');
    setOcrResult(null);
    setUploadedName(file.name);
    setLastOcrFile(file);

    const validation = await validateFileForCaseStorage(file, 'document');
    if (!validation.ok) {
      setOcrError(validation.error);
      return;
    }
    if (file.size > MAX_INLINE_OCR_BYTES) {
      setOcrError('For inline AI OCR, please upload a file under 3.2 MB.');
      return;
    }

    setOcrLoading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const resStr = String(reader.result || '');
          const base64 = resStr.includes(',') ? resStr.split(',')[1] : resStr;
          resolve(base64);
        };
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });

      const data = await requestAiJson<DocumentOcrResult>('/api/ai/document-ocr', {
        body: {
          fileName: file.name,
          mimeType: file.type,
          base64Data,
          language: lang,
        },
        fallbackError: 'Document intelligence failed.',
        onAuthRequired: onOpenAuth,
      });
      setOcrResult(data);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'OCR processing error.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleFileOcr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || ocrLoading) return;
    await processOcrFile(file);
  };

  const executeRagQuery = async () => {
    if (!ragQuery.trim() || ragLoading) return;
    setRagError('');
    setRagLoading(true);
    try {
      const data = await requestAiJson<RagResponse>('/api/ai/rag', {
        body: { queryText: ragQuery, language: lang },
        fallbackError: 'RAG query failed.',
        onAuthRequired: onOpenAuth,
      });
      setRagResult(data);
    } catch (err) {
      setRagError(err instanceof Error ? err.message : 'Unable to reach Bangladesh Legal RAG.');
    } finally {
      setRagLoading(false);
    }
  };

  const runRagQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeRagQuery();
  };

  return (
    <div className="space-y-8 pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#CBECE0] dark:border-[#164638] pb-5">
        <div className="flex items-center gap-3.5">
          <BangladeshCivicSeal className="w-11 h-11 shrink-0 hidden sm:flex" />
          <div>
            <p className="text-xs font-medium text-[#B45309] dark:text-amber-400 mb-1">
              Bangla-First AI · Document OCR · Grounded Bangladesh Legal RAG · Human-Supervised
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0A2E23] dark:text-white tracking-tight">
              {t.aiTitle}
            </h2>
          </div>
        </div>

        {/* Segmented AI Capability Switcher */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E6F7F0] dark:bg-[#103228] rounded-xl w-full lg:w-auto">
          <button
            type="button"
            onClick={() => setAiTab('bangla')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              aiTab === 'bangla'
                ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                : 'text-[#426357] dark:text-emerald-100/80'
            }`}
          >
            01. Bangla-First AI
          </button>
          <button
            type="button"
            onClick={() => setAiTab('ocr')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              aiTab === 'ocr'
                ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                : 'text-[#426357] dark:text-emerald-100/80'
            }`}
          >
            02. Document OCR
          </button>
          <button
            type="button"
            onClick={() => setAiTab('rag')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              aiTab === 'rag'
                ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                : 'text-[#426357] dark:text-emerald-100/80'
            }`}
          >
            03. Bangladesh Legal RAG
          </button>
          <button
            type="button"
            onClick={() => setAiTab('support')}
            className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              aiTab === 'support'
                ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                : 'text-[#426357] dark:text-emerald-100/80'
            }`}
          >
            04. AI Legal Support
          </button>
          {isEvalAuthorized && (
            <button
              type="button"
              onClick={() => setAiTab('eval')}
              className={`px-3 sm:px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                aiTab === 'eval'
                  ? 'bg-white dark:bg-[#0B261E] text-[#0A2E23] dark:text-white shadow-xs'
                  : 'text-[#426357] dark:text-emerald-100/80'
              }`}
            >
              05. Evaluation &amp; Demo
            </button>
          )}
        </div>
      </div>

      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-4 py-3 text-xs text-[#92400E] dark:text-amber-300">
          <span>
            {lang === 'bn'
              ? 'JurisConnect এআই সেবা ব্যবহারের জন্য অনুগ্রহ করে সাইন ইন বা নিবন্ধন করুন।'
              : 'Sign in or register a citizen account to run JurisConnect AI legal intake, document OCR, RAG search, and support.'}
          </span>
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer shrink-0"
            >
              {lang === 'bn' ? 'সাইন ইন করুন' : 'Sign In to Use AI'}
            </button>
          )}
        </div>
      )}

      {/* 01. Bangla-First AI Legal Understanding */}
      {aiTab === 'bangla' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={runBanglaIntake}
            className="lg:col-span-5 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
                <FileSearch className="w-4 h-4 text-[#059669] shrink-0" />
                <span>Natural Bangla / English Complaint</span>
              </h3>
              <button
                type="button"
                onClick={loadRuralDemoNarrative}
                className="text-[11px] font-semibold text-[#059669] dark:text-[#6EE7B7] hover:underline cursor-pointer"
              >
                Load Rural Maintenance Demo
              </button>
            </div>

            <select
              value={intakeDistrict}
              onChange={(e) => setIntakeDistrict(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg dark:text-white"
            >
              {BD_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {d} District Legal Aid Office
                </option>
              ))}
            </select>

            <textarea
              rows={6}
              value={statement}
              onChange={(e) => setStatement(e.target.value)}
              placeholder="আপনার অভিযোগ স্বাভাবিক বাংলায় অথবা ইংরেজিতে লিখুন..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              required
            />

            <button
              type="submit"
              disabled={banglaLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {banglaLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>Extract Explainable Case Intelligence</span>
            </button>

            {banglaError && (
              <div className="flex items-center justify-between gap-2 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-3">
                <span>{banglaError}</span>
                <button
                  type="button"
                  onClick={executeBanglaIntake}
                  disabled={banglaLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-[#0B261E] border border-red-200 dark:border-red-700 rounded cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-5">
            {!banglaResult ? (
              <div className="py-16 text-center text-xs text-[#547A6C] dark:text-emerald-200/70">
                Submit a natural Bangla or English complaint (or click "Load Rural Maintenance Demo") to view all 10 structured intelligence fields, missing info questions, safety concerns, and statutory references.
              </div>
            ) : (
              <div className="space-y-5 text-xs">
                <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-3 text-[#92400E] dark:text-amber-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{banglaResult.advisoryLabel}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBECE0] dark:border-[#164638] pb-3">
                  <div>
                    <p className="font-mono text-[#059669] dark:text-[#6EE7B7] font-semibold">
                      {banglaResult.category} · Priority: {banglaResult.priority}
                    </p>
                    <h4 className="text-base font-bold text-[#0A2E23] dark:text-white mt-0.5">
                      {banglaResult.suggestedTitle}
                    </h4>
                  </div>
                  <div className="text-right font-mono">
                    <span className="block text-[#B45309] dark:text-amber-400 font-semibold">
                      Risk: {banglaResult.riskLevel}
                    </span>
                    <span className="text-[#547A6C] dark:text-emerald-200/70">
                      Confidence: {banglaResult.confidence}
                    </span>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                    Structured Brief
                  </p>
                  <p className="text-[#2B4E42] dark:text-emerald-100/90 leading-relaxed">
                    {banglaResult.summary}
                  </p>
                </div>

                {/* Extracted Facts */}
                <div className="space-y-3 bg-[#F3FBF7] dark:bg-[#103228] p-4 rounded-xl border border-[#CBECE0] dark:border-[#1D5242]">
                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">Names</p>
                      <p className="text-[#426357] dark:text-emerald-100/80">
                        {banglaResult.extractedFacts.names.join(', ') || 'None stated'}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">Locations</p>
                      <p className="text-[#426357] dark:text-emerald-100/80">
                        {banglaResult.extractedFacts.locations.join(', ') || 'None stated'}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">Dates / Duration</p>
                      <p className="text-[#426357] dark:text-emerald-100/80">
                        {banglaResult.extractedFacts.dates.join(', ') || 'None stated'}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">Amounts</p>
                      <p className="text-[#426357] dark:text-emerald-100/80">
                        {banglaResult.extractedFacts.amounts.join(', ') || 'None stated'}
                      </p>
                    </div>
                  </div>
                  {banglaResult.extractedFacts.keyFacts &&
                    banglaResult.extractedFacts.keyFacts.length > 0 && (
                      <div className="pt-2 border-t border-[#CBECE0] dark:border-[#1D5242]">
                        <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                          Key Facts
                        </p>
                        <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                          {banglaResult.extractedFacts.keyFacts.map((f, i) => (
                            <li key={i}>{f}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                      Relevant Parties
                    </p>
                    <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                      {(banglaResult.relevantParties || []).length > 0 ? (
                        banglaResult.relevantParties.map((p, i) => <li key={i}>{p}</li>)
                      ) : (
                        <li>Not explicitly named</li>
                      )}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                      Safety &amp; Accessibility Concerns
                    </p>
                    <ul className="list-disc list-inside text-[#B45309] dark:text-amber-300 space-y-0.5">
                      {(banglaResult.safetyAndAccessibilityConcerns || []).length > 0 ? (
                        banglaResult.safetyAndAccessibilityConcerns.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))
                      ) : (
                        <li className="text-[#426357] dark:text-emerald-100/80">
                          None flagged from statement
                        </li>
                      )}
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                      Missing Documents
                    </p>
                    <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                      {banglaResult.missingDocuments.map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                      Missing Information &amp; Follow-Ups
                    </p>
                    <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                      {[
                        ...(banglaResult.missingInformation || []),
                        ...(banglaResult.followUpQuestions || []),
                      ].map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="bg-[#ECFDF5] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3.5 space-y-2">
                  <div>
                    <p className="font-semibold text-[#059669] dark:text-[#6EE7B7]">
                      Recommended Next Action (For DLAO Verification)
                    </p>
                    <p className="text-[#0A2E23] dark:text-white mt-0.5">
                      {banglaResult.recommendedAction}
                    </p>
                  </div>
                  {banglaResult.evidenceReferences && banglaResult.evidenceReferences.length > 0 && (
                    <div className="pt-2 border-t border-[#CBECE0] dark:border-[#1D5242]">
                      <p className="font-semibold text-[#0A2E23] dark:text-white mb-0.5">
                        Evidence &amp; Statutory References
                      </p>
                      <ul className="list-disc list-inside text-[#426357] dark:text-emerald-100/80 space-y-0.5">
                        {banglaResult.evidenceReferences.map((ref, i) => (
                          <li key={i}>{ref}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="border-t border-[#CBECE0] dark:border-[#164638] pt-3">
                  <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                    Uncertainty &amp; Preserved Statement
                  </p>
                  <p className="text-[#426357] dark:text-emerald-100/80 mb-2">
                    {banglaResult.uncertaintyNote}
                  </p>
                  <p className="text-[11px] italic text-[#547A6C] dark:text-emerald-200/70 bg-[#F3FBF7] dark:bg-[#103228] p-2.5 rounded-lg">
                    "{banglaResult.preservedStatement}"
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 02. AI Document Intelligence (Real OCR & Traceable Evidence) */}
      {aiTab === 'ocr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
              <FileScan className="w-4 h-4 text-[#059669]" />
              <span>Upload Legal Document (PDF, JPG, PNG)</span>
            </h3>
            <p className="text-xs text-[#426357] dark:text-emerald-100/80 leading-relaxed">
              Upload a Kabinnama, NID, GD copy, Wage Slip, or Khatian scan. Gemini Multimodal Document Intelligence extracts Bangla and English text, entities, and page-traceable evidence without fabricating missing text.
            </p>

            <label className="flex flex-col items-center justify-center border-2 border-dashed border-[#B5E2D1] dark:border-[#1D5242] hover:border-[#059669] rounded-2xl p-8 text-center cursor-pointer bg-[#F3FBF7] dark:bg-[#103228] transition-colors">
              {ocrLoading ? (
                <Loader2 className="w-8 h-8 text-[#059669] animate-spin mb-2" />
              ) : (
                <Upload className="w-8 h-8 text-[#059669] mb-2" />
              )}
              <span className="text-xs font-semibold text-[#0A2E23] dark:text-white">
                {ocrLoading
                  ? `Extracting evidence from ${uploadedName}...`
                  : 'Click to upload PDF, JPG, PNG, or WebP'}
              </span>
              <span className="text-[11px] text-[#547A6C] dark:text-emerald-200/70 mt-1">
                Max 3.2 MB · Processed securely via server-side Gemini API
              </span>
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp"
                onChange={handleFileOcr}
                disabled={ocrLoading}
                className="hidden"
              />
            </label>

            {ocrError && (
              <div className="flex items-center justify-between gap-2 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-3">
                <span>{ocrError}</span>
                {lastOcrFile && (
                  <button
                    type="button"
                    onClick={() => processOcrFile(lastOcrFile)}
                    disabled={ocrLoading}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-[#0B261E] border border-red-200 dark:border-red-700 rounded cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6">
            {!ocrResult ? (
              <div className="py-16 text-center text-xs text-[#547A6C] dark:text-emerald-200/70">
                Upload a document on the left to inspect OCR text extraction, names, dates, amounts, and source-traceable document references.
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBECE0] dark:border-[#164638] pb-3">
                  <div className="min-w-0">
                    <span className="font-mono text-[#059669] dark:text-[#6EE7B7] font-semibold">
                      {ocrResult.documentType}
                    </span>
                    <h4 className="text-base font-bold text-[#0A2E23] dark:text-white break-words">
                      {ocrResult.fileName}
                    </h4>
                  </div>
                  <span className="font-mono text-[#547A6C] dark:text-emerald-200/70">
                    Confidence: {ocrResult.confidence}
                  </span>
                </div>

                <p className="text-[#2B4E42] dark:text-emerald-100/90 leading-relaxed">
                  {ocrResult.summary}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F3FBF7] dark:bg-[#103228] p-4 rounded-xl border border-[#CBECE0] dark:border-[#1D5242]">
                  <div>
                    <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">Names Found</p>
                    <p className="text-[#426357] dark:text-emerald-100/80">
                      {ocrResult.names.join(', ') || 'None visible'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">Dates Found</p>
                    <p className="text-[#426357] dark:text-emerald-100/80">
                      {ocrResult.dates.join(', ') || 'None visible'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">Amounts Found</p>
                    <p className="text-[#426357] dark:text-emerald-100/80">
                      {ocrResult.amounts.join(', ') || 'None visible'}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-[#0A2E23] dark:text-white mb-1.5">
                    Source-Traceable Evidence References
                  </p>
                  <div className="space-y-1.5">
                    {ocrResult.traceableReferences.map((ref, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row sm:items-start justify-between gap-1 sm:gap-3 bg-[#F3FBF7] dark:bg-[#103228] px-3 py-2 rounded-lg"
                      >
                        <span className="text-stone-700 dark:text-slate-200">{ref.fact}</span>
                        <span className="font-mono text-[11px] text-[#059669] dark:text-[#6EE7B7] shrink-0">
                          {ref.locationInDoc}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="font-semibold text-[#0A2E23] dark:text-white mb-1">
                    OCR Extracted Text Snippet
                  </p>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] bg-[#E6F7F0] dark:bg-[#103228] text-[#2B4E42] dark:text-emerald-100/90 p-3 rounded-lg max-h-40 overflow-y-auto">
                    {ocrResult.extractedTextSnippet}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 03. Bangladesh Legal RAG System */}
      {aiTab === 'rag' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={runRagQuery}
            className="lg:col-span-5 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white flex items-center gap-2">
              <BookOpenCheck className="w-4 h-4 text-[#B45309]" />
              <span>Query Verified Bangladesh Legal Corpus</span>
            </h3>
            <p className="text-xs text-[#426357] dark:text-emerald-100/80 leading-relaxed">
              Retrieves matching sections from Bangladesh statutes (Legal Aid Act 2000, Family Courts Act 2023, Domestic Violence Act 2010, Labour Act 2006) and generates strictly source-grounded answers.
            </p>

            <div className="flex flex-wrap gap-1.5">
              {[
                'ভরণপোষণ ও দেনমোহরের জন্য পারিবারিক আদালতে কী প্রতিকার আছে?',
                'Domestic Violence Act 2010 protection and residence order',
                'Unpaid garment factory wages under Bangladesh Labour Act',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setRagQuery(sample)}
                  className="text-left text-[11px] px-2.5 py-1.5 rounded-lg bg-[#E6F7F0] dark:bg-[#103228] text-[#0A2E23] dark:text-slate-300 hover:bg-[#D1FAE5] dark:hover:bg-[#164638] cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>

            <textarea
              rows={4}
              value={ragQuery}
              onChange={(e) => setRagQuery(e.target.value)}
              placeholder="Ask a Bangladesh legal procedure or statute question..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-lg focus:outline-none focus:border-[#059669] dark:text-white"
              required
            />

            <button
              type="submit"
              disabled={ragLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] dark:bg-[#059669] dark:hover:bg-[#047857] rounded-lg cursor-pointer disabled:opacity-50"
            >
              {ragLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Retrieve Statutes &amp; Answer</span>
            </button>

            {ragError && (
              <div className="flex items-center justify-between gap-2 text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg p-3">
                <span>{ragError}</span>
                <button
                  type="button"
                  onClick={executeRagQuery}
                  disabled={ragLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white dark:bg-[#0B261E] border border-red-200 dark:border-red-700 rounded cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            )}
          </form>

          <div className="lg:col-span-7 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6">
            {!ragResult ? (
              <div className="py-16 text-center text-xs text-[#547A6C] dark:text-emerald-200/70">
                Ask a legal question on the left to retrieve verified Bangladesh statutes and view source-grounded citations.
              </div>
            ) : (
              <div className="space-y-5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[#059669] dark:text-[#6EE7B7]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {ragResult.grounded
                        ? `Grounded in ${ragResult.citations.length} Verified Statutory Source(s)`
                        : 'Insufficient Verified Statutory Match — Escalate to DLAO'}
                    </span>
                  </div>
                  {ragResult.citationVerification && (
                    <span
                      className={`font-mono text-[11px] px-2.5 py-0.5 rounded-md ${
                        ragResult.citationVerification.verified
                          ? 'bg-[#E6F7F0] dark:bg-[#103228] text-[#059669] dark:text-[#6EE7B7]'
                          : 'bg-red-50 dark:bg-red-950/40 text-[#B91C1C] dark:text-rose-300'
                      }`}
                    >
                      Citation Audit: {ragResult.citationVerification.status}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#547A6C] dark:text-emerald-200/70">
                    AI-Generated Advisory Explanation (Synthesized — Not Official Legal Advice)
                  </p>
                  <div className="bg-[#F3FBF7] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-4 text-sm text-[#0A2E23] dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {ragResult.answer}
                  </div>
                </div>

                {ragResult.citations.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="font-semibold text-[#0A2E23] dark:text-white">
                      Retrieved Verified Statutory Excerpts (Source Text Only)
                    </p>
                    {ragResult.citations.map((cit) => (
                      <div
                        key={cit.id}
                        className="border border-[#CBECE0] dark:border-[#1D5242] rounded-xl p-3.5 space-y-1"
                      >
                        <p className="font-bold text-[#0A2E23] dark:text-white">
                          {cit.actTitle} ({cit.actTitleBn})
                        </p>
                        <p className="font-mono text-[11px] text-[#B45309] dark:text-amber-400">
                          {cit.section}
                        </p>
                        <p className="text-[#426357] dark:text-emerald-100/80 leading-relaxed">
                          {cit.excerpt}
                        </p>
                        <p className="text-[11px] text-stone-400 dark:text-slate-500">
                          Source: {cit.sourceRef}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 04. Real Case-Aware Bilingual AI Legal Support */}
      {aiTab === 'support' && (
        <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white">
              Case-Aware Bilingual AI Legal Support (EN / বাংলা)
            </h3>
            <p className="text-xs text-[#426357] dark:text-emerald-100/80">
              Ask multi-turn legal aid questions grounded in Bangladesh statutes and optionally scoped to an active case.
            </p>
          </div>
          <CaseAiSupportPanel lang={lang} availableCases={cases} onOpenAuth={onOpenAuth} />
        </div>
      )}

      {/* 05. Legal AI Evaluation, Citation Grounding & Competition Demo Mode */}
      {aiTab === 'eval' && (
        isEvalAuthorized ? (
          <EvalAndDemoConsole
            lang={lang}
            user={user}
            profile={profile}
            cases={cases}
            onOpenAuth={onOpenAuth}
          />
        ) : (
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-8 text-center space-y-3">
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white">
              Authorized Legal Aid Staff &amp; Administrators Only
            </h3>
            <p className="text-xs text-[#426357] dark:text-emerald-200/80 max-w-md mx-auto">
              The Legal AI Evaluation Console and live benchmark runner are restricted to authorized DLAO Officers, Committee Chairmen, Case Support Staff, Panel Lawyers, and Administrators.
            </p>
            {!user && onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
};
