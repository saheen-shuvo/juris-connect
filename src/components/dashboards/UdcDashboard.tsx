import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import type { Lang } from '../../lib/i18n';
import type {
  ApplicationDraft,
  LegalCase,
  MediationSession,
  UserProfile,
} from '../../types/legalbd';
import { DashboardLayout } from '../dashboard/DashboardLayout';
import { CitizenPortal } from '../CitizenPortal';
import { DlaoDesk } from '../DlaoDesk';
import { AiLegalAssistant } from '../SupervisoryAndAiConsole';
import { FileText, CheckCircle2, Clock, MapPin } from 'lucide-react';

interface UdcDashboardProps {
  user: User;
  profile: UserProfile;
  lang: Lang;
  darkMode: boolean;
  cases: LegalCase[];
  mediations: MediationSession[];
  staffRoster: UserProfile[];
  isAdminUser: boolean;
  prefill: ApplicationDraft | null;
  onApplicationSubmitted?: () => void;
  onToggleLang: () => void;
  onToggleDarkMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onNavigateOverview?: () => void;
  brandTitle: string;
}

export const UdcDashboard: React.FC<UdcDashboardProps> = ({
  user,
  profile,
  lang,
  darkMode,
  cases,
  mediations,
  staffRoster,
  isAdminUser,
  prefill,
  onApplicationSubmitted,
  onToggleLang,
  onToggleDarkMode,
  onOpenProfile,
  onSignOut,
  onNavigateOverview,
  brandTitle,
}) => {
  const [activeTab, setActiveTab] = useState<string>('citizen');
  const isBn = lang === 'bn';

  const udcFiledCases = cases.filter(
    (c) => c.filedByUid === user.uid || c.channel === 'UDC-Kiosk' || c.district === profile.district
  );
  const pendingCount = udcFiledCases.filter((c) => c.status === 'Under Review' || c.status === 'Submitted' || c.status === 'Info Requested').length;
  const approvedCount = udcFiledCases.filter((c) => c.status === 'Assigned' || c.status === 'Hearing' || c.status === 'Resolved').length;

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
        {/* UDC Operational KPI Header Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'মোট দায়েরকৃত মামলা' : 'Total Walk-In Cases'}</span>
              <FileText className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {udcFiledCases.length}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {profile.district} Union Digital Center
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'বিচারাধীন / অপেক্ষমাণ' : 'Pending Verification'}</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {pendingCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'DLAO পর্যালোচনার অপেক্ষায়' : 'Awaiting DLAO review'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'অনুমোদিত ইনটেক' : 'Approved Intakes'}</span>
              <CheckCircle2 className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {approvedCount}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'আইনজীবী নির্ধারিত হয়েছে' : 'Legal aid counsel active'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'সেবা কেন্দ্র জেলা' : 'Service Jurisdiction'}</span>
              <MapPin className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-base font-bold text-[#0A2E23] dark:text-white truncate">
              {profile.district}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              4,500+ UDC Network Active
            </p>
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === 'citizen' && (
          <div className="space-y-4">
            <div className="bg-emerald-50 dark:bg-[#103228] border border-emerald-200 dark:border-[#1D5242] rounded-2xl p-4 text-xs text-[#0A2E23] dark:text-emerald-100 flex items-center justify-between">
              <div>
                <span className="font-bold">UDC Walk-In Intake Counter:</span> File community member applications with live document upload, district auto-routing, and instant tracking ID generation.
              </div>
            </div>
            <CitizenPortal
              lang={lang}
              user={user}
              profile={profile}
              cases={cases}
              mediations={mediations}
              prefill={prefill}
              onApplicationSubmitted={onApplicationSubmitted}
            />
          </div>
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
