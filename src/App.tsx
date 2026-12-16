import React, { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  OperationType,
  handleFirestoreError,
} from './lib/firebase';
import {
  ensureUserProfile,
  subscribeAllUsersForAdmin,
  subscribeAssignedCases,
  subscribeAuditLogs,
  subscribeCases,
  subscribeCommitteeDecisions,
  subscribeMediations,
  subscribeReferrals,
  subscribeStaffRoster,
  updateMyPrivateInfo,
  type AdminDirectoryErrorKind,
} from './lib/caseService';
import {
  canAccessTab,
  canSubmitCitizenDraft,
  getDefaultTabForRole,
} from './lib/permissions';
import { normalizeApplicationDraft } from './lib/draftContinuity';
import { COPY, type Lang } from './lib/i18n';
import {
  ROLE_LABELS,
  type ApplicationDraft,
  type AuditLog,
  type CaseReferral,
  type CommitteeDecision,
  type LegalCase,
  type MediationSession,
  type UserPrivateInfo,
  type UserProfile,
} from './types/legalbd';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OverviewLanding } from './components/OverviewLanding';
import { CitizenPortal } from './components/CitizenPortal';
import { DlaoDesk } from './components/DlaoDesk';
import { MediationAndReferralDesk } from './components/MediationAndReferralDesk';
import {
  AiLegalAssistant,
  SupervisoryConsole,
} from './components/SupervisoryAndAiConsole';
import {
  BangladeshCivicSeal,
  JurisConnectLogo,
  NlasoInstitutionalSeal,
} from './components/OfficialEmblems';
import { InstitutionalSupportSection } from './components/InstitutionalSupportSection';
import { AuthModal } from './components/AuthModal';
import { CitizenDashboard } from './components/dashboards/CitizenDashboard';
import { UdcDashboard } from './components/dashboards/UdcDashboard';
import { DlaoDashboard } from './components/dashboards/DlaoDashboard';
import { LawyerDashboard } from './components/dashboards/LawyerDashboard';
import { ChairmanDashboard } from './components/dashboards/ChairmanDashboard';
import { CaseSupportDashboard } from './components/dashboards/CaseSupportDashboard';
import { MediatorDashboard } from './components/dashboards/MediatorDashboard';
import { AdminDashboard } from './components/dashboards/AdminDashboard';

type ActiveTab = 'overview' | 'citizen' | 'dlao' | 'mediation' | 'supervisory' | 'ai';

