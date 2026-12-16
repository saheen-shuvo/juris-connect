import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import type { Lang } from '../../lib/i18n';
import type {
  CaseReferral,
  CommitteeDecision,
  LegalCase,
  MediationSession,
  UserProfile,
} from '../../types/legalbd';
import { DashboardLayout } from '../dashboard/DashboardLayout';
import { DlaoDesk } from '../DlaoDesk';
import { MediationAndReferralDesk } from '../MediationAndReferralDesk';
import { AiLegalAssistant } from '../SupervisoryAndAiConsole';
import { FileText, Clock, Users, ArrowRightLeft, ShieldCheck } from 'lucide-react';

interface DlaoDashboardProps {
  user: User;
  profile: UserProfile;
  lang: Lang;
  darkMode: boolean;
  cases: LegalCase[];
  mediations: MediationSession[];
  referrals: CaseReferral[];
  staffRoster: UserProfile[];
  isAdminUser: boolean;
  onToggleLang: () => void;
  onToggleDarkMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onNavigateOverview?: () => void;
  brandTitle: string;
}

export const DlaoDashboard: React.FC<DlaoDashboardProps> = ({
  user,
  profile,
  lang,
  darkMode,
  cases,
  mediations,
  referrals,
  staffRoster,
  isAdminUser,
  onToggleLang,
  onToggleDarkMode,
  onOpenProfile,
  onSignOut,
  onNavigateOverview,
  brandTitle,
}) => {
  const [activeTab, setActiveTab] = useState<string>('dlao');
  const isBn = lang === 'bn';

  // Compute district DLAO workload metrics
  const districtCases = cases.filter((c) => c.district === profile.district);
  const pendingReviews = districtCases.filter((c) => c.status === 'Under Review' || c.status === 'Submitted').length;
  const assignedLawyersCount = new Set(districtCases.map((c) => c.assignedLawyerUid).filter(Boolean)).size;
  const districtMediations = mediations.filter((m) => m.district === profile.district).length;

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
        {/* DLAO District Workload KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'জেলা মোট মামলা' : 'District Workload Cases'}</span>
              <FileText className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {districtCases.length}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {profile.district} Legal Aid Office
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'অপেক্ষমাণ অনুমোদন কিউ' : 'Pending Review Queue'}</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {pendingReviews}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'অফিসার সিদ্ধান্তের অপেক্ষায়' : 'Requires DLAO decision'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'প্যানেল আইনজীবী অ্যাসাইনড' : 'Assigned Lawyers'}</span>
              <Users className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {assignedLawyersCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'সক্রিয় আইনি প্রতিনিধি' : 'Active counsel roster'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'মধ্যস্থতা ও রেফারেল' : 'Mediations & Referrals'}</span>
              <ArrowRightLeft className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {districtMediations}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'এডিআর কেস রেজিস্টার' : 'ADR case register'}
            </p>
          </div>
        </div>

        {/* Tab Content */}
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
