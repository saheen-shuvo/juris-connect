import React from 'react';
import { DashboardHeader } from './DashboardHeader';
import { DashboardSidebar } from './DashboardSidebar';
import { getNavItemsForRole } from './dashboardConfig';
import type { User } from 'firebase/auth';
import type { UserProfile } from '../../types/legalbd';
import type { Lang } from '../../lib/i18n';

interface DashboardLayoutProps {
  user: User;
  profile: UserProfile;
  lang: Lang;
  darkMode: boolean;
  onToggleLang: () => void;
  onToggleDarkMode: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  brandTitle: string;
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  children: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  user,
  profile,
  lang,
  darkMode,
  onToggleLang,
  onToggleDarkMode,
  onOpenProfile,
  onSignOut,
  brandTitle,
  activeTab,
  onSelectTab,
  children,
}) => {
  const navItems = getNavItemsForRole(profile.role);

  return (
    <div className="min-h-screen flex flex-col bg-[#F3FBF7] dark:bg-[#061913] text-[#0A2E23] dark:text-emerald-50 font-sans">
      <DashboardHeader
        user={user}
        profile={profile}
        lang={lang}
        darkMode={darkMode}
        onToggleLang={onToggleLang}
        onToggleDarkMode={onToggleDarkMode}
        onOpenProfile={onOpenProfile}
        onSignOut={onSignOut}
        brandTitle={brandTitle}
      />

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          <DashboardSidebar
            navItems={navItems}
            activeTab={activeTab}
            onSelectTab={onSelectTab}
            lang={lang}
            profile={profile}
          />

          <div className="flex-1 w-full min-w-0">{children}</div>
        </div>
      </main>
    </div>
  );
};
