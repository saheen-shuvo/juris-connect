import React from 'react';
import { Languages, Moon, Sun, User as UserIcon, LogOut } from 'lucide-react';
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
    <header className="sticky top-0 z-40 bg-[#F3FBF7]/95 dark:bg-[#061913]/95 backdrop-blur border-b border-[#CBECE0] dark:border-[#164638]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand & Role Badge */}
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[#0A2E23] dark:text-white whitespace-nowrap font-sans">
            <JurisConnectLogo className="w-8 h-8 shrink-0" />
            <span className="hidden sm:inline">{brandTitle}</span>
          </div>
          <span className="hidden md:inline-flex items-center px-2.5 py-1 text-[11px] font-semibold bg-[#D1FAE5] dark:bg-[#103228] text-[#059669] dark:text-[#6EE7B7] border border-[#A7F3D0] dark:border-[#1D5242] rounded-full">
            {isBn ? roleMeta.bn : roleMeta.en} ({profile.district})
          </span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLang}
            aria-label={isBn ? 'Switch to English' : 'বাংলায় পরিবর্তন করুন'}
            title={isBn ? 'English' : 'বাংলা'}
            className="p-2 rounded-lg text-[#426357] dark:text-emerald-200 hover:bg-[#D1FAE5]/70 dark:hover:bg-[#103228] transition-colors cursor-pointer"
          >
            <Languages className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={darkMode ? 'Light Mode' : 'Dark Mode'}
            className="p-2 rounded-lg text-[#426357] dark:text-emerald-200 hover:bg-[#D1FAE5]/70 dark:hover:bg-[#103228] transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserIcon className="w-3.5 h-3.5" />
            <span className="max-w-[100px] sm:max-w-[140px] truncate">
              {profile.displayName || user.displayName || 'Account'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            title={isBn ? 'সাইন আউট' : 'Sign Out'}
            className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