function JurisConnectApp() {
  const [lang, setLang] = useState<Lang>('en');
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [pendingTab, setPendingTab] = useState<ActiveTab | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [applicationDraft, setApplicationDraft] = useState<ApplicationDraft | null>(null);
  const applicationDraftRef = React.useRef<ApplicationDraft | null>(null);
  const pendingTabRef = React.useRef<ActiveTab | null>(null);
  const openAuthAfterSignOutRef = React.useRef(false);

  const updatePendingTab = (tab: ActiveTab | null) => {
    pendingTabRef.current = tab;
    setPendingTab(tab);
  };

  const updateApplicationDraft = (draft: ApplicationDraft | null) => {
    const normalized = draft ? normalizeApplicationDraft(draft) : null;
    applicationDraftRef.current = normalized;
    setApplicationDraft(normalized);
  };

  // Auth & Profile State
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState('');

  // Live Firestore Collections
  const [ownOrAdminCases, setOwnOrAdminCases] = useState<LegalCase[]>([]);
  const [lawyerCases, setLawyerCases] = useState<LegalCase[]>([]);
  const [mediatorCases, setMediatorCases] = useState<LegalCase[]>([]);
  const [udcCases, setUdcCases] = useState<LegalCase[]>([]);
  const [mediations, setMediations] = useState<MediationSession[]>([]);
  const [referrals, setReferrals] = useState<CaseReferral[]>([]);
  const [decisions, setDecisions] = useState<CommitteeDecision[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [staffRoster, setStaffRoster] = useState<UserProfile[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [allUsersLoading, setAllUsersLoading] = useState(false);
  const [allUsersError, setAllUsersError] = useState<string | null>(null);
  const [allUsersErrorKind, setAllUsersErrorKind] = useState<AdminDirectoryErrorKind | null>(null);

  // Safe Contact & Consent Profile Drawer
  const [profileDrawerOpen, setProfileDrawerOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [nidInput, setNidInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [safeContactPref, setSafeContactPref] = useState(true);
  const [savingPrivate, setSavingPrivate] = useState(false);

  const t = COPY[lang];

  const isBootstrappedAdmin = Boolean(
    user?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
  );

  const isAdminUser = Boolean(isBootstrappedAdmin || profile?.role === 'admin');

  const hasDistrictAccess = Boolean(
    isAdminUser ||
      profile?.role === 'dlao' ||
      profile?.role === 'chairman' ||
      profile?.role === 'case_support' ||
      profile?.role === 'mediator'
  );

  // Sync .dark class on <html>
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    if (!profileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !authModalOpen) {
        e.preventDefault();
        setProfileDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [profileDrawerOpen, authModalOpen]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const prof = await ensureUserProfile(firebaseUser);
          setProfile(prof);
          setAuthError('');
          const verifiedBootstrap = Boolean(
            firebaseUser.emailVerified &&
              firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
          );
          const resolvedRole = verifiedBootstrap ? 'admin' : prof.role;
          setActiveTab((prev) => {
            if (prev === 'overview') return prev;
            if (prev) return prev;
            if (canSubmitCitizenDraft(resolvedRole)) {
              return (
                pendingTabRef.current ||
                (applicationDraftRef.current ? 'citizen' : getDefaultTabForRole(resolvedRole))
              );
            }
            if (pendingTabRef.current === 'citizen') {
              updatePendingTab(null);
            }
            return getDefaultTabForRole(resolvedRole);
          });
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Profile setup error');
        }
      } else {
        setProfile(null);
        setAuthError('');
        setActiveTab('overview');
        if (openAuthAfterSignOutRef.current) {
          openAuthAfterSignOutRef.current = false;
          setAuthModalOpen(true);
        }
        setOwnOrAdminCases([]);
        setLawyerCases([]);
        setMediatorCases([]);
        setUdcCases([]);
        setMediations([]);
        setReferrals([]);
        setDecisions([]);
        setAuditLogs([]);
        setStaffRoster([]);
        setAllUsers([]);
        setAllUsersLoading(false);
        setAllUsersError(null);
        setAllUsersErrorKind(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProfile(null);
      setOwnOrAdminCases([]);
      setLawyerCases([]);
      setMediatorCases([]);
      setUdcCases([]);
      setMediations([]);
      setReferrals([]);
      setDecisions([]);
      setAuditLogs([]);
      setStaffRoster([]);
      setAllUsers([]);
      setAllUsersLoading(false);
      setAllUsersError(null);
      setAllUsersErrorKind(null);
      return;
    }

    // Immediately clear previous user's data when account changes
    setOwnOrAdminCases([]);
    setLawyerCases([]);
    setMediatorCases([]);
    setUdcCases([]);
    setMediations([]);
    setReferrals([]);
    setDecisions([]);
    setAuditLogs([]);
    setStaffRoster([]);
    setAllUsers([]);
    setAllUsersLoading(false);
    setAllUsersError(null);
    setAllUsersErrorKind(null);

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (snap.exists()) {
            const nextProfile = snap.data() as UserProfile;
            setProfile(nextProfile);
            setAuthError('');
            const verifiedBootstrap = Boolean(
              user.emailVerified &&
                user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
            );
            const resolvedRole = verifiedBootstrap ? 'admin' : nextProfile.role;
            setActiveTab((prev) => {
              if (prev === 'overview') return prev;
              if (prev) return prev;
              if (canSubmitCitizenDraft(resolvedRole)) {
                return (
                  pendingTabRef.current ||
                  (applicationDraftRef.current ? 'citizen' : getDefaultTabForRole(resolvedRole))
                );
              }
              if (pendingTabRef.current === 'citizen') {
                updatePendingTab(null);
              }
              return getDefaultTabForRole(resolvedRole);
            });
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'users', user.uid, 'private', 'info'),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as UserPrivateInfo;
            setPhoneInput(data.phone || '');
            setNidInput(data.nidLast4 || '');
            setAddressInput(data.address || '');
            setSafeContactPref(data.safeContactPreferred);
          }
        },
        (err) =>
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}/private/info`)
      )
    );

    const userDistrict = profile?.district || 'Dhaka';
    unsubs.push(subscribeCases(user.uid, hasDistrictAccess, isAdminUser, userDistrict, setOwnOrAdminCases));
    if (!hasDistrictAccess) {
      unsubs.push(subscribeAssignedCases(user.uid, 'assignedLawyerUid', setLawyerCases));
      unsubs.push(subscribeAssignedCases(user.uid, 'assignedMediatorUid', setMediatorCases));
      unsubs.push(subscribeAssignedCases(user.uid, 'filedByUid', setUdcCases));
    }
    unsubs.push(subscribeMediations(user.uid, hasDistrictAccess, isAdminUser, userDistrict, setMediations));
    unsubs.push(subscribeReferrals(user.uid, hasDistrictAccess, isAdminUser, userDistrict, setReferrals));
    unsubs.push(subscribeCommitteeDecisions(user.uid, hasDistrictAccess, isAdminUser, userDistrict, setDecisions));
    unsubs.push(subscribeAuditLogs(user.uid, hasDistrictAccess, isAdminUser, userDistrict, setAuditLogs));
    unsubs.push(subscribeStaffRoster(setStaffRoster));
    if (isAdminUser || profile?.role === 'chairman' || profile?.role === 'dlao') {
      unsubs.push(
        subscribeAllUsersForAdmin(
          setAllUsers,
          ({ loading, error, errorKind }) => {
            setAllUsersLoading(loading);
            setAllUsersError(error);
            setAllUsersErrorKind(errorKind ?? null);
          },
          { isAdminUser }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user?.uid, isAdminUser, hasDistrictAccess, profile?.role, profile?.district]);

  const mergedCases = React.useMemo(() => {
    const map = new Map<string, LegalCase>();
    [...ownOrAdminCases, ...lawyerCases, ...mediatorCases, ...udcCases].forEach((c) =>
      map.set(c.id, c)
    );
    return Array.from(map.values());
  }, [ownOrAdminCases, lawyerCases, mediatorCases, udcCases]);

  const handleSignIn = () => {
    setAuthError('');
    setAuthModalOpen(true);
  };

  const handleAuthenticated = (role: UserProfile['role']) => {
    setAuthError('');
    if (canSubmitCitizenDraft(role)) {
      if (pendingTabRef.current) {
        setActiveTab(pendingTabRef.current);
        updatePendingTab(null);
        return;
      }
      if (applicationDraftRef.current) {
        setActiveTab('citizen');
        return;
      }
      setActiveTab(getDefaultTabForRole(role));
      return;
    }

    // Staff account signed in: preserve role-based dashboard routing and keep pending citizen draft in memory.
    if (pendingTabRef.current && pendingTabRef.current !== 'citizen' && canAccessTab(role, pendingTabRef.current)) {
      setActiveTab(pendingTabRef.current);
      updatePendingTab(null);
      return;
    }
    updatePendingTab(null);
    setActiveTab(getDefaultTabForRole(role));
  };

  const handleSignOut = async () => {
    setAuthError('');
    openAuthAfterSignOutRef.current = false;
    updatePendingTab(null);
    await signOut(auth);
    setActiveTab('overview');
  };

  const handleSwitchAccountForDraft = async () => {
    setAuthError('');
    setProfileDrawerOpen(false);
    updatePendingTab(applicationDraftRef.current ? 'citizen' : null);
    openAuthAfterSignOutRef.current = true;
    await signOut(auth);
  };

  const handleDiscardDraft = () => {
    updateApplicationDraft(null);
    if (!user && pendingTabRef.current === 'citizen') {
      updatePendingTab(null);
    }
  };

  const handleStartApplication = (data?: ApplicationDraft) => {
    if (data !== undefined) {
      updateApplicationDraft(data);
    }
    if (!user) {
      updatePendingTab('citizen');
      setAuthError('');
      setAuthModalOpen(true);
      return;
    }
    const currentRole = isBootstrappedAdmin ? 'admin' : profile?.role;
    if (!canSubmitCitizenDraft(currentRole)) {
      setActiveTab(currentRole ? getDefaultTabForRole(currentRole) : 'overview');
      return;
    }
    setActiveTab('citizen');
  };

  const handleSavePrivateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingPrivate(true);
    try {
      await updateMyPrivateInfo(user.uid, {
        phone: phoneInput,
        nidLast4: nidInput,
        address: addressInput,
        safeContactPreferred: safeContactPref,
        informedConsent: true,
      });
      setProfileDrawerOpen(false);
    } finally {
      setSavingPrivate(false);
    }
  };

  const handleProtectedTab = (tab: ActiveTab) => {
    setMobileMenuOpen(false);
    if (tab === 'overview') {
      setActiveTab('overview');
      return;
    }
    if (tab !== 'ai' && !user) {
      updatePendingTab(tab);
      setAuthModalOpen(true);
      return;
    }
    if (!canAccessTab(profile?.role, tab)) {
      setAuthError('Access Denied: Your account role is not authorized for this workspace.');
      return;
    }
    setActiveTab(tab);
  };

  const handleOpenDashboard = () => {
    setMobileMenuOpen(false);
    setProfileDrawerOpen(false);
    const resolvedRole = isBootstrappedAdmin ? 'admin' : profile?.role || 'citizen';
    setActiveTab(getDefaultTabForRole(resolvedRole));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleNavigateOverview = () => {
    setMobileMenuOpen(false);
    setProfileDrawerOpen(false);
    setActiveTab('overview');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const navItems: Array<{ key: ActiveTab; label: string }> = [
    { key: 'overview', label: t.navOverview },
    { key: 'citizen', label: t.navCitizen },
    { key: 'dlao', label: t.navDlao },
    { key: 'mediation', label: t.navMediation },
    { key: 'supervisory', label: t.navSupervisory },
    { key: 'ai', label: t.navAi },
  ];

  if (user && profile && activeTab !== 'overview') {
    const role = isBootstrappedAdmin ? 'admin' : profile.role;
    const isCitizenDraftEligible = canSubmitCitizenDraft(role);
    const dashboardProps = {
      user,
      profile,
      lang,
      darkMode,
      cases: mergedCases,
      mediations,
      referrals,
      decisions,
      auditLogs,
      allUsers,
      allUsersLoading,
      allUsersError,
      allUsersErrorKind,
      onRefreshAllUsers: () => {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('jurisconnect:refresh-users'));
        }
      },
      staffRoster,
      isAdminUser,
      prefill: isCitizenDraftEligible ? applicationDraft : null,
      onApplicationSubmitted: () => updateApplicationDraft(null),
      onToggleLang: () => setLang((prev) => (prev === 'en' ? 'bn' : 'en')),
      onToggleDarkMode: () => setDarkMode((prev) => !prev),
      onOpenProfile: () => setProfileDrawerOpen(true),
      onSignOut: handleSignOut,
      onNavigateOverview: handleNavigateOverview,
      brandTitle: t.brand,
    };

    let dashboardContent = <CitizenDashboard {...dashboardProps} />;
    if (role === 'udc') dashboardContent = <UdcDashboard {...dashboardProps} />;
    else if (role === 'dlao') dashboardContent = <DlaoDashboard {...dashboardProps} />;
    else if (role === 'lawyer') dashboardContent = <LawyerDashboard {...dashboardProps} />;
    else if (role === 'chairman') dashboardContent = <ChairmanDashboard {...dashboardProps} />;
    else if (role === 'case_support') dashboardContent = <CaseSupportDashboard {...dashboardProps} />;
    else if (role === 'mediator') dashboardContent = <MediatorDashboard {...dashboardProps} />;
    else if (role === 'admin') dashboardContent = <AdminDashboard {...dashboardProps} />;

    const pendingDraftNotice =
      applicationDraft && !isCitizenDraftEligible ? (
        <div
          role="status"
          aria-live="polite"
          className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 mt-4"
        >
          <div className="bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800/80 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-amber-950 dark:text-amber-100">
                  {lang === 'bn'
                    ? 'নাগরিক আইনি সহায়তা খসড়া সংরক্ষিত আছে — বর্তমান স্টাফ অ্যাকাউন্ট থেকে জমা দেওয়া যাবে না'
                    : 'Citizen Legal-Aid Draft Preserved — Staff Account Cannot Submit'}
                </p>
                <p className="text-amber-900/90 dark:text-amber-200/85 leading-relaxed">
                  {lang === 'bn'
                    ? `আপনি বর্তমানে "${ROLE_LABELS[role].bn}" হিসেবে সাইন-ইন করেছেন। আপনার খসড়া (${applicationDraft.channel || 'Web'}${applicationDraft.district ? ` · ${applicationDraft.district}` : ''}${applicationDraft.category ? ` · ${applicationDraft.category}` : ''}) সেশন মেমরিতে নিরাপদে সংরক্ষিত রয়েছে, তবে এই স্টাফ অ্যাকাউন্ট নাগরিক আবেদন জমা দিতে পারে না।`
                    : `You are signed in as "${ROLE_LABELS[role].en}". Your unsubmitted draft (${applicationDraft.channel || 'Web'}${applicationDraft.district ? ` · ${applicationDraft.district}` : ''}${applicationDraft.category ? ` · ${applicationDraft.category}` : ''}) remains safely preserved in session memory, but staff accounts cannot submit citizen applications.`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSwitchAccountForDraft}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {lang === 'bn'
                    ? 'নাগরিক অ্যাকাউন্টে গিয়ে খসড়া চালু করুন'
                    : 'Switch to Citizen Account & Resume Draft'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-950 dark:text-amber-200 bg-white dark:bg-[#0E241A] border border-amber-300 dark:border-amber-700 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'খসড়া বাতিল করুন' : 'Discard Draft'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null;

    return (
      <div className="min-h-screen flex flex-col overflow-x-clip bg-[#FAF8F0] dark:bg-[#081811] text-[#11291D] dark:text-[#F7F4E8] transition-colors font-sans">
        {authError && (
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 mt-4">
            <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-[#B91C1C] dark:text-rose-300 text-xs rounded-xl p-3">
              {authError}
            </div>
          </div>
        )}
        {pendingDraftNotice}
        <main className="flex-1 w-full">{dashboardContent}</main>

        {profileDrawerOpen && user && profile && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Account profile and safe contact drawer"
            className="fixed inset-0 z-50 bg-black/50 flex justify-end"
          >
            <div className="w-full max-w-md bg-white dark:bg-[#0E241A] h-full p-6 overflow-y-auto flex flex-col justify-between border-l border-[#DFD8BA] dark:border-[#224A38]">
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-[#DFD8BA] dark:border-[#224A38] pb-4">
                  <div>
                    <h3 className="text-lg font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                      {profile.displayName}
                    </h3>
                    <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/75">
                      Role: {profile.role} · {profile.district}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setProfileDrawerOpen(false)}
                    aria-label="Close account drawer"
                    className="p-1.5 text-[#3C5242] hover:text-[#11291D] dark:text-[#D5E2D4] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSavePrivateProfile} className="space-y-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E]">
                    <ShieldCheck className="w-4 h-4" />
                    <span>PII-Isolated Safe Contact &amp; Consent Settings</span>
                  </div>
                  <div>
                    <label className="block text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="+880 1XXX-XXXXXX"
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-lg font-mono dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 mb-1">
                      NID Last 4 Digits
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={nidInput}
                      onChange={(e) => setNidInput(e.target.value)}
                      placeholder="e.g. 4821"
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-lg font-mono dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 mb-1">
                      District / Union Address
                    </label>
                    <input
                      type="text"
                      value={addressInput}
                      onChange={(e) => setAddressInput(e.target.value)}
                      placeholder="Upazila, Union, or Ward"
                      className="w-full px-3 py-2 text-xs bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-lg dark:text-white"
                    />
                  </div>
                  <label className="flex items-start gap-2 text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={safeContactPref}
                      onChange={(e) => setSafeContactPref(e.target.checked)}
                      className="mt-0.5 accent-[#146B47]"
                    />
                    <span>{t.safeContactText}</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingPrivate}
                    className="w-full py-2.5 text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {savingPrivate ? 'Saving...' : 'Save Private Contact Details'}
                  </button>
                </form>
              </div>

              <div className="pt-6 border-t border-[#DFD8BA] dark:border-[#224A38]">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-[#B91C1C] dark:text-rose-300 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{t.signOut}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <AuthModal
          open={authModalOpen}
          lang={lang}
          onClose={() => {
            setAuthModalOpen(false);
            updatePendingTab(null);
          }}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col overflow-x-clip bg-[#FAF8F0] dark:bg-[#081811] text-[#11291D] dark:text-[#F7F4E8] transition-colors font-sans">
      {/* Top Navbar with Botanical Forest & Warm Gold Theme */}
      <header className="sticky top-0 z-40 bg-[#FAF8F0]/95 dark:bg-[#081811]/95 backdrop-blur border-b border-[#DFD8BA] dark:border-[#224A38]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-6 lg:gap-8">
          {/* Zone 1: Brand Logo + Simple Sans Single-Line Wordmark */}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setActiveTab('overview');
            }}
            className="inline-flex items-center gap-2 sm:gap-2.5 text-lg sm:text-xl font-bold tracking-tight text-[#11291D] dark:text-[#F7F4E8] whitespace-nowrap shrink-0 cursor-pointer font-sans min-w-0"
          >
            <JurisConnectLogo className="w-7 h-7 sm:w-9 sm:h-9 shrink-0 shadow-sm" />
            <div className="flex flex-col text-left">
              <span className="text-[15px] sm:text-lg font-bold tracking-tight text-[#11291D] dark:text-[#F7F4E8] leading-none">
                {t.brand}
              </span>
              <span className="hidden sm:block text-[10px] font-semibold text-[#9A6704] dark:text-[#F4C44E] tracking-wide mt-0.5">
                {lang === 'bn' ? 'জাতীয় আইনগত সহায়তা' : 'National Legal Aid Services'}
              </span>
            </div>
          </button>

          {/* Zone 2: 5 Concise Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium text-[#3C5242] dark:text-[#D5E2D4]/85">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => handleProtectedTab(item.key)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 border-b-2 ${
                  activeTab === item.key
                    ? 'text-[#11291D] dark:text-[#F7F4E8] border-[#C58B12] dark:border-[#F4C44E]'
                    : 'border-transparent hover:text-[#146B47] dark:hover:text-[#F4C44E]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Language & Theme Toggles + User Profile / Dashboard + Mobile Menu Trigger */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
              aria-label={lang === 'en' ? 'Switch to Bangla' : 'Switch to English'}
              title={lang === 'en' ? 'বাংলা' : 'English'}
              className="hidden sm:inline-flex p-2 rounded-lg text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/80 dark:hover:bg-[#153326] transition-colors cursor-pointer"
            >
              <Languages className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={darkMode ? 'Light Mode' : 'Dark Mode'}
              className="hidden sm:inline-flex p-2 rounded-lg text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/80 dark:hover:bg-[#153326] transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-[#F4C44E]" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setProfileDrawerOpen(true)}
                  aria-label={profile?.displayName || user.displayName || 'User Profile'}
                  title={profile?.role ? `${profile.displayName} (${ROLE_LABELS[profile.role].en})` : 'User Profile'}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-semibold text-[#11291D] dark:text-[#F7F4E8] bg-white dark:bg-[#0E241A] hover:bg-[#FEF7DE] dark:hover:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[#9A6704] dark:text-[#F4C44E] shrink-0" />
                  <span className="hidden min-[420px]:inline max-w-[80px] sm:max-w-[140px] truncate">
                    {profile?.displayName || user.displayName || 'Profile'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenDashboard}
                  className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 shrink-0 text-[#F4C44E]" />
                  <span>{lang === 'bn' ? 'ড্যাশবোর্ড' : 'Dashboard'}</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
                  aria-label={lang === 'en' ? 'Switch to Bangla' : 'Switch to English'}
                  className="sm:hidden p-1.5 rounded-lg text-[#3C5242] dark:text-[#D5E2D4] hover:bg-[#EFE9CC]/80 dark:hover:bg-[#153326] cursor-pointer"
                >
                  <Languages className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleSignIn}
                  className="px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.signIn}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((p) => !p)}
              aria-label="Toggle navigation menu"
              className="md:hidden p-1.5 sm:p-2 rounded-lg text-[#11291D] dark:text-[#F7F4E8] hover:bg-[#EFE9CC]/80 dark:hover:bg-[#153326] cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Compact Menu Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-[#DFD8BA] dark:border-[#224A38] bg-white dark:bg-[#0E241A] px-4 py-3 space-y-1.5 shadow-lg">
            {user && (
              <div className="grid grid-cols-2 gap-2 pb-2 mb-1 border-b border-[#DFD8BA]/80 dark:border-[#224A38]">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setProfileDrawerOpen(true);
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] text-[#11291D] dark:text-[#F7F4E8]"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[#9A6704] dark:text-[#F4C44E] shrink-0" />
                  <span className="truncate">{profile?.displayName || user.displayName || 'Profile'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenDashboard}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold bg-[#146B47] text-white"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 shrink-0 text-[#F4C44E]" />
                  <span>{lang === 'bn' ? 'ড্যাশবোর্ড' : 'Dashboard'}</span>
                </button>
              </div>
            )}
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => handleProtectedTab(item.key)}
                className={`block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                  activeTab === item.key
                    ? 'bg-[#FEF7DE] dark:bg-[#153326] text-[#9A6704] dark:text-[#F4C44E]'
                    : 'text-[#11291D] dark:text-[#F7F4E8]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="sm:hidden grid grid-cols-2 gap-2 pt-2 mt-1 border-t border-[#DFD8BA]/80 dark:border-[#224A38]">
              <button
                type="button"
                onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#FAF8F0] dark:bg-[#153326] text-[#11291D] dark:text-[#F7F4E8]"
              >
                <Languages className="w-3.5 h-3.5 text-[#146B47] dark:text-[#F4C44E]" />
                <span>{lang === 'en' ? 'বাংলা (BN)' : 'English (EN)'}</span>
              </button>
              <button
                type="button"
                onClick={() => setDarkMode((prev) => !prev)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#FAF8F0] dark:bg-[#153326] text-[#11291D] dark:text-[#F7F4E8]"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-[#F4C44E]" /> : <Moon className="w-3.5 h-3.5 text-[#146B47]" />}
                <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {authError && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 mt-4">
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-[#B91C1C] dark:text-rose-300 text-xs rounded-xl p-3">
            {authError}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-6">
        {activeTab === 'overview' && (
          <OverviewLanding
            lang={lang}
            cases={mergedCases}
            isAuthenticated={Boolean(user)}
            user={user}
            profile={profile}
            userRole={isBootstrappedAdmin ? 'admin' : profile?.role}
            hasDistrictAccess={hasDistrictAccess}
            isAdminUser={isAdminUser}
            initialDraft={applicationDraft}
            onSignIn={handleSignIn}
            onStartApplication={handleStartApplication}
            onPreserveDraft={updateApplicationDraft}
            onApplicationSubmitted={() => updateApplicationDraft(null)}
            onNavigateTab={(tab) => handleProtectedTab(tab)}
          />
        )}

        {activeTab === 'citizen' && user && profile && (
          canSubmitCitizenDraft(isBootstrappedAdmin ? 'admin' : profile.role) ? (
            <CitizenPortal
              lang={lang}
              user={user}
              profile={profile}
              cases={mergedCases}
              mediations={mediations}
              prefill={applicationDraft}
              onApplicationSubmitted={() => updateApplicationDraft(null)}
            />
          ) : (
            <div className="bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl p-8 text-center space-y-3 my-8">
              <h2 className="text-lg font-bold text-[#11291D] dark:text-[#F7F4E8]">
                {lang === 'bn'
                  ? 'শুধুমাত্র নাগরিক ও ইউডিসি অ্যাকাউন্টের জন্য'
                  : 'Citizen & UDC Accounts Only'}
              </h2>
              <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/80 max-w-md mx-auto">
                {lang === 'bn'
                  ? 'স্টাফ অ্যাকাউন্ট থেকে নাগরিক আইনি সহায়তা আবেদন জমা দেওয়া যায় না। আপনার কোনো খসড়া থাকলে সেটি সেশন মেমরিতে সংরক্ষিত রয়েছে।'
                  : 'Staff accounts cannot submit citizen legal-aid applications. Any unsubmitted draft remains safely preserved in session memory.'}
              </p>
            </div>
          )
        )}

        {activeTab === 'dlao' && user && profile && (
          isAdminUser ||
          profile.role === 'dlao' ||
          profile.role === 'lawyer' ||
          profile.role === 'case_support' ||
          profile.role === 'chairman' ? (
            <DlaoDesk
              lang={lang}
              user={user}
              profile={profile}
              cases={mergedCases}
              staffRoster={staffRoster}
              isAdminUser={isAdminUser}
            />
          ) : (
            <div className="bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl p-8 text-center space-y-3 my-8">
              <h2 className="text-lg font-bold text-[#11291D] dark:text-[#F7F4E8]">
                {lang === 'bn' ? 'শুধুমাত্র অনুমোদিত কর্মকর্তাদের জন্য' : 'Authorized Legal Aid Staff Only'}
              </h2>
              <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/80 max-w-md mx-auto">
                {lang === 'bn'
                  ? 'DLAO কেস ডেস্ক শুধুমাত্র অনুমোদিত DLAO কর্মকর্তা, কেস সাপোর্ট, প্যানেল আইনজীবী ও চেয়ারম্যানদের জন্য সংরক্ষিত।'
                  : 'The DLAO Case Desk is restricted to administrator-provisioned DLAO officers, case support staff, panel lawyers, and committee chairs.'}
              </p>
            </div>
          )
        )}

        {activeTab === 'mediation' && user && profile && (
          <MediationAndReferralDesk
            lang={lang}
            user={user}
            profile={profile}
            cases={mergedCases}
            mediations={mediations}
            referrals={referrals}
            staffRoster={staffRoster}
            isAdminUser={isAdminUser}
          />
        )}

        {activeTab === 'supervisory' && user && profile && (
          isAdminUser || profile.role === 'dlao' || profile.role === 'chairman' ? (
            <SupervisoryConsole
              lang={lang}
              user={user}
              profile={profile}
              cases={mergedCases}
              mediations={mediations}
              decisions={decisions}
              auditLogs={auditLogs}
              allUsers={allUsers}
              allUsersLoading={allUsersLoading}
              allUsersError={allUsersError}
              allUsersErrorKind={allUsersErrorKind}
              onRefreshAllUsers={() => {
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('jurisconnect:refresh-users'));
                }
              }}
              isAdminUser={isAdminUser}
            />
          ) : (
            <div className="bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl p-8 text-center space-y-3 my-8">
              <h2 className="text-lg font-bold text-[#11291D] dark:text-[#F7F4E8]">
                {lang === 'bn' ? 'তদারকি ও প্রশাসন কনসোল সংরক্ষিত' : 'Supervisory & Admin Access Restricted'}
              </h2>
              <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/80 max-w-md mx-auto">
                {lang === 'bn'
                  ? 'এই কনসোল শুধুমাত্র জেলা চেয়ারম্যান, DLAO এবং সিস্টেম অ্যাডমিনিস্ট্রেটরদের জন্য।'
                  : 'Supervisory analytics and RBAC provisioning are restricted to authorized DLAO officers, committee chairs, and administrators.'}
              </p>
            </div>
          )
        )}

        {activeTab === 'ai' && (
          <AiLegalAssistant
            lang={lang}
            cases={mergedCases}
            user={user}
            profile={profile}
            onOpenAuth={handleSignIn}
          />
        )}
      </main>

      {/* Safe Contact & Profile Drawer */}
      {profileDrawerOpen && user && profile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Account profile and safe contact drawer"
          className="fixed inset-0 z-50 bg-black/50 flex justify-end"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#0E241A] h-full p-6 overflow-y-auto flex flex-col justify-between border-l border-[#DFD8BA] dark:border-[#224A38]">
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-[#DFD8BA] dark:border-[#224A38] pb-4">
                <div>
                  <h3 className="text-lg font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                    {profile.displayName}
                  </h3>
                  <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/75">
                    Role: {profile.role} · {profile.district}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileDrawerOpen(false)}
                  aria-label="Close account drawer"
                  className="p-1.5 text-[#3C5242] hover:text-[#11291D] dark:text-[#D5E2D4] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSavePrivateProfile} className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>PII-Isolated Safe Contact &amp; Consent Settings</span>
                </div>
                <div>
                  <label className="block text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="+880 1XXX-XXXXXX"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-lg font-mono dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 mb-1">
                    NID Last 4 Digits
                  </label>
                  <input
                    type="text"
                    maxLength={10}
                    value={nidInput}
                    onChange={(e) => setNidInput(e.target.value)}
                    placeholder="e.g. 4821"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-lg font-mono dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 mb-1">
                    District / Union Address
                  </label>
                  <input
                    type="text"
                    value={addressInput}
                    onChange={(e) => setAddressInput(e.target.value)}
                    placeholder="Upazila, Union, or Ward"
                    className="w-full px-3 py-2 text-xs bg-[#FAF8F0] dark:bg-[#153326] border border-[#DFD8BA] dark:border-[#2D5D46] rounded-lg dark:text-white"
                  />
                </div>
                <label className="flex items-start gap-2 text-xs text-[#3C5242] dark:text-[#D5E2D4]/85 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={safeContactPref}
                    onChange={(e) => setSafeContactPref(e.target.checked)}
                    className="mt-0.5 accent-[#146B47]"
                  />
                  <span>{t.safeContactText}</span>
                </label>
                <button
                  type="submit"
                  disabled={savingPrivate}
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {savingPrivate ? 'Saving...' : 'Save Private Contact Details'}
                </button>
              </form>
            </div>

            <div className="pt-6 border-t border-[#DFD8BA] dark:border-[#224A38] space-y-2.5">
              <button
                type="button"
                onClick={handleOpenDashboard}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg cursor-pointer"
              >
                <LayoutDashboard className="w-4 h-4 text-[#F4C44E]" />
                <span>{lang === 'bn' ? 'আমার ড্যাশবোর্ডে যান' : 'Go to My Dashboard'}</span>
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs font-semibold text-[#B91C1C] dark:text-rose-300 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 rounded-lg cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{t.signOut}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Institutional Support Network Carousel Immediately Above Footer */}
      {activeTab === 'overview' && <InstitutionalSupportSection lang={lang} />}

      {/* Botanical Forest & Burnished Gold Multi-Column Footer */}
      <footer className="bg-[#0A2218] text-[#EAECE2] border-t border-[#224A38] mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-[#F4C44E]/18">
            <div className="md:col-span-5 space-y-4">
              <div className="flex items-center gap-3">
                <JurisConnectLogo className="w-9 h-9" />
                <div>
                  <span className="text-lg font-bold text-white block font-sans">{t.brand}</span>
                  <span className="text-xs text-[#F4C44E]">{t.brandSub}</span>
                </div>
              </div>
              <p className="text-xs text-[#D5E2D4]/85 leading-relaxed max-w-md">
                {lang === 'bn'
                  ? 'বাংলাদেশের নাগরিকদের জন্য এআই-সহায়তা ও মানব-তত্ত্বাবধানে পরিচালিত সমন্বিত ডিজিটাল আইনি সহায়তা প্ল্যাটফর্ম। চূড়ান্ত আইনি সিদ্ধান্ত সর্বদা অনুমোদিত জেলা লিগাল এইড কর্মকর্তার মাধ্যমে গৃহীত হয়।'
                  : 'AI-powered legal aid intelligence & unified case management platform for Bangladesh. AI assists intake and document intelligence; authorized District Legal Aid Officers retain all final legal decisions.'}
              </p>
              <div className="flex items-center gap-3 pt-1">
                <BangladeshCivicSeal className="w-8 h-8" />
                <NlasoInstitutionalSeal className="w-8 h-8" />
              </div>
            </div>

            <div className="md:col-span-3 space-y-3">
              <p className="text-xs font-bold text-[#F4C44E] uppercase tracking-wider">Workspaces</p>
              <ul className="space-y-2 text-xs text-[#D5E2D4]/85">
                <li>
                  <button type="button" onClick={() => setActiveTab('overview')} className="hover:text-[#F4C44E] cursor-pointer">
                    {t.navOverview}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleProtectedTab('citizen')} className="hover:text-[#F4C44E] cursor-pointer">
                    {t.navCitizen}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleProtectedTab('dlao')} className="hover:text-[#F4C44E] cursor-pointer">
                    {t.navDlao}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleProtectedTab('mediation')} className="hover:text-[#F4C44E] cursor-pointer">
                    {t.navMediation}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => handleProtectedTab('ai')} className="hover:text-[#F4C44E] cursor-pointer">
                    {t.navAi}
                  </button>
                </li>
              </ul>
            </div>

            <div className="md:col-span-4 space-y-3">
              <p className="text-xs font-bold text-[#F4C44E] uppercase tracking-wider">
                Access Channels &amp; Oversight
              </p>
              <div className="space-y-2 text-xs text-[#D5E2D4]/85 font-mono">
                <p>National Legal Aid Helpline: 16699 (24/7 Toll-Free)</p>
                <p>Offline Feature Phone USSD: *16699#</p>
                <p>District Coverage: 64 DLAO Offices · 4,500+ UDCs</p>
              </div>
              <p className="text-[11px] text-[#D5E2D4]/70 pt-2">
                Grounded in the Legal Aid Services Act 2000 &amp; Family Courts Act 2023. Fictional demonstration cases are clearly labeled.
              </p>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#D5E2D4]/75">
            <span>© 2026 JurisConnect · Digital Legal Aid Platform for Bangladesh</span>
            <span>One Citizen · One Unified Case ID · Human-Supervised AI</span>
          </div>
        </div>
      </footer>

      {/* Sign In & Role-Based Registration Modal */}
      <AuthModal
        open={authModalOpen}
        lang={lang}
        onClose={() => {
          setAuthModalOpen(false);
          updatePendingTab(null);
        }}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <JurisConnectApp />
    </ErrorBoundary>
  );
}
