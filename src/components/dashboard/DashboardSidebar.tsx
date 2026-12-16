import React from 'react';
import {
  ArrowRightLeft,
  FileText,
  Home,
  ListChecks,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { NavItem } from './dashboardConfig';
import type { Lang } from '../../lib/i18n';
import type { UserProfile } from '../../types/legalbd';
import { JurisConnectLogo } from '../OfficialEmblems';

interface DashboardSidebarProps {
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  onNavigateOverview?: () => void;
  lang: Lang;
  profile: UserProfile;
}

export const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
  navItems,
  activeTab,
  onSelectTab,
  onNavigateOverview,
  lang,
  profile,
}) => {
  const isBn = lang === 'bn';

  const getIcon = (iconName: string) => {
    switch (iconName) {
      case 'FileText':
        return <FileText className="w-4 h-4" />;
      case 'Sparkles':
        return <Sparkles className="w-4 h-4" />;
      case 'UserPlus':
        return <UserPlus className="w-4 h-4" />;
      case 'ListChecks':
        return <ListChecks className="w-4 h-4" />;
      case 'ShieldCheck':
        return <ShieldCheck className="w-4 h-4" />;
      case 'ArrowRightLeft':
        return <ArrowRightLeft className="w-4 h-4" />;
      default:
        return <FileText className="w-4 h-4" />;
    }
  };

  return (
    <aside className="w-full lg:w-64 shrink-0 space-y-3 lg:space-y-4">
      {/* Role Summary Card */}
      <div className="bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl p-3.5 sm:p-4 flex lg:flex-col items-center lg:items-stretch justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <JurisConnectLogo className="w-7 h-7 lg:w-6 lg:h-6 shrink-0" />
          <div className="min-w-0">
            <span className="hidden lg:block text-xs font-bold text-[#9A6704] dark:text-[#F4C44E] tracking-wide">
              {isBn ? 'সক্রিয় ওয়ার্কস্পেস' : 'Active Workspace'}
            </span>
            <h2 className="lg:hidden text-xs sm:text-sm font-bold text-[#146B47] dark:text-[#F4C44E] truncate">
              {profile.displayName}
            </h2>
            <p className="lg:hidden text-[11px] text-[#3C5242] dark:text-[#D5E2D4]/80 capitalize truncate">
              {profile.role} · {profile.district}
            </p>
          </div>
        </div>
        <div className="hidden lg:block">
          <h2 className="text-sm font-bold text-[#146B47] dark:text-[#F7F4E8] truncate">
            {profile.displayName}
          </h2>
          <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/80 capitalize">
            Role: <span className="font-semibold text-[#9A6704] dark:text-[#F4C44E]">{profile.role}</span> · {profile.district}
          </p>
        </div>
        {onNavigateOverview && (
          <button
            type="button"
            onClick={onNavigateOverview}
            className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#FEF7DE] dark:bg-[#153326] border border-[#E7CF86] dark:border-[#2D5D46] text-[#9A6704] dark:text-[#F4C44E] shrink-0 cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            <span>{isBn ? 'হোম' : 'Home'}</span>
          </button>
        )}
      </div>

      {/* Navigation Links (horizontal wrap on mobile/tablet, vertical sidebar on lg+) */}
      <nav className="bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl p-2 flex flex-wrap lg:flex-col gap-1.5 lg:gap-1 shadow-xs">
        {onNavigateOverview && (
          <button
            type="button"
            onClick={onNavigateOverview}
            className="hidden lg:flex w-full items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/70 dark:hover:bg-[#153326] hover:text-[#11291D] dark:hover:text-white transition-colors cursor-pointer border-b border-[#DFD8BA]/70 dark:border-[#224A38] mb-1"
          >
            <Home className="w-4 h-4 text-[#9A6704] dark:text-[#F4C44E]" />
            <span className="truncate">{isBn ? 'হোমপেজ (মূল পাতা)' : 'Home (Overview)'}</span>
          </button>
        )}
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex-1 sm:flex-initial lg:w-full flex items-center justify-center lg:justify-start gap-2 lg:gap-3 px-3 py-2 lg:px-3.5 lg:py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#146B47] text-white shadow-xs'
                  : 'text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/70 dark:hover:bg-[#153326] hover:text-[#11291D] dark:hover:text-white'
              }`}
            >
              {getIcon(item.iconName)}
              <span className="truncate">{isBn ? item.labelBn : item.labelEn}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
