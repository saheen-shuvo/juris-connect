import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { User } from 'firebase/auth';
import {
  Phone,
  PhoneOff,
  Play,
  Pause,
  X,
  Volume2,
  Signal,
  BatteryCharging,
  ArrowRight,
  CheckCircle2,
  Maximize2,
  Smartphone,
  Film,
  Headphones,
} from 'lucide-react';
import type { Lang } from '../lib/i18n';
import {
  BD_DISTRICTS,
  CASE_CATEGORIES,
  type ApplicationDraft,
  type LegalCase,
  type UserProfile,
  type UserRole,
} from '../types/legalbd';
import { lookupCaseByCode } from '../lib/caseService';
import { MOBILE_MINI_APP_MENU } from '../lib/draftContinuity';
import { stopIvrSpeechSafely } from '../lib/helplineIvr';
import {
  Helpline16699Simulator,
  useHelplineSimulatorState,
} from './Helpline16699Simulator';
import {
  MobilePortalMiniApp,
  useMobilePortalMiniAppState,
} from './MobilePortalMiniApp';

interface FeaturePhoneShowcaseProps {
  lang: Lang;
  cases: LegalCase[];
  isAuthenticated: boolean;
  user?: User | null;
  profile?: UserProfile | null;
  userRole?: UserRole;
  hasDistrictAccess?: boolean;
  isAdminUser?: boolean;
  initialDraft?: ApplicationDraft | null;
  openHelplineModalSignal?: number;
  onSignIn: () => void;
  onLaunchApplication: (prefill: ApplicationDraft) => void;
  onPreserveDraft?: (draft: ApplicationDraft | null) => void;
  onApplicationSubmitted?: () => void;
}

const STORYBOARD_STEPS = [
  {
    id: 0,
    titleEn: 'Dial *16699# Offline',
    titleBn: 'অফলাইনে *১৬৬৯৯# ডায়াল',
    screenHeader: 'Grameen / Teletalk',
    lines: ['*16699#', 'Press Call to connect', 'No Internet Needed'],
    highlightKey: '*',
  },
  {
    id: 1,
    titleEn: 'Bangla USSD Menu',
    titleBn: 'বাংলা ইউএসএসডি মেনু',
    screenHeader: 'JurisConnect (*16699#)',
    lines: ['1. আইনি সহায়তা আবেদন', '2. মামলার অবস্থা জানুন', '3. ১৬৬৯৯ ভয়েস হেল্পলাইন'],
    highlightKey: '1',
  },
  {
    id: 2,
    titleEn: 'Select Category & District',
    titleBn: 'ধরন ও জেলা নির্বাচন',
    screenHeader: 'NLASO Intake',
    lines: ['ধরন: ১. ভরণপোষণ / পারিবারিক', 'জেলা: রাজশাহী ডিএলএও', 'AI Voice: শুনছে...'],
    highlightKey: 'OK',
  },
  {
    id: 3,
    titleEn: 'Instant Unified Case ID',
    titleBn: 'তাৎক্ষণিক কেস আইডি এসএমএস',
    screenHeader: 'SMS: JurisConnect 16699',
    lines: ['আবেদন গৃহীত হয়েছে!', 'Case ID: JC-2026-000001', 'DLAO কল: ৪৮ ঘণ্টার মধ্যে'],
    highlightKey: 'CALL',
  },
];

