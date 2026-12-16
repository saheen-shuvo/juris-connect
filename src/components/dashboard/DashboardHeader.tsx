import React from 'react';
import { Languages, Moon, Sun, User as UserIcon, LogOut, Home } from 'lucide-react';
import { JurisConnectLogo } from '../OfficialEmblems';
import type { User } from 'firebase/auth';
import type { UserProfile } from '../../types/legalbd';
import type { Lang } from '../../lib/i18n';

interface DashboardHeaderProps {
  user: User;
  profile: UserProfile;
  lang: Lang;
  darkMode: boolean;
  onToggleLang: () => void;
  onToggleDarkMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  onNavigateOverview: () => void;
  brandTitle: string;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  user,
  profile,
  lang,
  darkMode,
  onToggleLang,
  onToggleDarkMode,
  onOpenProfile,
  onSignOut,
  onNavigateOverview,
  brandTitle,
}) => {
  const isBn = lang === 'bn';

  const roleLabels: Record<string, { en: string; bn: string }> = {
    citizen: { en: 'Citizen', bn: 'নাগরিক' },
    udc: { en: 'UDC Officer', bn: 'ইউডিসি কর্মকর্তা' },
    dlao: { en: 'DLAO Officer', bn: 'জেলা লিগাল এইড কর্মকর্তা' },
    lawyer: { en: 'Panel Lawyer', bn: 'প্যানেল আইনজীবী' },
    chairman: { en: 'Committee Chair', bn: 'কমিটি চেয়ারম্যান' },
    case_support: { en: 'Case Support', bn: 'কেস সাপোর্ট স্টাফ' },
    mediator: { en: 'Mediator', bn: 'মধ্যস্থতাকারী' },
    admin: { en: 'System Administrator', bn: 'সিস্টেম অ্যাডমিনিস্ট্রেটর' },
  };

  const roleMeta = roleLabels[profile.role] || { en: profile.role, bn: profile.role };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF8F0]/95 dark:bg-[#081811]/95 backdrop-blur border-b border-[#DFD8BA] dark:border-[#224A38]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand & Role Metadata */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onNavigateOverview}
            title={isBn ? 'মূল পাতা (হোম)' : 'Go to Homepage'}
            className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-[#11291D] dark:text-[#F7F4E8] whitespace-nowrap font-sans hover:opacity-85 transition-opacity cursor-pointer"
          >
            <JurisConnectLogo className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
            <span className="hidden sm:inline">{brandTitle}</span>
          </button>
          <span className="hidden md:inline-flex items-center px-2.5 py-1 text-[11px] font-semibold bg-[#FEF7DE] dark:bg-[#241E0A] text-[#9A6704] dark:text-[#F4C44E] border border-[#E7CF86] dark:border-[#6B5416] rounded-lg">
            {isBn ? roleMeta.bn : roleMeta.en} · {profile.district}
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onNavigateOverview}
            aria-label={isBn ? 'মূল পাতা (হোম)' : 'Home / Overview'}
            title={isBn ? 'মূল পাতা' : 'Home / Overview'}
            className="p-1.5 sm:p-2 rounded-lg text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/80 dark:hover:bg-[#153326] transition-colors cursor-pointer inline-flex items-center gap-1 text-xs font-semibold"
          >
            <Home className="w-4 h-4 shrink-0 text-[#9A6704] dark:text-[#F4C44E]" />
            <span className="hidden sm:inline">{isBn ? 'মূল পাতা' : 'Home'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            aria-label={isBn ? 'Switch to English' : 'বাংলায় পরিবর্তন করুন'}
            title={isBn ? 'English' : 'বাংলা'}
            className="p-1.5 sm:p-2 rounded-lg text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/80 dark:hover:bg-[#153326] transition-colors cursor-pointer"
          >
            <Languages className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={darkMode ? 'Light Mode' : 'Dark Mode'}
            className="p-1.5 sm:p-2 rounded-lg text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/80 dark:hover:bg-[#153326] transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4 text-[#F4C44E]" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserIcon className="w-3.5 h-3.5 shrink-0 text-[#F4C44E]" />
            <span className="max-w-[74px] min-[400px]:max-w-[110px] sm:max-w-[140px] truncate">
              {profile.displayName || user.displayName || 'Account'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title={isBn ? 'সাইন আউট' : 'Sign Out'}
            className="p-1.5 sm:p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
