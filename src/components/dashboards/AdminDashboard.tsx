import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import type { Lang } from '../../lib/i18n';
import type {
  AuditLog,
  CaseReferral,
  CommitteeDecision,
  LegalCase,
  MediationSession,
  UserProfile,
} from '../../types/legalbd';
import type { AdminDirectoryErrorKind } from '../../lib/caseService';
import { DashboardLayout } from '../dashboard/DashboardLayout';
import { SupervisoryConsole, AiLegalAssistant } from '../SupervisoryAndAiConsole';
import { DlaoDesk } from '../DlaoDesk';
import { MediationAndReferralDesk } from '../MediationAndReferralDesk';
import { ShieldCheck, Users, FileText, Activity } from 'lucide-react';

interface AdminDashboardProps {
  user: User;
  profile: UserProfile;
  lang: Lang;
  darkMode: boolean;
  cases: LegalCase[];
  mediations: MediationSession[];
  referrals: CaseReferral[];
  decisions: CommitteeDecision[];
  auditLogs: AuditLog[];
  allUsers: UserProfile[];
  allUsersLoading?: boolean;
  allUsersError?: string | null;
  allUsersErrorKind?: AdminDirectoryErrorKind | null;
  onRefreshAllUsers?: () => void;
  staffRoster: UserProfile[];
  isAdminUser: boolean;
  onToggleLang: () => void;
  onToggleDarkMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onNavigateOverview?: () => void;
  brandTitle: string;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  profile,
  lang,
  darkMode,
  cases,
  mediations,
  referrals,
  decisions,
  auditLogs,
  allUsers,
  allUsersLoading = false,
  allUsersError = null,
  allUsersErrorKind = null,
  onRefreshAllUsers,
  staffRoster,
  isAdminUser,
  onToggleLang,
  onToggleDarkMode,
  onOpenProfile,
  onSignOut,
  onNavigateOverview,
  brandTitle,
}) => {
  const [activeTab, setActiveTab] = useState<string>('supervisory');
  const isBn = lang === 'bn';

  // Compute global admin metrics from authoritative Firestore directory
  const totalUsersDisplay =
    allUsersError && allUsers.length === 0
      ? '—'
      : allUsersLoading && allUsers.length === 0
        ? '…'
        : allUsers.length;
  const staffCount = staffRoster.length;
  const totalCasesCount = cases.length;
  const auditLogsCount = auditLogs.length;

  return (
    <DashboardLayout
      user={user}
      profile={profile}
      lang={lang}
      darkMode={darkMode}
      onToggleLang={onToggleLang}
      onToggleDarkMode={onToggleDarkMode}
      onOpenProfile={onOpenProfile}
      onSignOut={onSignOut}
      onNavigateOverview={onNavigateOverview}
      brandTitle={brandTitle}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
    >
      <div className="space-y-6">
        {/* Admin Global KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'মোট নিবন্ধিত ব্যবহারকারী' : 'Total Registered Users'}</span>
              <Users className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {totalUsersDisplay}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'ফায়ারস্টোর প্রোফাইল ডিরেক্টরি' : 'Firestore user profiles'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'সক্রিয় স্টাফ সদস্য' : 'Active Staff Roster'}</span>
              <ShieldCheck className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {staffCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'অনুমোদিত স্টাফ ও আইনজীবী' : 'Provisioned staff & lawyers'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'সর্বমোট সিস্টেম কেস' : 'Total System Cases'}</span>
              <FileText className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {totalCasesCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              Across 64 Districts
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'নিরাপত্তা অডিট লগ' : 'Security Audit Trail'}</span>
              <Activity className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {auditLogsCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              Tamper-Evident Records
            </p>
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === 'supervisory' && (
          <SupervisoryConsole
            lang={lang}
            user={user}
            profile={profile}
            cases={cases}
            mediations={mediations}
            decisions={decisions}
            auditLogs={auditLogs}
            allUsers={allUsers}
            allUsersLoading={allUsersLoading}
            allUsersError={allUsersError}
            allUsersErrorKind={allUsersErrorKind}
            onRefreshAllUsers={onRefreshAllUsers}
            isAdminUser={isAdminUser}
          />
        )}

        {activeTab === 'dlao' && (
          <DlaoDesk
            lang={lang}
            user={user}
            profile={profile}
            cases={cases}
            staffRoster={staffRoster}
            isAdminUser={isAdminUser}
          />
        )}

        {activeTab === 'mediation' && (
          <MediationAndReferralDesk
            lang={lang}
            user={user}
            profile={profile}
            cases={cases}
            mediations={mediations}
            referrals={referrals}
            staffRoster={staffRoster}
            isAdminUser={isAdminUser}
          />
        )}

        {activeTab === 'ai' && (
          <AiLegalAssistant
            lang={lang}
            cases={cases}
            user={user}
            profile={profile}
            onOpenAuth={() => {}}
          />
        )}
      </div>
    </DashboardLayout>
  );
};
