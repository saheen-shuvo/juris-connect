import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Building2,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  GitBranch,
  FileCheck2,
  BookOpenCheck,
  FileScan,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { COPY, type Lang } from '../lib/i18n';
import type { ApplicationDraft, LegalCase, UserProfile, UserRole } from '../types/legalbd';
import { FeaturePhoneShowcase } from './FeaturePhoneShowcase';
import {
  BangladeshCivicSeal,
  BarCouncilSeal,
  NlasoInstitutionalSeal,
  UdcDigitalSeal,
} from './OfficialEmblems';

interface OverviewLandingProps {
  lang: Lang;
  cases: LegalCase[];
  isAuthenticated: boolean;
  user?: User | null;
  profile?: UserProfile | null;
  userRole?: UserRole;
  hasDistrictAccess?: boolean;
  isAdminUser?: boolean;
  initialDraft?: ApplicationDraft | null;
  onSignIn: () => void;
  onStartApplication: (prefill?: ApplicationDraft) => void;
  onPreserveDraft?: (draft: ApplicationDraft | null) => void;
  onApplicationSubmitted?: () => void;
  onNavigateTab: (tab: 'citizen' | 'dlao' | 'mediation' | 'supervisory' | 'ai') => void;
}

export const OverviewLanding: React.FC<OverviewLandingProps> = ({
  lang,
  cases,
  isAuthenticated,
  user = null,
  profile = null,
  userRole,
  hasDistrictAccess = false,
  isAdminUser = false,
  initialDraft = null,
  onSignIn,
  onStartApplication,
  onPreserveDraft,
  onApplicationSubmitted,
  onNavigateTab,
}) => {
  const t = COPY[lang];
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [udcImgFailed, setUdcImgFailed] = useState(false);
  const [helplineModalSignal, setHelplineModalSignal] = useState(0);

  return (
    <div className="space-y-14 pb-14">
      {/* Full-Screen Mint-Forest Aesthetic Hero Banner with Text Overlay */}
      <section className="relative w-screen left-1/2 -translate-x-1/2 -mt-6 min-h-[calc(100svh-4rem)] flex items-center overflow-hidden bg-[#05231B]">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/hero_justice_bangladesh_1795179833104.jpg"
            alt="Bangladesh Civic Justice Hall and Legal Aid Centre"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#041F17] via-[#063327] to-[#059669]" />
        )}

        {/* Mint-Forest Contrast Scrim for Crisp Text Overlays */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#041F17]/95 via-[#073226]/82 to-[#0A3E2F]/40" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#041F17]/90 via-transparent to-[#041F17]/40" />

        <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-16 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl space-y-6"
          >
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#6EE7B7]">
              <span>{t.heroTagline}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#A7F3D0]">16699 / *16699#</span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight text-white leading-[1.12] text-balance font-sans">
              {t.heroTitle}
            </h1>

            <p className="text-base sm:text-lg text-emerald-50/90 leading-relaxed max-w-2xl">
              {t.heroDesc}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={() => (isAuthenticated ? onStartApplication() : onSignIn())}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded-xl transition-colors whitespace-nowrap cursor-pointer shadow-lg"
              >
                <span>{isAuthenticated ? t.applyCta : t.signIn}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('ai')}
                className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-emerald-50 bg-white/10 hover:bg-white/20 border border-[#6EE7B7]/35 backdrop-blur-xs rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#6EE7B7]" />
                <span>
                  {lang === 'bn'
                    ? 'বাংলা এআই, OCR ও লিগাল RAG'
                    : 'Bangla AI, OCR & Legal RAG'}
                </span>
              </button>
            </div>

            {/* Bottom Hero Metrics Strip */}
            <div className="pt-8 mt-8 border-t border-[#6EE7B7]/20 grid grid-cols-2 sm:grid-cols-4 gap-6">
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-white">16699</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">{t.helplineLabel}</p>
              </div>
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#6EE7B7]">*16699#</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">{t.ussdLabel}</p>
              </div>
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-white">4,500+</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">{t.udcLabel}</p>
              </div>
              <div>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#A7F3D0]">64</p>
                <p className="text-xs text-emerald-100/80 mt-0.5">{t.dlaoLabel}</p>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Official Institutional & Statutory Framework Alignment Strip */}
      <section className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 sm:p-8 shadow-xs">
        <p className="text-xs font-medium text-[#426357] dark:text-emerald-200/75 mb-5">
          {lang === 'bn'
            ? 'বাংলাদেশ জাতীয় আইনগত সহায়তা কাঠামোর সাথে সমন্বিত'
            : 'Aligned with Bangladesh National Legal Aid Institutional Ecosystem'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="flex items-center gap-3.5">
            <BangladeshCivicSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#0A2E23] dark:text-white font-sans">
                Legal Aid Act 2000
              </p>
              <p className="text-xs text-[#426357] dark:text-emerald-100/70">
                People&apos;s Republic Statutory Framework
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <NlasoInstitutionalSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#0A2E23] dark:text-white font-sans">
                NLASO &amp; 64 DLAOs
              </p>
              <p className="text-xs text-[#426357] dark:text-emerald-100/70">
                District Legal Aid Office Network
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <BarCouncilSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#0A2E23] dark:text-white font-sans">
                Panel Advocates
              </p>
              <p className="text-xs text-[#426357] dark:text-emerald-100/70">
                Bar Council Verified Representation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <UdcDigitalSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#0A2E23] dark:text-white font-sans">
                Union Digital Centres
              </p>
              <p className="text-xs text-[#426357] dark:text-emerald-100/70">
                Assisted Rural &amp; USSD Intake
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 9:16 Interactive Mobile Portal Mini-App & Storyboard Preview */}
      <FeaturePhoneShowcase
        lang={lang}
        cases={cases}
        isAuthenticated={isAuthenticated}
        user={user}
        profile={profile}
        userRole={userRole}
        hasDistrictAccess={hasDistrictAccess}
        isAdminUser={isAdminUser}
        initialDraft={initialDraft}
        openHelplineModalSignal={helplineModalSignal}
        onSignIn={onSignIn}
        onLaunchApplication={(prefill) => onStartApplication(prefill)}
        onPreserveDraft={onPreserveDraft}
        onApplicationSubmitted={onApplicationSubmitted}
      />

      {/* Multi-Channel UDC & Assisted Filing Bento */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl overflow-hidden flex flex-col shadow-xs">
          <div className="h-64 sm:h-72 overflow-hidden bg-[#E7F8F1] dark:bg-[#103228]">
            {!udcImgFailed ? (
              <img
                src="/src/assets/images/channel_udc_kiosk_1795179096808.jpg"
                alt="Union Digital Centre officer assisting citizen with legal aid tablet application"
                referrerPolicy="no-referrer"
                onError={() => setUdcImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#426357]">
                <Building2 className="w-10 h-10" />
              </div>
            )}
          </div>
          <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between space-y-4">
            <div>
              <p className="text-xs text-[#059669] dark:text-[#6EE7B7] font-semibold mb-1">
                01. Assisted Intake · Union Digital Centres &amp; Helpline 16699
              </p>
              <h3 className="text-xl font-bold text-[#0A2E23] dark:text-white mb-2 font-sans">
                {lang === 'bn'
                  ? 'ইউনিয়ন ডিজিটাল সেন্টার ও টোল-ফ্রি ১৬৬৯৯ সহায়তা'
                  : 'Assisted Rural Filing with One Unified Case ID'}
              </h3>
              <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
                Citizens can apply directly online in natural Bangla, visit any Union Digital Centre kiosk, or call toll-free 16699. Every intake creates a verifiable, auditable Unified Case ID tracked through mediation or court hearings.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => onStartApplication({ channel: 'UDC-Kiosk' })}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                File via UDC Kiosk Flow
              </button>
              <button
                type="button"
                onClick={() => setHelplineModalSignal((n) => n + 1)}
                className="px-4 py-2 text-xs font-semibold text-[#0A2E23] dark:text-emerald-100 bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] dark:hover:bg-[#164638] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {lang === 'bn' ? '১৬৬৯৯ হেল্পলাইন সিমুলেটর চালু করুন' : 'Log Helpline 16699 Intake'}
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6 shadow-xs">
          <div className="space-y-4">
            <p className="text-xs font-semibold text-[#059669] dark:text-[#6EE7B7]">
              02. Human-Supervised AI Intelligence
            </p>
            <h3 className="text-xl font-bold text-[#0A2E23] dark:text-white font-sans">
              Evidence-Backed Legal Intelligence, Not Just a Chatbot
            </h3>
            <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
              Every AI finding preserves the citizen&apos;s original Bangla narrative, traces facts to uploaded PDF/image pages, grounds answers in verified Bangladesh statutes, and keeps final decisions with authorized DLAO officers.
            </p>
          </div>

          <div className="space-y-3 border-t border-[#CBECE0] dark:border-[#164638] pt-5">
            <button
              type="button"
              onClick={() => onNavigateTab('ai')}
              className="w-full flex items-center justify-between p-3.5 rounded-xl bg-[#F3FBF7] dark:bg-[#103228] hover:border-[#10B981] border border-[#CBECE0] dark:border-[#1D5242] text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <FileScan className="w-4 h-4 text-[#059669] dark:text-[#6EE7B7]" />
                <div>
                  <p className="text-xs font-bold text-[#0A2E23] dark:text-white font-sans">
                    AI Document Intelligence (OCR)
                  </p>
                  <p className="text-[11px] text-[#426357] dark:text-emerald-200/70">
                    Upload PDF, JPG, PNG for evidence extraction
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#6B8E80]" />
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('ai')}
              className="w-full flex items-center justify-between p-3.5 rounded-xl bg-[#F3FBF7] dark:bg-[#103228] hover:border-[#10B981] border border-[#CBECE0] dark:border-[#1D5242] text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3">
                <BookOpenCheck className="w-4 h-4 text-[#059669] dark:text-[#6EE7B7]" />
                <div>
                  <p className="text-xs font-bold text-[#0A2E23] dark:text-white font-sans">
                    Bangladesh Legal RAG System
                  </p>
                  <p className="text-[11px] text-[#426357] dark:text-emerald-200/70">
                    Grounded in Legal Aid Act 2000 &amp; Family Courts Act
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#6B8E80]" />
            </button>
          </div>
        </div>
      </section>

      {/* Core Platform Workspaces */}
      <section className="space-y-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#0A2E23] dark:text-white tracking-tight font-sans">
            03. Role-Based Legal Aid Workspaces
          </h2>
          <p className="text-sm sm:text-base text-[#426357] dark:text-emerald-100/80 mt-2">
            Dedicated real-time workflows for citizens, DLAO officers, panel advocates, ADR mediators, and NLASO supervisors.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => onNavigateTab('citizen')}
            className="text-left bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] hover:border-[#10B981] rounded-xl p-6 transition-colors cursor-pointer shadow-xs"
          >
            <FileCheck2 className="w-5 h-5 text-[#059669] dark:text-[#6EE7B7] mb-4" />
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white mb-1.5 font-sans">
              Citizen Portal &amp; Unified Case ID
            </h3>
            <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
              Submit complaints in natural Bangla, upload evidence, track hearings, and manage safe-contact consent.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('mediation')}
            className="text-left bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] hover:border-[#10B981] rounded-xl p-6 transition-colors cursor-pointer shadow-xs"
          >
            <GitBranch className="w-5 h-5 text-[#059669] dark:text-[#6EE7B7] mb-4" />
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white mb-1.5 font-sans">
              Digital Mediation &amp; Inter-District Transfer
            </h3>
            <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
              Schedule ADR sessions, record signed settlements, and transfer files cleanly across district offices.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('supervisory')}
            className="text-left bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] hover:border-[#10B981] rounded-xl p-6 transition-colors cursor-pointer shadow-xs"
          >
            <ShieldCheck className="w-5 h-5 text-[#059669] dark:text-[#6EE7B7] mb-4" />
            <h3 className="text-base font-bold text-[#0A2E23] dark:text-white mb-1.5 font-sans">
              Supervisory Oversight &amp; Audit Trail
            </h3>
            <p className="text-sm text-[#426357] dark:text-emerald-100/80 leading-relaxed">
              District monitoring, committee resolutions, staff RBAC role assignment, and immutable audit logging.
            </p>
          </button>
        </div>
      </section>
    </div>
  );
};
