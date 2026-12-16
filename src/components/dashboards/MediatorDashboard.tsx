import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import type { Lang } from '../../lib/i18n';
import type {
  CaseReferral,
  LegalCase,
  MediationSession,
  UserProfile,
} from '../../types/legalbd';
import { DashboardLayout } from '../dashboard/DashboardLayout';
import { MediationAndReferralDesk } from '../MediationAndReferralDesk';
import { AiLegalAssistant } from '../SupervisoryAndAiConsole';
import { ArrowRightLeft, Calendar, CheckCircle2, Clock } from 'lucide-react';

interface MediatorDashboardProps {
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

export const MediatorDashboard: React.FC<MediatorDashboardProps> = ({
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
  const [activeTab, setActiveTab] = useState<string>('mediation');
  const isBn = lang === 'bn';

  // Compute mediator metrics
  const myMediations = mediations.filter(
    (m) => m.mediatorUid === user.uid || m.district === profile.district
  );
  const scheduledCount = myMediations.filter((m) => m.status === 'Scheduled').length;
  const inProgressCount = myMediations.filter((m) => m.status === 'In Progress').length;
  const settledCount = myMediations.filter((m) => m.status === 'Settled').length;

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
        {/* Mediator Operational KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'মোট অর্পিত মধ্যস্থতা' : 'Assigned Mediations'}</span>
              <ArrowRightLeft className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {myMediations.length}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'এডিআর সেশন রেজিস্টার' : 'ADR case sessions'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'আসন্ন শিডিউল' : 'Scheduled Hearings'}</span>
              <Calendar className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {scheduledCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'নির্ধারিত তারিখ ও সময়' : 'Upcoming ADR dates'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'চলমান সেশন' : 'In Progress Sessions'}</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {inProgressCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'সরাসরি বা হাইব্রিড ভিডিও' : 'Active dialogue sessions'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'মীমাংসিত ও নিষ্পন্ন' : 'Settled & Concluded'}</span>
              <CheckCircle2 className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {settledCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'সফল আপস মীমাংসা' : 'Successful out-of-court terms'}
            </p>
          </div>
        </div>

        {/* Tab Content */}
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
