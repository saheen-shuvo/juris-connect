import React from 'react';
import {
  ArrowRightLeft,
  FileText,
  ListChecks,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type { NavItem } from './dashboardConfig';
import type { Lang } from '../../lib/i18n';
import type { UserProfile } from '../../types/legalbd';

interface DashboardSidebarProps {
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  lang: Lang;
  profile: UserProfile;
}

export const DashboardSidebar: React.FC<DashboardSidebarProps> = ({
  navItems,
  activeTab,
  onSelectTab,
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
    <aside className="w-full lg:w-64 shrink-0 space-y-4">
      {/* Role Summary Card */}
      <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-4 space-y-2 shadow-xs">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse" />
          <span className="text-xs font-bold text-[#0A2E23] dark:text-white uppercase tracking-wider">
            {isBn ? 'সক্রিয় ওয়ার্কস্পেস' : 'Active Workspace'}
          </span>
        </div>
        <div>
          <h2 className="text-sm font-bold text-[#059669] dark:text-[#6EE7B7]">
            {profile.displayName}
          </h2>
          <p className="text-xs text-[#426357] dark:text-emerald-200/75 capitalize">
            Role: <span className="font-semibold">{profile.role}</span> · {profile.district}
          </p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-2 space-y-1 shadow-xs">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#059669] text-white shadow-xs'
                  : 'text-[#426357] dark:text-emerald-100/80 hover:bg-[#D1FAE5]/60 dark:hover:bg-[#103228] hover:text-[#0A2E23] dark:hover:text-white'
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
