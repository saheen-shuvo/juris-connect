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
  const [aiImgFailed, setAiImgFailed] = useState(false);
  const [citizenImgFailed, setCitizenImgFailed] = useState(false);
  const [mediationImgFailed, setMediationImgFailed] = useState(false);
  const [supervisoryImgFailed, setSupervisoryImgFailed] = useState(false);
  const [helplineModalSignal, setHelplineModalSignal] = useState(0);

  return (
    <div className="space-y-14 pb-14">
      {/* Full-Screen Hero Banner */}
      <section className="relative w-screen left-1/2 -translate-x-1/2 -mt-6 min-h-[calc(100svh-4rem)] flex items-center overflow-hidden bg-neutral-950">
        {!heroImgFailed ? (
          <img
            src="/assets/aistudio/image_5c1ff3af.png"
            alt="Supreme Court of Bangladesh — National Legal Aid & Civic Justice"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#061A12] via-[#0E3323] to-[#146B47]" />
        )}

        {/* Light Neutral Scrim for Text Legibility Without Green Wash */}
        <div className="absolute inset-0 bg-gradient-to-r from-black/68 via-black/32 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/48 via-transparent to-transparent" />

        <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-24">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-3xl space-y-5 sm:space-y-6"
          >
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-medium text-[#F4C44E]">
              <span>{t.heroTagline}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#FDE68A]">16699 / *16699#</span>
            </div>

            <h1 className="text-[1.85rem] sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight text-white leading-[1.14] sm:leading-[1.12] text-balance font-sans">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-lg text-[#EAECE2]/92 leading-relaxed max-w-2xl">
              {t.heroDesc}
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-3.5 pt-2">
              <button
                type="button"
                onClick={() => (isAuthenticated ? onStartApplication() : onSignIn())}
                className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 sm:py-3.5 text-sm font-bold text-[#0E241A] bg-[#E5B022] hover:bg-[#D49E12] rounded-xl transition-colors cursor-pointer shadow-lg text-center"
              >
                <span>{isAuthenticated ? t.applyCta : t.signIn}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('ai')}
                className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 sm:py-3.5 text-sm font-semibold text-[#FAF8F0] bg-[#146B47]/55 hover:bg-[#146B47]/80 border border-[#F4C44E]/40 backdrop-blur-xs rounded-xl transition-colors cursor-pointer text-center"
              >
                <Sparkles className="w-4 h-4 text-[#F4C44E] shrink-0" />
                <span>
                  {lang === 'bn'
                    ? 'বাংলা এআই, OCR ও লিগাল RAG'
                    : 'Bangla AI, OCR & Legal RAG'}
                </span>
              </button>
            </div>

            {/* Bottom Hero Metrics Strip */}
            <div className="pt-6 sm:pt-8 mt-6 sm:mt-8 border-t border-[#F4C44E]/25 grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6">
              <div>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white">16699</p>
                <p className="text-xs text-[#E4E7DA]/80 mt-0.5">{t.helplineLabel}</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#F4C44E]">*16699#</p>
                <p className="text-xs text-[#E4E7DA]/80 mt-0.5">{t.ussdLabel}</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-white">4,500+</p>
                <p className="text-xs text-[#E4E7DA]/80 mt-0.5">{t.udcLabel}</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#FDE68A]">64</p>
                <p className="text-xs text-[#E4E7DA]/80 mt-0.5">{t.dlaoLabel}</p>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Official Institutional & Statutory Framework Alignment Strip */}
      <section className="bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl p-6 sm:p-8 shadow-xs">
        <p className="text-xs font-medium text-[#9A6704] dark:text-[#F4C44E] mb-5">
          {lang === 'bn'
            ? 'বাংলাদেশ জাতীয় আইনগত সহায়তা কাঠামোর সাথে সমন্বিত'
            : 'Aligned with Bangladesh National Legal Aid Institutional Ecosystem'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="flex items-center gap-3.5">
            <BangladeshCivicSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                Legal Aid Act 2000
              </p>
              <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/75">
                People&apos;s Republic Statutory Framework
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <NlasoInstitutionalSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                NLASO &amp; 64 DLAOs
              </p>
              <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/75">
                District Legal Aid Office Network
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <BarCouncilSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                Panel Advocates
              </p>
              <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/75">
                Bar Council Verified Representation
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3.5">
            <UdcDigitalSeal className="w-11 h-11 shrink-0" />
            <div>
              <p className="text-sm font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                Union Digital Centres
              </p>
              <p className="text-xs text-[#3C5242] dark:text-[#D5E2D4]/75">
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
        <div className="lg:col-span-7 bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl overflow-hidden flex flex-col shadow-xs">
          <div className="h-64 sm:h-72 overflow-hidden bg-[#F2EFE2] dark:bg-[#153326]">
            {!udcImgFailed ? (
              <img
                src="/src/assets/images/channel_udc_kiosk_1795179096808.jpg"
                alt="Union Digital Centre officer assisting citizen with legal aid tablet application"
                referrerPolicy="no-referrer"
                onError={() => setUdcImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#3C5242]">
                <Building2 className="w-10 h-10" />
              </div>
            )}
          </div>
          <div className="p-5 sm:p-8 flex-1 flex flex-col justify-between space-y-4">
            <div>
              <p className="text-xs text-[#9A6704] dark:text-[#F4C44E] font-semibold mb-1">
                01. Assisted Intake · Union Digital Centres &amp; Helpline 16699
              </p>
              <h3 className="text-lg sm:text-xl font-bold text-[#11291D] dark:text-[#F7F4E8] mb-2 font-sans">
                {lang === 'bn'
                  ? 'ইউনিয়ন ডিজিটাল সেন্টার ও টোল-ফ্রি ১৬৬৯৯ সহায়তা'
                  : 'Assisted Rural Filing with One Unified Case ID'}
              </h3>
              <p className="text-sm text-[#3C5242] dark:text-[#D5E2D4]/85 leading-relaxed">
                Citizens can apply directly online in natural Bangla, visit any Union Digital Centre kiosk, or call toll-free 16699. Every intake creates a verifiable, auditable Unified Case ID tracked through mediation or court hearings.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={() => onStartApplication({ channel: 'UDC-Kiosk' })}
                className="px-4 py-2.5 sm:py-2 text-xs font-semibold text-white bg-[#146B47] hover:bg-[#0F5338] rounded-lg transition-colors cursor-pointer text-center"
              >
                File via UDC Kiosk Flow
              </button>
              <button
                type="button"
                onClick={() => setHelplineModalSignal((n) => n + 1)}
                className="px-4 py-2.5 sm:py-2 text-xs font-semibold text-[#11291D] dark:text-[#F4C44E] bg-[#FEF7DE] dark:bg-[#153326] border border-[#E7CF86] dark:border-[#2D5D46] hover:bg-[#F7E8B6] dark:hover:bg-[#1D4231] rounded-lg transition-colors cursor-pointer text-center"
              >
                {lang === 'bn' ? '১৬৬৯৯ হেল্পলাইন সিমুলেটর চালু করুন' : 'Log Helpline 16699 Intake'}
              </button>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs">
          <div className="h-48 sm:h-52 overflow-hidden bg-[#F2EFE2] dark:bg-[#153326]">
            {!aiImgFailed ? (
              <img
                src="/src/assets/images/ai_legal_intelligence_desk_1797399438315.jpg"
                alt="Legal aid researcher reviewing statutory documents and bilingual case records"
                referrerPolicy="no-referrer"
                onError={() => setAiImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[#146B47]">
                <BookOpenCheck className="w-10 h-10" />
              </div>
            )}
          </div>

          <div className="p-5 sm:p-8 flex-1 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E]">
                02. Human-Supervised AI Intelligence
              </p>
              <h3 className="text-lg sm:text-xl font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                Evidence-Backed Legal Intelligence, Not Just a Chatbot
              </h3>
              <p className="text-sm text-[#3C5242] dark:text-[#D5E2D4]/85 leading-relaxed">
                Every AI finding preserves the citizen&apos;s original Bangla narrative, traces facts to uploaded PDF/image pages, grounds answers in verified Bangladesh statutes, and keeps final decisions with authorized DLAO officers.
              </p>
            </div>

            <div className="space-y-3 border-t border-[#DFD8BA] dark:border-[#224A38] pt-5">
              <button
                type="button"
                onClick={() => onNavigateTab('ai')}
                className="w-full flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F0] dark:bg-[#153326] hover:border-[#C58B12] border border-[#DFD8BA] dark:border-[#2D5D46] text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileScan className="w-4 h-4 text-[#146B47] dark:text-[#F4C44E] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                      AI Document Intelligence (OCR)
                    </p>
                    <p className="text-[11px] text-[#3C5242] dark:text-[#D5E2D4]/75">
                      Upload PDF, JPG, PNG for evidence extraction
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#9A6704] dark:text-[#F4C44E] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('ai')}
                className="w-full flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F0] dark:bg-[#153326] hover:border-[#C58B12] border border-[#DFD8BA] dark:border-[#2D5D46] text-left cursor-pointer transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <BookOpenCheck className="w-4 h-4 text-[#146B47] dark:text-[#F4C44E] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#11291D] dark:text-[#F7F4E8] font-sans">
                      Bangladesh Legal RAG System
                    </p>
                    <p className="text-[11px] text-[#3C5242] dark:text-[#D5E2D4]/75">
                      Grounded in Legal Aid Act 2000 &amp; Family Courts Act
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#9A6704] dark:text-[#F4C44E] shrink-0" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Core Platform Workspaces */}
      <section className="space-y-6">
        <div className="max-w-2xl">
          <h2 className="text-2xl sm:text-3xl font-bold text-[#11291D] dark:text-[#F7F4E8] tracking-tight font-sans">
            03. Role-Based Legal Aid Workspaces
          </h2>
          <p className="text-sm sm:text-base text-[#3C5242] dark:text-[#D5E2D4]/85 mt-2">
            Dedicated real-time workflows for citizens, DLAO officers, panel advocates, ADR mediators, and NLASO supervisors.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <button
            type="button"
            onClick={() => onNavigateTab('citizen')}
            className="group text-left bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] hover:border-[#C58B12] rounded-2xl overflow-hidden flex flex-col transition-colors cursor-pointer shadow-xs"
          >
            <div className="h-44 w-full overflow-hidden bg-[#F2EFE2] dark:bg-[#153326]">
              {!citizenImgFailed ? (
                <img
                  src="/src/assets/images/citizen_aid_consultation_1797399440729.jpg"
                  alt="Bangladeshi citizen family consulting with a legal aid advocate"
                  referrerPolicy="no-referrer"
                  onError={() => setCitizenImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[#146B47]">
                  <FileCheck2 className="w-9 h-9" />
                </div>
              )}
            </div>
            <div className="p-6 flex-1">
              <div className="flex items-center gap-2 mb-2">
                <FileCheck2 className="w-4 h-4 text-[#9A6704] dark:text-[#F4C44E]" />
                <span className="text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E]">
                  Citizen Intake
                </span>
              </div>
              <h3 className="text-base font-bold text-[#11291D] dark:text-[#F7F4E8] mb-1.5 font-sans">
                Citizen Portal &amp; Unified Case ID
              </h3>
              <p className="text-sm text-[#3C5242] dark:text-[#D5E2D4]/85 leading-relaxed">
                Submit complaints in natural Bangla, upload evidence, track hearings, and manage safe-contact consent.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('mediation')}
            className="group text-left bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] hover:border-[#C58B12] rounded-2xl overflow-hidden flex flex-col transition-colors cursor-pointer shadow-xs"
          >
            <div className="h-44 w-full overflow-hidden bg-[#F2EFE2] dark:bg-[#153326]">
              {!mediationImgFailed ? (
                <img
                  src="/src/assets/images/mediation_resolution_room_1795179097684.jpg"
                  alt="Alternative dispute resolution and legal mediation chamber"
                  referrerPolicy="no-referrer"
                  onError={() => setMediationImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[#146B47]">
                  <GitBranch className="w-9 h-9" />
                </div>
              )}
            </div>
            <div className="p-6 flex-1">
              <div className="flex items-center gap-2 mb-2">
                <GitBranch className="w-4 h-4 text-[#9A6704] dark:text-[#F4C44E]" />
                <span className="text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E]">
                  ADR &amp; Transfers
                </span>
              </div>
              <h3 className="text-base font-bold text-[#11291D] dark:text-[#F7F4E8] mb-1.5 font-sans">
                Digital Mediation &amp; Inter-District Transfer
              </h3>
              <p className="text-sm text-[#3C5242] dark:text-[#D5E2D4]/85 leading-relaxed">
                Schedule ADR sessions, record signed settlements, and transfer files cleanly across district offices.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('supervisory')}
            className="group text-left bg-white dark:bg-[#0E241A] border border-[#DFD8BA] dark:border-[#224A38] hover:border-[#C58B12] rounded-2xl overflow-hidden flex flex-col transition-colors cursor-pointer shadow-xs"
          >
            <div className="h-44 w-full overflow-hidden bg-[#F2EFE2] dark:bg-[#153326]">
              {!supervisoryImgFailed ? (
                <img
                  src="/src/assets/images/supervisory_committee_hall_1797399441788.jpg"
                  alt="District Legal Aid Committee supervisory meeting chamber"
                  referrerPolicy="no-referrer"
                  onError={() => setSupervisoryImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[#146B47]">
                  <ShieldCheck className="w-9 h-9" />
                </div>
              )}
            </div>
            <div className="p-6 flex-1">
              <div className="flex items-center gap-2 mb-2">
                <ShieldCheck className="w-4 h-4 text-[#9A6704] dark:text-[#F4C44E]" />
                <span className="text-xs font-semibold text-[#9A6704] dark:text-[#F4C44E]">
                  District Governance
                </span>
              </div>
              <h3 className="text-base font-bold text-[#11291D] dark:text-[#F7F4E8] mb-1.5 font-sans">
                Supervisory Oversight &amp; Audit Trail
              </h3>
              <p className="text-sm text-[#3C5242] dark:text-[#D5E2D4]/85 leading-relaxed">
                District monitoring, committee resolutions, staff RBAC role assignment, and immutable audit logging.
              </p>
            </div>
          </button>
        </div>
      </section>
    </div>
  );
};
