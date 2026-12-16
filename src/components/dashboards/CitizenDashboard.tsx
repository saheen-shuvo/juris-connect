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
import { AiLegalAssistant } from '../SupervisoryAndAiConsole';
import { FileText, CheckCircle2, Clock, Sparkles } from 'lucide-react';

interface CitizenDashboardProps {
  user: User;
  profile: UserProfile;
  lang: Lang;
  darkMode: boolean;
  cases: LegalCase[];
  mediations: MediationSession[];
  prefill: ApplicationDraft | null;
  onApplicationSubmitted?: () => void;
  onToggleLang: () => void;
  onToggleDarkMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onNavigateOverview?: () => void;
  brandTitle: string;
}

export const CitizenDashboard: React.FC<CitizenDashboardProps> = ({
  user,
  profile,
  lang,
  darkMode,
  cases,
  mediations,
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

  // Compute citizen personal case statistics
  const myCases = cases.filter((c) => c.applicantUid === user.uid || c.filedByUid === user.uid);
  const pendingCases = myCases.filter((c) => c.status === 'Submitted' || c.status === 'Under Review' || c.status === 'Info Requested').length;
  const approvedCases = myCases.filter((c) => c.status === 'Assigned' || c.status === 'Hearing').length;
  const resolvedCases = myCases.filter((c) => c.status === 'Resolved').length;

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
        {/* Citizen Welcome & Application Overview Cards */}
        <div className="bg-[#062920] text-white rounded-2xl p-6 shadow-md relative overflow-hidden">
          <div className="absolute right-4 bottom-4 opacity-15 pointer-events-none">
            <Sparkles className="w-32 h-32 text-emerald-300" />
          </div>
          <div className="relative z-10 space-y-2">
            <span className="inline-block px-3 py-1 bg-emerald-800/80 text-emerald-200 text-xs font-semibold rounded-full border border-emerald-700">
              {isBn ? 'নাগরিক লিগাল এইড পোর্টাল' : 'Citizen Legal Aid Portal'}
            </span>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {isBn ? `স্বাগতম, ${profile.displayName}` : `Welcome, ${profile.displayName}`}
            </h1>
            <p className="text-xs text-emerald-100/80 max-w-xl leading-relaxed">
              {isBn
                ? 'আপনার আইনি সহায়তার আবেদন জমা দিন, লাইভ কেস স্ট্যাটাস ট্র্যাক করুন এবং বিনামূল্যে DLAO ও প্যানেল আইনজীবীর সহায়তা নিন।'
                : 'Submit your legal aid application, track live status updates in real-time, and access free District Legal Aid and panel counsel representation.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'মোট আবেদন' : 'Total Applications'}</span>
              <FileText className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {myCases.length}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'আপনার সাবমিটকৃত কেস' : 'Submitted case records'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'বিচারাধীন / পর্যালোচনায়' : 'Pending Review'}</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {pendingCases}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'DLAO যাচাই চলছে' : 'Awaiting officer review'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'আইনজীবী নির্ধারিত' : 'Active Representation'}</span>
              <Sparkles className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {approvedCases}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'প্যানেল কাউন্সিলের অধীনে' : 'Assigned panel counsel'}
            </p>
          </div>

          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 shadow-xs space-y-1">
            <div className="flex items-center justify-between text-[#426357] dark:text-emerald-200/70 text-xs">
              <span>{isBn ? 'নিষ্পন্ন / মীমাংসিত' : 'Resolved & Closed'}</span>
              <CheckCircle2 className="w-4 h-4 text-[#059669]" />
            </div>
            <p className="text-2xl font-bold text-[#0A2E23] dark:text-white font-mono">
              {resolvedCases}
            </p>
            <p className="text-[11px] text-[#547A6C] dark:text-emerald-200/60">
              {isBn ? 'সফল আইনি সমাধান' : 'Successfully concluded'}
            </p>
          </div>
        </div>

        {/* Tab Content */}
        {activeTab === 'citizen' && (
          <CitizenPortal
            lang={lang}
            user={user}
            profile={profile}
            cases={cases}
            mediations={mediations}
            prefill={prefill}
            onApplicationSubmitted={onApplicationSubmitted}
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