export const FeaturePhoneShowcase: React.FC<FeaturePhoneShowcaseProps> = ({
  lang,
  cases,
  isAuthenticated,
  user = null,
  profile = null,
  userRole,
  hasDistrictAccess = false,
  isAdminUser = false,
  initialDraft = null,
  openHelplineModalSignal = 0,
  onSignIn,
  onLaunchApplication,
  onPreserveDraft,
  onApplicationSubmitted,
}) => {
  const [displayMode, setDisplayMode] = useState<'miniapp' | 'storyboard'>('miniapp');
  const [expandedOpen, setExpandedOpen] = useState(false);
  const [helplineModalOpen, setHelplineModalOpen] = useState(false);

  // Storyboard Preview & Legacy USSD Keypad Modal state
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [ussdModalOpen, setUssdModalOpen] = useState(false);

  const [dialBuffer, setDialBuffer] = useState('*16699#');
  const [modalScreen, setModalScreen] = useState<
    'dialer' | 'mainMenu' | 'pickCategory' | 'pickDistrict' | 'caseLookup' | 'voice16699' | 'submitted'
  >('dialer');
  const [chosenCategory, setChosenCategory] = useState<string>(CASE_CATEGORIES[0]);
  const [chosenDistrict, setChosenDistrict] = useState<string>('Rajshahi');
  const [lookupInput, setLookupInput] = useState('');
  const [remoteLookupResult, setRemoteLookupResult] = useState<LegalCase | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupAttempted, setLookupAttempted] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lastKeyFlash, setLastKeyFlash] = useState<string | null>(null);

  const miniApp = useMobilePortalMiniAppState({
    lang,
    cases,
    isAuthenticated,
    user,
    profile,
    userRole,
    hasDistrictAccess,
    isAdminUser,
    initialDraft,
    onSignIn,
    onLaunchApplication,
    onPreserveDraft,
    onApplicationSubmitted,
  });

  const helplineSim = useHelplineSimulatorState({
    lang,
    cases,
    isAuthenticated,
    user,
    profile,
    userRole,
    hasDistrictAccess,
    isAdminUser,
    initialDraft,
    onSignIn,
    onLaunchApplication,
    onPreserveDraft,
    onApplicationSubmitted,
  });

  const flashTimerRef = useRef<number | null>(null);
  const wasHelplineUiActiveRef = useRef(false);

  useEffect(() => {
    if (openHelplineModalSignal > 0) {
      setHelplineModalOpen(true);
    }
  }, [openHelplineModalSignal]);

  useEffect(() => {
    const helplineUiActive =
      helplineModalOpen || (displayMode === 'miniapp' && miniApp.screen === 'helpline');
    if (wasHelplineUiActiveRef.current && !helplineUiActive) {
      stopIvrSpeechSafely();
    }
    wasHelplineUiActiveRef.current = helplineUiActive;
  }, [helplineModalOpen, displayMode, miniApp.screen]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!expandedOpen && !helplineModalOpen && !ussdModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (typeof document !== 'undefined' && document.querySelector('[data-auth-modal="true"]')) {
        return;
      }
      e.preventDefault();
      if (ussdModalOpen) {
        setUssdModalOpen(false);
      } else if (helplineModalOpen) {
        stopIvrSpeechSafely();
        setHelplineModalOpen(false);
      } else if (expandedOpen) {
        setExpandedOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expandedOpen, helplineModalOpen, ussdModalOpen]);

  useEffect(() => {
    if (displayMode !== 'storyboard' || !isPlaying || ussdModalOpen) return;
    const timer = setInterval(() => {
      setStepIdx((prev) => (prev + 1) % STORYBOARD_STEPS.length);
    }, 2800);
    return () => clearInterval(timer);
  }, [displayMode, isPlaying, ussdModalOpen]);

  const activeStep = STORYBOARD_STEPS[stepIdx];

  const triggerKeyFeedback = (keyLabel: string) => {
    setLastKeyFlash(keyLabel);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      flashTimerRef.current = null;
      setLastKeyFlash(null);
    }, 160);
  };

  const handleChassisKeyPress = (key: string) => {
    triggerKeyFeedback(key);
    if (displayMode === 'miniapp') {
      if (key === '*') {
        if (miniApp.screen === 'helpline') {
          setHelplineModalOpen(true);
        } else {
          setExpandedOpen(true);
        }
        return;
      }
      if (miniApp.screen === 'helpline') {
        if (key === 'BACK' && helplineSim.state === 'Idle') {
          miniApp.setScreen('home');
          return;
        }
        helplineSim.handleKeyInput(key);
        return;
      }
      miniApp.handleKeypadKey(key);
      return;
    }
    setModalScreen('dialer');
    setDialBuffer('*16699#');
    setUssdModalOpen(true);
  };

  const handlePhysicalKeyPress = (key: string) => {
    triggerKeyFeedback(key);

    if (modalScreen === 'dialer') {
      if (key === 'BACK') {
        setDialBuffer((prev) => prev.slice(0, -1));
      } else if (key === 'CALL' || key === 'OK') {
        if (dialBuffer === '*16699#' || dialBuffer.includes('16699')) {
          setModalScreen(dialBuffer === '16699' ? 'voice16699' : 'mainMenu');
        } else {
          setDialBuffer('*16699#');
          setModalScreen('mainMenu');
        }
      } else if (key === 'END') {
        setDialBuffer('');
      } else {
        setDialBuffer((prev) => (prev.length < 12 ? prev + key : prev));
      }
      return;
    }

    if (key === 'END') {
      setModalScreen('dialer');
      setDialBuffer('*16699#');
      return;
    }

    if (key === 'BACK') {
      if (modalScreen === 'pickCategory' || modalScreen === 'caseLookup' || modalScreen === 'voice16699') {
        setModalScreen('mainMenu');
      } else if (modalScreen === 'pickDistrict') {
        setModalScreen('pickCategory');
      } else {
        setModalScreen('dialer');
      }
      return;
    }

    if (modalScreen === 'mainMenu') {
      if (key === '1') setModalScreen('pickCategory');
      else if (key === '2') setModalScreen('caseLookup');
      else if (key === '3') setModalScreen('voice16699');
      return;
    }

    if (modalScreen === 'pickCategory') {
      const idx = Number(key) - 1;
      if (idx >= 0 && idx < 4) {
        setChosenCategory(CASE_CATEGORIES[idx]);
        setModalScreen('pickDistrict');
      }
      return;
    }

    if (modalScreen === 'pickDistrict') {
      const idx = Number(key) - 1;
      if (idx >= 0 && idx < 4) {
        setChosenDistrict(BD_DISTRICTS[idx]);
        setModalScreen('submitted');
      }
      return;
    }
  };

  const localMatchedCase = cases.find(
    (c) =>
      lookupInput.trim() &&
      c.caseCode.toLowerCase().includes(lookupInput.trim().toLowerCase())
  );
  const matchedCase = localMatchedCase || remoteLookupResult;

  const handleFirestoreLookup = async () => {
    const clean = lookupInput.trim().toUpperCase();
    if (!clean) return;
    setLookupAttempted(true);
    setLookupError('');
    setRemoteLookupResult(null);
    if (localMatchedCase) return;
    if (!isAuthenticated) {
      setLookupError('Sign in to query live Firestore records.');
      return;
    }
    setLookupLoading(true);
    try {
      const found = await lookupCaseByCode(clean, {
        hasDistrictAccess,
        isAdmin: isAdminUser,
        userDistrict: profile?.district || 'Dhaka',
      });
      setRemoteLookupResult(found);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to check Case ID.');
    } finally {
      setLookupLoading(false);
    }
  };

  return (
    <section className="py-6">
      <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-3xl p-4 sm:p-10 lg:p-12 shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Explanatory Content */}
          <div className="lg:col-span-7 space-y-5 sm:space-y-6 min-w-0">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#059669] dark:text-[#6EE7B7] tracking-wide">
                {lang === 'bn'
                  ? 'ইন্টারেক্টিভ মোবাইল পোর্টাল · ভয়েস হেল্পলাইন ১৬৬৯৯ · অফলাইন *১৬৬৯৯#'
                  : 'Interactive Mobile Portal · Voice Helpline 16699 · Offline Feature Phone (*16699#)'}
              </p>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-[#0A2E23] dark:text-white tracking-tight text-balance font-sans">
                {lang === 'bn'
                  ? 'সরাসরি ৯:১৬ মোবাইল স্ক্রিনেই জুরিসকানেক্ট ব্যবহার করুন'
                  : 'Try JurisConnect Live Inside the 9:16 Mobile Portal'}
              </h2>
            </div>

            <p className="text-sm sm:text-base text-[#426357] dark:text-emerald-100/80 leading-relaxed max-w-2xl">
              {lang === 'bn'
                ? 'ডানপাশের ৯:১৬ স্মার্টফোনে সরাসরি আইনি সহায়তার আবেদন, রিয়েল-টাইম কেস ট্র্যাকিং, এআই আইনি পরামর্শ, ভয়েসব্রিজ, নথি সংযুক্তি এবং ১৬৬৯৯ হেল্পলাইন পরীক্ষা করুন—অথবা প্রিভিউ মোডে *১৬৬৯৯# অফলাইন বাটন ফোন ওয়াকথ্রু দেখুন।'
                : 'Interact directly inside the 9:16 Mint-Forest phone screen to file a legal aid request, track a real Unified Case ID, request statute-grounded AI guidance, test VoiceBridge, or stage evidence—or switch to Storyboard Preview for the offline *16699# walkthrough.'}
            </p>

            {/* Mode Segmented Toggle */}
            <div className="flex flex-col sm:inline-flex sm:flex-row items-stretch sm:items-center gap-1 p-1 bg-[#E6F7F0] dark:bg-[#103228] border border-[#CBECE0] dark:border-[#1D5242] rounded-xl w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setDisplayMode('miniapp')}
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors text-center ${
                  displayMode === 'miniapp'
                    ? 'bg-[#059669] text-white shadow-xs'
                    : 'text-[#0A2E23] dark:text-emerald-100 hover:bg-white/60 dark:hover:bg-[#0B261E]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'bn' ? 'ইন্টারেক্টিভ মোবাইল পোর্টাল' : 'Interactive Mobile Portal'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('storyboard')}
                className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors text-center ${
                  displayMode === 'storyboard'
                    ? 'bg-[#059669] text-white shadow-xs'
                    : 'text-[#0A2E23] dark:text-emerald-100 hover:bg-white/60 dark:hover:bg-[#0B261E]'
                }`}
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'bn' ? '*১৬৬৯৯# স্টোরিবোর্ড প্রিভিউ' : 'Storyboard Preview (*16699#)'}
                </span>
              </button>
            </div>

            {displayMode === 'miniapp' ? (
              <>
                {/* 6 Interactive Quick-Jump Menu Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {MOBILE_MINI_APP_MENU.map((item) => {
                    const isActive = miniApp.screen === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => miniApp.setScreen(item.id)}
                        className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#059669] text-white border-[#059669] dark:bg-[#10B981] dark:text-[#042319] dark:border-[#34D399]'
                            : 'bg-[#F3FBF7] dark:bg-[#103228] text-[#0A2E23] dark:text-emerald-50 border-[#CBECE0] dark:border-[#1D5242] hover:border-[#10B981]'
                        }`}
                      >
                        <p className="text-[11px] font-mono opacity-80">
                          Key {item.keyNumber} · {isActive ? 'Open on Screen' : 'Tap to Launch'}
                        </p>
                        <p className="text-xs font-semibold mt-0.5">
                          {lang === 'bn' ? item.labelBn : item.labelEn}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setExpandedOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors cursor-pointer text-center"
                  >
                    <Maximize2 className="w-4 h-4 shrink-0" />
                    <span>
                      {lang === 'bn'
                        ? 'বড় স্ক্রিনে মোবাইল পোর্টাল খুলুন'
                        : 'Open Expanded Portal View'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setHelplineModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#047857] dark:text-[#6EE7B7] bg-[#D1FAE5] dark:bg-[#123D30] hover:bg-[#A7F3D0] dark:hover:bg-[#194E3E] rounded-lg transition-colors cursor-pointer text-center"
                  >
                    <Headphones className="w-4 h-4 shrink-0" />
                    <span>
                      {lang === 'bn'
                        ? '১৬৬৯৯ হেল্পলাইন সিমুলেটর'
                        : '16699 Helpline Simulator'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalScreen('dialer');
                      setDialBuffer('*16699#');
                      setUssdModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-medium text-[#0A2E23] dark:text-emerald-100 bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] dark:hover:bg-[#164638] rounded-lg transition-colors cursor-pointer text-center"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'bn' ? '*১৬৬৯৯# কীপ্যাড টেস্ট' : 'Classic *16699# Keypad'}
                    </span>
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* 4 Step Storyboard Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {STORYBOARD_STEPS.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setStepIdx(idx);
                        setIsPlaying(false);
                      }}
                      className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                        stepIdx === idx
                          ? 'bg-[#059669] text-white border-[#059669] dark:bg-[#10B981] dark:text-[#042319] dark:border-[#34D399]'
                          : 'bg-[#F3FBF7] dark:bg-[#103228] text-[#0A2E23] dark:text-emerald-50 border-[#CBECE0] dark:border-[#1D5242] hover:border-[#10B981]'
                      }`}
                    >
                      <p className="text-[11px] font-mono opacity-80">Step 0{idx + 1}</p>
                      <p className="text-xs font-semibold mt-0.5">
                        {lang === 'bn' ? s.titleBn : s.titleEn}
                      </p>
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setModalScreen('dialer');
                      setDialBuffer('*16699#');
                      setUssdModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                    <span>
                      {lang === 'bn'
                        ? 'ইন্টারেক্টিভ বাটন ফোন চালু করুন'
                        : 'Launch Interactive Keypad Simulator'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-[#0A2E23] dark:text-emerald-100 bg-[#E6F7F0] dark:bg-[#103228] hover:bg-[#D1FAE5] dark:hover:bg-[#164638] rounded-lg transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Pause Preview' : 'Play Preview'}</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Right: 9:16 Mint-Forest Smartphone Chassis */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-[305px] aspect-[9/16] bg-gradient-to-b from-[#0C3629] via-[#07241B] to-[#041711] rounded-[2.2rem] p-3.5 border-2 border-[#1D5B48] shadow-xl flex flex-col justify-between select-none">
              {/* Earpiece & Brand */}
              <div className="flex flex-col items-center pt-0.5 pb-1.5 shrink-0">
                <div className="w-12 h-1.5 rounded-full bg-[#194B3B] mb-1" />
                <div className="w-full flex items-center justify-between px-1 text-[9px] font-mono tracking-wider text-emerald-300/85">
                  <span className="flex items-center gap-1">
                    <Signal className="w-2.5 h-2.5 text-[#34D399]" />
                    BD-GSM
                  </span>
                  <span>JURISCONNECT · 16699</span>
                  <BatteryCharging className="w-3 h-3 text-[#34D399]" />
                </div>
              </div>

              {/* Screen Area: Interactive Mini-App OR Storyboard Preview */}
              {displayMode === 'miniapp' ? (
                <MobilePortalMiniApp
                  variant="compact"
                  controller={miniApp}
                  helplineController={helplineSim}
                  onRequestExpand={() => setExpandedOpen(true)}
                  onOpenHelplineSimulator={() => setHelplineModalOpen(true)}
                />
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setModalScreen('dialer');
                    setDialBuffer('*16699#');
                    setUssdModalOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setModalScreen('dialer');
                      setDialBuffer('*16699#');
                      setUssdModalOpen(true);
                    }
                  }}
                  aria-label="Open interactive feature phone simulator"
                  className="group flex-1 bg-[#D8F3E5] text-[#0A2E23] rounded-xl border-2 border-[#154435] p-3 flex flex-col justify-between overflow-hidden relative cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[9px] font-mono border-b border-[#0A2E23]/15 pb-1">
                    <span className="font-semibold">USSD Preview</span>
                    <span className="truncate max-w-[120px]">{activeStep.screenHeader}</span>
                  </div>

                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeStep.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.25 }}
                      className="my-auto space-y-2 py-2"
                    >
                      {activeStep.lines.map((line, i) => (
                        <p
                          key={i}
                          className={`text-xs leading-snug font-mono ${
                            i === 0
                              ? 'font-bold text-[#047857]'
                              : 'text-[#0A2E23] font-medium'
                          }`}
                        >
                          {line}
                        </p>
                      ))}
                      {activeStep.id === 2 && (
                        <div className="flex items-center gap-1 pt-1 text-[10px] text-[#B45309] font-semibold">
                          <Volume2 className="w-3 h-3" />
                          <span>Bangla Voice Active</span>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>

                  <div className="border-t border-[#0A2E23]/15 pt-1.5 flex items-center justify-between text-[9px] font-mono font-bold text-[#0A2E23]">
                    <span>Select</span>
                    <span className="text-[#047857] group-hover:underline">Tap to Dial</span>
                    <span>Back</span>
                  </div>
                </div>
              )}

              {/* Preserved Physical D-Pad & Keypad (Interactive in Mini-App Mode) */}
              <div className="pt-2.5 space-y-1.5 shrink-0">
                <div className="grid grid-cols-3 gap-1.5 items-center">
                  <button
                    type="button"
                    onClick={() => handleChassisKeyPress('CALL')}
                    aria-label="Helpline 16699 Call Key"
                    title={displayMode === 'miniapp' ? 'Open 16699 Helpline' : 'Open Dialer'}
                    className={`h-6 rounded-md flex items-center justify-center text-white cursor-pointer transition-colors ${
                      lastKeyFlash === 'CALL'
                        ? 'bg-[#34D399]'
                        : 'bg-[#059669] hover:bg-[#10B981]'
                    }`}
                  >
                    <Phone className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChassisKeyPress('OK')}
                    aria-label="OK / Home Key"
                    className={`h-7 rounded-md border flex items-center justify-center text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                      (displayMode === 'storyboard' && activeStep.highlightKey === 'OK') ||
                      lastKeyFlash === 'OK'
                        ? 'bg-[#10B981] text-white border-[#6EE7B7]'
                        : 'bg-[#123B2F] hover:bg-[#194E3E] text-emerald-100 border-[#1F5947]'
                    }`}
                  >
                    OK
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChassisKeyPress('BACK')}
                    aria-label="Back to Home Menu Key"
                    title={displayMode === 'miniapp' ? 'Back to Menu' : 'Open Dialer'}
                    className={`h-6 rounded-md flex items-center justify-center text-white cursor-pointer transition-colors ${
                      lastKeyFlash === 'BACK'
                        ? 'bg-rose-500'
                        : 'bg-rose-700/90 hover:bg-rose-600'
                    }`}
                  >
                    <PhoneOff className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => {
                    const isHighlighted =
                      (displayMode === 'storyboard' && activeStep.highlightKey === k) ||
                      lastKeyFlash === k;
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() => handleChassisKeyPress(k)}
                        aria-label={`Phone keypad ${k}`}
                        className={`h-6 rounded flex items-center justify-center border transition-colors cursor-pointer ${
                          isHighlighted
                            ? 'bg-[#10B981] text-white border-[#6EE7B7] font-bold'
                            : 'bg-[#0D2E24] hover:bg-[#164A3B] text-emerald-100 border-[#1A4B3C]'
                        }`}
                      >
                        {k}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Mobile Portal Modal (for longer forms, VoiceBridge, Documents & Case Tracking) */}
      {expandedOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Expanded JurisConnect Mobile Portal"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
        >
          <div className="w-full max-w-3xl">
            <MobilePortalMiniApp
              variant="expanded"
              controller={miniApp}
              helplineController={helplineSim}
              onOpenHelplineSimulator={() => {
                setExpandedOpen(false);
                setHelplineModalOpen(true);
              }}
              onCloseExpanded={() => setExpandedOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Dedicated Interactive 16699 Legal Aid Helpline IVR Simulator Modal */}
      {helplineModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="16699 Legal Aid Helpline Interactive Simulator"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
        >
          <div className="w-full max-w-4xl">
            <Helpline16699Simulator
              variant="standalone"
              controller={helplineSim}
              onCloseStandalone={() => {
                stopIvrSpeechSafely();
                setHelplineModalOpen(false);
              }}
              onSwitchToApplyForm={() => {
                stopIvrSpeechSafely();
                setHelplineModalOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Optional Classic *16699# Feature-Phone Keypad Modal (from Storyboard Mode) */}
      {ussdModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Classic *16699# Feature Phone Keypad Simulator"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white dark:bg-[#0B261E] border border-[#CBECE0] dark:border-[#164638] rounded-3xl max-w-2xl w-full p-5 pt-12 sm:p-8 relative max-h-[95vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setUssdModalOpen(false)}
              aria-label="Close simulator modal"
              className="absolute right-4 top-4 sm:right-5 sm:top-5 p-2 rounded-lg text-[#426357] hover:text-[#0A2E23] dark:text-emerald-200 dark:hover:text-white bg-[#ECFDF5] dark:bg-[#103228] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-6 flex justify-center">
                <div className="w-full max-w-[265px] aspect-[9/16] bg-gradient-to-b from-[#0C3629] via-[#07241B] to-[#041711] rounded-[2.2rem] p-3.5 border-2 border-[#256D57] shadow-2xl flex flex-col justify-between select-none">
                  <div className="flex flex-col items-center pt-1 pb-1.5">
                    <div className="w-12 h-1.5 rounded-full bg-[#194B3B] mb-1" />
                    <span className="text-[10px] font-mono text-emerald-300">
                      LIVE INTERACTIVE KEYPAD
                    </span>
                  </div>

                  <div className="flex-1 bg-[#E1F7EC] text-[#0A2E23] rounded-xl border-2 border-[#154435] p-3 flex flex-col justify-between overflow-y-auto text-xs font-mono">
                    <div className="flex items-center justify-between text-[9px] border-b border-[#0A2E23]/15 pb-1">
                      <span>JurisConnect GSM</span>
                      <span className="font-bold text-[#047857]">*16699#</span>
                    </div>

                    {modalScreen === 'dialer' && (
                      <div className="my-auto space-y-2 text-center">
                        <p className="text-[10px] text-[#426357]">Type *16699# or 16699:</p>
                        <p className="text-xl font-bold tracking-wider text-[#0A2E23] min-h-[28px]">
                          {dialBuffer || '_'}
                        </p>
                        <p className="text-[10px] text-[#059669]">Press Green Call / OK</p>
                      </div>
                    )}

                    {modalScreen === 'mainMenu' && (
                      <div className="my-auto space-y-1.5 text-[11px]">
                        <p className="font-bold text-[#047857]">NLASO JurisConnect (*16699#)</p>
                        <button
                          type="button"
                          onClick={() => handlePhysicalKeyPress('1')}
                          className="block w-full text-left px-1.5 py-1 rounded hover:bg-[#10B981]/20 cursor-pointer"
                        >
                          1. আইনি সহায়তা আবেদন (Apply)
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePhysicalKeyPress('2')}
                          className="block w-full text-left px-1.5 py-1 rounded hover:bg-[#10B981]/20 cursor-pointer"
                        >
                          2. মামলার অবস্থা (Track ID)
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePhysicalKeyPress('3')}
                          className="block w-full text-left px-1.5 py-1 rounded hover:bg-[#10B981]/20 cursor-pointer"
                        >
                          3. ১৬৬৯৯ বাংলা ভয়েস সহায়তা
                        </button>
                      </div>
                    )}

                    {modalScreen === 'pickCategory' && (
                      <div className="my-auto space-y-1 text-[11px]">
                        <p className="font-bold text-[#047857]">বিষয় নির্বাচন (Press 1-4):</p>
                        {CASE_CATEGORIES.slice(0, 4).map((cat, idx) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => handlePhysicalKeyPress(String(idx + 1))}
                            className="block w-full text-left px-1.5 py-0.5 rounded hover:bg-[#10B981]/20 cursor-pointer truncate"
                          >
                            {idx + 1}. {cat}
                          </button>
                        ))}
                      </div>
                    )}

                    {modalScreen === 'pickDistrict' && (
                      <div className="my-auto space-y-1 text-[11px]">
                        <p className="font-bold text-[#047857]">জেলা নির্বাচন (Press 1-4):</p>
                        {BD_DISTRICTS.slice(0, 4).map((dist, idx) => (
                          <button
                            key={dist}
                            type="button"
                            onClick={() => handlePhysicalKeyPress(String(idx + 1))}
                            className="block w-full text-left px-1.5 py-0.5 rounded hover:bg-[#10B981]/20 cursor-pointer"
                          >
                            {idx + 1}. {dist} DLAO
                          </button>
                        ))}
                      </div>
                    )}

                    {modalScreen === 'caseLookup' && (
                      <div className="my-auto space-y-2 text-[11px]">
                        <p className="font-bold text-[#047857]">Track Case ID:</p>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={lookupInput}
                            onChange={(e) => {
                              setLookupInput(e.target.value);
                              setLookupAttempted(false);
                              setLookupError('');
                            }}
                            placeholder="JC-2026-000001"
                            aria-label="Unified Case ID to look up"
                            className="w-full px-2 py-1 text-[11px] bg-white border border-[#CBECE0] rounded"
                          />
                          <button
                            type="button"
                            onClick={handleFirestoreLookup}
                            disabled={lookupLoading || !lookupInput.trim()}
                            className="px-2 py-1 bg-[#059669] text-white rounded text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {lookupLoading ? '...' : 'Go'}
                          </button>
                        </div>
                        {matchedCase ? (
                          <div className="p-1.5 bg-white rounded border border-emerald-300 text-[10px]">
                            <p className="font-bold">{matchedCase.caseCode}</p>
                            <p>Status: {matchedCase.status}</p>
                            <p>District: {matchedCase.district}</p>
                          </div>
                        ) : lookupError ? (
                          <p className="text-[10px] text-rose-700">{lookupError}</p>
                        ) : lookupAttempted ? (
                          <p className="text-[10px] text-[#426357]">
                            No accessible case found for {lookupInput.trim().toUpperCase()}.
                          </p>
                        ) : (
                          <p className="text-[10px] text-[#426357]">
                            {cases.length > 0
                              ? `Try: ${cases[0].caseCode}`
                              : 'Sign in & enter Case ID (e.g. JC-2026-000001).'}
                          </p>
                        )}
                      </div>
                    )}

                    {modalScreen === 'voice16699' && (
                      <div className="my-auto space-y-2 text-[11px]">
                        <p className="font-bold text-[#B45309] flex items-center gap-1">
                          <Volume2 className="w-3.5 h-3.5" />
                          16699 Helpline Active
                        </p>
                        <p className="text-[10px] leading-relaxed">
                          &quot;স্বাগতম জুরিসকানেক্ট ১৬৬৯৯-এ। আপনার নাম, জেলা এবং আইনি সমস্যার কথা বাংলায় বলুন—আমাদের কর্মকর্তা ও বাংলা এআই আপনার কেস আইডি তৈরি করে দেবে।&quot;
                        </p>
                      </div>
                    )}

                    {modalScreen === 'submitted' && (
                      <div className="my-auto space-y-1.5 text-[11px]">
                        <p className="font-bold text-[#047857] flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          USSD Draft Ready
                        </p>
                        <p>{chosenCategory}</p>
                        <p>{chosenDistrict} DLAO</p>
                        <button
                          type="button"
                          onClick={() => {
                            setUssdModalOpen(false);
                            onLaunchApplication({
                              channel: 'USSD-*16699#',
                              district: chosenDistrict,
                              category: chosenCategory,
                            });
                          }}
                          className="w-full mt-1 py-1.5 bg-[#059669] text-white rounded text-[10px] font-sans font-semibold cursor-pointer"
                        >
                          {isAuthenticated ? 'Save Live in Firestore' : 'Sign In to Save'}
                        </button>
                      </div>
                    )}

                    <div className="border-t border-[#0A2E23]/15 pt-1 flex justify-between text-[9px] font-bold">
                      <span>OK</span>
                      <span>Back</span>
                    </div>
                  </div>

                  <div className="pt-2.5 space-y-1.5">
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handlePhysicalKeyPress('CALL')}
                        aria-label="Dial *16699# or 16699"
                        className="h-7 rounded-md bg-[#059669] hover:bg-[#10B981] text-white flex items-center justify-center cursor-pointer"
                        title="Call / Dial"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePhysicalKeyPress('OK')}
                        aria-label="Confirm selection OK"
                        className="h-7 rounded-md bg-[#164A3B] hover:bg-[#1D604D] text-white text-[10px] font-mono font-bold cursor-pointer"
                      >
                        OK
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePhysicalKeyPress('BACK')}
                        aria-label="Go back or delete digit"
                        className="h-7 rounded-md bg-rose-700 hover:bg-rose-600 text-white text-[10px] font-mono font-bold cursor-pointer"
                      >
                        Back
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 font-mono text-xs">
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => handlePhysicalKeyPress(k)}
                          aria-label={`Classic keypad ${k}`}
                          className={`h-7 rounded border font-bold cursor-pointer transition-colors ${
                            lastKeyFlash === k
                              ? 'bg-[#10B981] text-white border-[#6EE7B7]'
                              : 'bg-[#0D2E24] hover:bg-[#154537] text-emerald-50 border-[#1D5B48]'
                          }`}
                        >
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-6 space-y-4">
                <h3 className="text-xl font-bold text-[#0A2E23] dark:text-white font-sans">
                  {lang === 'bn'
                    ? 'ম্যানুয়াল *১৬৬৯৯# ও ১৬৬৯৯ টেস্ট'
                    : 'Manual Keypad & Voice Helpline Test'}
                </h3>
                <p className="text-xs text-[#426357] dark:text-emerald-100/80 leading-relaxed">
                  Interactive USSD (*16699#) &amp; Helpline 16699 channel walkthrough. Click &quot;Save Live in Firestore&quot; or &quot;Track Case ID&quot; to connect directly to real Firestore case records:
                </p>
                <ol className="text-xs text-[#2B4E42] dark:text-emerald-100/90 space-y-2 list-decimal list-inside">
                  <li>
                    Dial <span className="font-mono font-bold text-[#059669] dark:text-[#6EE7B7]">*16699#</span> and press the green Call button (or dial <span className="font-mono font-bold">16699</span> for Voice Helpline).
                  </li>
                  <li>
                    Press <span className="font-mono font-bold">1</span> to file a legal aid request, <span className="font-mono font-bold">2</span> to track a live Case ID in Firestore, or <span className="font-mono font-bold">3</span> for 16699 Bangla Voice Help.
                  </li>
                  <li>
                    Select your dispute category and district using keys <span className="font-mono font-bold">1–4</span>, then save directly to your real-time Citizen Portal!
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => {
                    setUssdModalOpen(false);
                    onLaunchApplication({
                      channel: 'USSD-*16699#',
                      district: chosenDistrict,
                      category: chosenCategory,
                    });
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#059669] hover:bg-[#047857] rounded-lg cursor-pointer"
                >
                  <span>Continue in Citizen Portal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
