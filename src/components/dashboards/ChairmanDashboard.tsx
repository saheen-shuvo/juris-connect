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
import { ShieldCheck, FileText, CheckCircle2, ArrowRightLeft } from 'lucide-react';

interface ChairmanDashboardProps {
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

export const ChairmanDashboard: React.FC<ChairmanDashboardProps> = ({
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

  const districtCases = cases.filter((c) => c.district === profile.district);
  const districtDecisions = decisions.filter((d) => d.district === profile.district);
  const resolvedMediations = mediations.filter((m) => m.status === 'Settled').length;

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
        {/* Chairman Supervisory KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'জেলা মোট মামলা' : 'District Legal Aid Cases'}</span>
              <FileText className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {districtCases.length}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {profile.district} Committee Oversight
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'কমিটি সিদ্ধান্ত ও রেজোলিউশন' : 'Committee Decisions'}</span>
              <ShieldCheck className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {districtDecisions.length}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'অনুমোদিত ও রেকর্ডকৃত' : 'Signed & recorded'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'সফল মধ্যস্থতা' : 'Resolved Mediations'}</span>
              <CheckCircle2 className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {resolvedMediations}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'আউট-অফ-কোর্ট মীমাংসা' : 'Out-of-court settlements'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'তদারকি অডিট লগ' : 'Supervisory Audit Logs'}</span>
              <ArrowRightLeft className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {auditLogs.length}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              Tamper-Evident Trail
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
