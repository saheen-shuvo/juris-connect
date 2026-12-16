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
import { DlaoDesk } from '../DlaoDesk';
import { MediationAndReferralDesk } from '../MediationAndReferralDesk';
import { AiLegalAssistant } from '../SupervisoryAndAiConsole';
import { FileText, Calendar, CheckCircle2, ShieldCheck } from 'lucide-react';

interface LawyerDashboardProps {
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

export const LawyerDashboard: React.FC<LawyerDashboardProps> = ({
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

  const assignedCases = cases.filter(
    (c) => c.assignedLawyerUid === user.uid || c.district === profile.district
  );
  const activeBriefs = assignedCases.filter((c) => c.status === 'Assigned' || c.status === 'Hearing').length;
  const scheduledHearings = assignedCases.filter((c) => Boolean(c.nextHearingDate)).length;
  const resolvedCount = assignedCases.filter((c) => c.status === 'Resolved').length;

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
        {/* Lawyer Operational KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'অর্পিত মামলা (ব্রিফ)' : 'Assigned Active Briefs'}</span>
              <FileText className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {activeBriefs}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'প্যানেল আইনজীবী দায়িত্ব' : 'Panel counsel active'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'নির্ধারিত শুনানির তারিখ' : 'Scheduled Hearings'}</span>
              <Calendar className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {scheduledHearings}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'কোর্ট ও ট্রাইব্যুনাল ক্যালেন্ডার' : 'Court calendar active'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'মীমাংসিত ও নিষ্পন্ন' : 'Resolved & Settled'}</span>
              <CheckCircle2 className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {resolvedCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'সফল আইনি সহায়তা' : 'Successful legal representation'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'গোপনীয়তা ও প্রাইভেসী' : 'Confidentiality'}</span>
              <ShieldCheck className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-base font-bold text-[#0A2E23] dark:text-white truncate">
              Encrypted Notes
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              PII-Isolated Client Vault
            </p>
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === 'dlao' && (
          <div className="space-y-4">
            <div className="bg-emerald-50 dark:bg-[#103228] border border-emerald-200 dark:border-[#1D5242] rounded-2xl p-4 text-xs text-[#0A2E23] dark:text-emerald-100">
              <span className="font-bold">Panel Lawyer Briefs Desk:</span> Review assigned legal aid cases, submit counsel briefs, update hearing schedules, and add confidential case notes.
            </div>
            <DlaoDesk
              lang={lang}
              user={user}
              profile={profile}
              cases={cases}
              staffRoster={staffRoster}
              isAdminUser={isAdminUser}
            />
          </div>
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
