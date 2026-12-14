import type { Lang } from './i18n.ts';
import {
  buildApplicationDraftFromHelpline,
  normalizeDistrictValue,
} from './draftContinuity.ts';
import {
  BD_DISTRICTS,
  FIELD_LIMITS,
  type ApplicationDraft,
  type CaseCategory,
  type PublicHelplineAssistResult,
} from '../types/legalbd.ts';

export const HELPLINE_IVR_STATES = [
  'Idle',
  'Dialing',
  'Connected',
  'LanguageSelection',
  'ServiceMenu',
  'IssueIntake',
  'AiProcessing',
  'GuidanceResult',
  'ApplicationHandoff',
  'Completed',
] as const;

export type HelplineIvrState = (typeof HELPLINE_IVR_STATES)[number];

export interface HelplineIvrMenuOption {
  key: '1' | '2' | '3' | '4' | '5' | '0';
  kind: 'category' | 'track' | 'describe';
  category?: CaseCategory;
  ivrTopic: string;
  labelEn: string;
  labelBn: string;
  shortEn: string;
  shortBn: string;
  urgentSafety?: boolean;
}

export const HELPLINE_IVR_MENU_OPTIONS: readonly HelplineIvrMenuOption[] = [
  {
    key: '1',
    kind: 'category',
    category: 'Family & Maintenance',
    ivrTopic: 'family_maintenance',
    labelEn: '1. Family and Maintenance Issues',
    labelBn: '১. পারিবারিক ও ভরণপোষণ সংক্রান্ত সমস্যা',
    shortEn: 'Family & Maintenance',
    shortBn: 'পারিবারিক ও ভরণপোষণ',
  },
  {
    key: '2',
    kind: 'category',
    category: 'Domestic Violence',
    ivrTopic: 'domestic_violence_safety',
    labelEn: '2. Domestic Violence / Urgent Safety',
    labelBn: '২. পারিবারিক সহিংসতা / জরুরি নিরাপত্তা',
    shortEn: 'Domestic Violence',
    shortBn: 'পারিবারিক সহিংসতা',
    urgentSafety: true,
  },
  {
    key: '3',
    kind: 'category',
    category: 'Land & Property',
    ivrTopic: 'land_property',
    labelEn: '3. Land and Property Disputes',
    labelBn: '৩. ভূমি ও সম্পত্তি সংক্রান্ত বিরোধ',
    shortEn: 'Land & Property',
    shortBn: 'ভূমি ও সম্পত্তি',
  },
  {
    key: '4',
    kind: 'category',
    category: 'Labor & Wages',
    ivrTopic: 'labor_wages',
    labelEn: '4. Labour and Wage Disputes',
    labelBn: '৪. শ্রম ও বকেয়া মজুরি বিরোধ',
    shortEn: 'Labour & Wages',
    shortBn: 'শ্রম ও মজুরি',
  },
  {
    key: '5',
    kind: 'track',
    ivrTopic: 'track_existing_case',
    labelEn: '5. Track Existing Case',
    labelBn: '৫. বিদ্যমান মামলার অবস্থা জানুন',
    shortEn: 'Track Case ID',
    shortBn: 'মামলার অবস্থা',
  },
  {
    key: '0',
    kind: 'describe',
    category: 'Consumer & Civil',
    ivrTopic: 'general_problem_intake',
    labelEn: '0. Describe My Problem / AI Legal Help',
    labelBn: '০. সরাসরি সমস্যার বিবরণ / এআই পরামর্শ',
    shortEn: 'Describe / AI Help',
    shortBn: 'বিবরণ ও এআই সহায়তা',
  },
] as const;

export interface IvrSimulationContext {
  state: HelplineIvrState;
  language: Lang;
  selectedOptionKey: HelplineIvrMenuOption['key'] | null;
  category: CaseCategory;
  ivrTopic: string;
  district: string;
  serviceSubMode: 'menu' | 'track';
  dialDigits: string;
}

export function createInitialIvrContext(defaultLang: Lang = 'en'): IvrSimulationContext {
  return {
    state: 'Idle',
    language: defaultLang,
    selectedOptionKey: null,
    category: 'Family & Maintenance',
    ivrTopic: 'general_problem_intake',
    district: 'Dhaka',
    serviceSubMode: 'menu',
    dialDigits: '16699',
  };
}

export function isUrgentSafetyTopicOrText(params: {
  category?: CaseCategory | string;
  ivrTopic?: string;
  narrative?: string;
  priority?: string;
  riskLevel?: string;
}): boolean {
  if (params.category === 'Domestic Violence') return true;
  if (params.ivrTopic === 'domestic_violence_safety') return true;
  if (params.priority === 'Urgent' || params.riskLevel === 'Critical') return true;
  const text = (params.narrative || '').toLowerCase();
  return /domestic violence|abuse|beating|assault|threat|kill|acid|dowry violence|marched|মারধর|সহিংসতা|হুমকি|নির্যাতন|হামলা/.test(
    text
  );
}

export function getIvrPromptCaption(state: HelplineIvrState, language: Lang): {
  title: string;
  caption: string;
  speechText: string;
} {
  const isBn = language === 'bn';
  switch (state) {
    case 'Idle':
      return {
        title: isBn ? '১৬৬৯৯ হেল্পলাইন সিমুলেটর প্রস্তুত' : '16699 Helpline Simulator Ready',
        caption: isBn
          ? 'ওয়েব-ভিত্তিক সিমুলেশন: কল শুরু করতে ১৬৬৯৯ ডায়াল করুন। এটি কোনো প্রকৃত ফোন কল বা টেলিকম সংযোগ স্থাপন করে না।'
          : 'Web-based simulation: Start a simulated call to 16699. This does not place real telephone calls or connect to a telecom gateway.',
        speechText: '',
      };
    case 'Dialing':
      return {
        title: isBn ? '১৬৬৯৯ নম্বরে সংযুক্ত হচ্ছে...' : 'Dialing 16699 (Simulation)...',
        caption: isBn
          ? 'সিমুলেটেড ১৬৬৯৯ ইন্টারেক্টিভ ভয়েস মেনুতে সংযোগ করা হচ্ছে...'
          : 'Connecting to the simulated National Legal Aid Helpline 16699 IVR...',
        speechText: '',
      };
    case 'Connected':
      return {
        title: isBn ? 'সিমুলেটেড কল সংযুক্ত হয়েছে' : 'Simulated Call Connected',
        caption: isBn
          ? 'জাতীয় আইনগত সহায়তা হেল্পলাইন ১৬৬৯৯ সিমুলেটরে স্বাগতম।'
          : 'Welcome to the JurisConnect National Legal Aid Helpline 16699 web simulator.',
        speechText: isBn
          ? 'জাতীয় আইনগত সহায়তা হেল্পলাইন ১৬৬৯৯ সিমুলেটরে স্বাগতম।'
          : 'Welcome to the JurisConnect National Legal Aid Helpline 16699 web simulator.',
      };
    case 'LanguageSelection':
      return {
        title: isBn ? 'ভাষা নির্বাচন করুন' : 'Select Language / ভাষা নির্বাচন',
        caption: isBn
          ? 'বাংলার জন্য ১ চাপুন। ইংরেজির জন্য ২ চাপুন।'
          : 'Press 1 for Bangla (বাংলা). Press 2 for English.',
        speechText: isBn
          ? 'বাংলার জন্য ১ চাপুন। ইংরেজির জন্য ২ চাপুন।'
          : 'Press 1 for Bangla. Press 2 for English.',
      };
    case 'ServiceMenu':
      return {
        title: isBn ? 'প্রধান আইভিআর সেবা মেনু' : 'Main Helpline IVR Menu',
        caption: isBn
          ? '১ চাপুন পারিবারিক ও ভরণপোষণ, ২ পারিবারিক সহিংসতা বা জরুরি নিরাপত্তা, ৩ ভূমি বিরোধ, ৪ শ্রম ও মজুরি, ৫ মামলার অবস্থা জানতে, অথবা ০ চাপুন আপনার সমস্যা লিখতে।'
          : 'Press 1 for Family and Maintenance, 2 for Domestic Violence or Urgent Safety, 3 for Land Disputes, 4 for Labour and Wages, 5 to Track Existing Case, or 0 to describe your problem.',
        speechText: isBn
          ? '১ চাপুন পারিবারিক ও ভরণপোষণ, ২ পারিবারিক সহিংসতা ও জরুরি নিরাপত্তা, ৩ ভূমি বিরোধ, ৪ শ্রম ও মজুরি, ৫ মামলার অবস্থা জানতে, অথবা ০ চাপুন সমস্যার বিবরণ দিতে।'
          : 'Press 1 for Family and Maintenance, 2 for Domestic Violence or Urgent Safety, 3 for Land and Property Disputes, 4 for Labour and Wage Disputes, 5 to Track an Existing Case, or 0 to describe your problem.',
      };
    case 'IssueIntake':
      return {
        title: isBn ? 'আপনার সমস্যার বিবরণ দিন' : 'Describe Your Legal Issue',
        caption: isBn
          ? 'লিখে অথবা ভয়েসব্রিজ অডিওর মাধ্যমে আপনার সমস্যার বিবরণ দিন এবং পর্যালোচনা করে প্রাথমিক এআই পরামর্শ নিন।'
          : 'Enter your legal issue in text or use VoiceBridge audio intake, review your details, and request preliminary AI guidance.',
        speechText: isBn
          ? 'অনুগ্রহ করে আপনার জেলা নিশ্চিত করুন এবং সমস্যার সংক্ষিপ্ত বিবরণ লিখুন অথবা ভয়েসব্রিজ ব্যবহার করুন।'
          : 'Please confirm your district and describe your legal problem in text or via VoiceBridge.',
      };
    case 'AiProcessing':
      return {
        title: isBn ? 'প্রাথমিক এআই পরামর্শ তৈরি হচ্ছে...' : 'Generating Preliminary Guidance...',
        caption: isBn
          ? 'বাংলাদেশের প্রযোজ্য আইন ও পরবর্তী করণীয় যাচাই করা হচ্ছে। চূড়ান্ত সিদ্ধান্ত ডিএলএও কর্মকর্তা গ্রহণ করবেন।'
          : 'Analyzing your narrative against verified Bangladesh legal aid references. An authorized DLAO officer makes all final decisions.',
        speechText: isBn
          ? 'আপনার বিবরণের ভিত্তিতে প্রাথমিক আইনি তথ্য প্রস্তুত করা হচ্ছে।'
          : 'Preparing preliminary AI legal aid guidance based on your narrative.',
      };
    case 'GuidanceResult':
      return {
        title: isBn ? '১৬৬৯৯ এআই প্রাথমিক নির্দেশনা' : '16699 Preliminary AI Guidance',
        caption: isBn
          ? 'এটি শুধুমাত্র প্রাথমিক এআই নির্দেশনা (চূড়ান্ত আইনি সিদ্ধান্ত নয়)। নিচে পরবর্তী করণীয় দেখে আবেদন ফরমে যেতে পারেন।'
          : 'Advisory AI guidance only — not a final legal decision. Review next steps below and continue to your legal aid application.',
        speechText: isBn
          ? 'প্রাথমিক এআই নির্দেশনা প্রস্তুত হয়েছে। অনুগ্রহ করে নির্দেশনা পড়ে আবেদন প্রক্রিয়ায় এগিয়ে যান।'
          : 'Preliminary AI guidance is ready. Please review the guidance and continue to your legal aid application.',
      };
    case 'ApplicationHandoff':
      return {
        title: isBn ? 'আইনি সহায়তা আবেদনে হস্তান্তর' : 'Continue to Legal Aid Application',
        caption: isBn
          ? 'আপনার ১৬৬৯৯ খসড়া, বিভাগ ও এআই বিশ্লেষণ সংরক্ষিত হয়েছে। সাইন ইন করে বা সরাসরি ফায়ারস্টোরে জমা দিন।'
          : 'Your Helpline 16699 draft, category, district, and preliminary analysis are preserved. Sign in or submit directly to Firestore.',
        speechText: isBn
          ? 'আপনার ১৬৬৯৯ আবেদন খসড়া প্রস্তুত হয়েছে। এখন চূড়ান্ত জমা সম্পন্ন করুন।'
          : 'Your Helpline 16699 draft is prepared. Complete your legal aid submission.',
      };
    case 'Completed':
      return {
        title: isBn ? 'আবেদন সম্পন্ন হয়েছে' : 'Application Submitted via Helpline-16699',
        caption: isBn
          ? 'আপনার আবেদন ফায়ারস্টোরে সংরক্ষিত হয়েছে এবং প্রকৃত ইউনিফাইড কেস আইডি তৈরি হয়েছে।'
          : 'Your application is saved in Firestore and your Unified Case ID has been assigned.',
        speechText: isBn
          ? 'আপনার আইনি সহায়তা আবেদন সফলভাবে জমা হয়েছে।'
          : 'Your legal aid application has been submitted successfully.',
      };
  }
}

export function selectServiceMenuOption(
  ctx: IvrSimulationContext,
  key: string
): IvrSimulationContext | null {
  const option = HELPLINE_IVR_MENU_OPTIONS.find((item) => item.key === key);
  if (!option) return null;

  if (option.kind === 'track') {
    return {
      ...ctx,
      selectedOptionKey: option.key,
      ivrTopic: option.ivrTopic,
      serviceSubMode: 'track',
      state: 'ServiceMenu',
    };
  }

  return {
    ...ctx,
    selectedOptionKey: option.key,
    category: option.category || ctx.category,
    ivrTopic: option.ivrTopic,
    serviceSubMode: 'menu',
    state: 'IssueIntake',
  };
}

export function stepBackIvrContext(ctx: IvrSimulationContext): IvrSimulationContext {
  switch (ctx.state) {
    case 'Idle':
      return ctx;
    case 'Dialing':
    case 'Connected':
    case 'LanguageSelection':
      return {
        ...ctx,
        state: 'Idle',
        serviceSubMode: 'menu',
      };
    case 'ServiceMenu':
      if (ctx.serviceSubMode === 'track') {
        return {
          ...ctx,
          serviceSubMode: 'menu',
        };
      }
      return {
        ...ctx,
        state: 'LanguageSelection',
        serviceSubMode: 'menu',
      };
    case 'IssueIntake':
    case 'AiProcessing':
      return {
        ...ctx,
        state: 'ServiceMenu',
        serviceSubMode: 'menu',
      };
    case 'GuidanceResult':
      return {
        ...ctx,
        state: 'IssueIntake',
      };
    case 'ApplicationHandoff':
      return {
        ...ctx,
        state: 'GuidanceResult',
      };
    case 'Completed':
      return {
        ...ctx,
        state: 'ServiceMenu',
        serviceSubMode: 'menu',
      };
  }
}

export interface IvrKeyActionResult {
  next: IvrSimulationContext;
  repeatPrompt?: boolean;
  startDialing?: boolean;
  endCall?: boolean;
}

export function applyIvrKeypadOrKeyboardKey(
  ctx: IvrSimulationContext,
  rawKey: string
): IvrKeyActionResult {
  const key = rawKey.trim().toUpperCase();

  if (key === 'END') {
    return {
      next: {
        ...createInitialIvrContext(ctx.language),
        district: ctx.district,
      },
      endCall: true,
    };
  }

  if (key === 'BACK' || key === 'BACKSPACE' || key === 'ESCAPE') {
    if (ctx.state === 'Idle') {
      return {
        next: {
          ...ctx,
          dialDigits: ctx.dialDigits.slice(0, -1),
        },
      };
    }
    return { next: stepBackIvrContext(ctx) };
  }

  if (key === 'R' || key === '*') {
    return { next: ctx, repeatPrompt: true };
  }

  if (ctx.state === 'Idle') {
    if (key === 'CALL' || key === 'OK' || key === 'ENTER') {
      return {
        next: {
          ...ctx,
          dialDigits: ctx.dialDigits.trim() || '16699',
          state: 'Dialing',
          serviceSubMode: 'menu',
        },
        startDialing: true,
      };
    }
    if (/^[0-9#]$/.test(key)) {
      const nextDigits = (ctx.dialDigits + key).slice(0, 10);
      return {
        next: {
          ...ctx,
          dialDigits: nextDigits,
        },
      };
    }
    return { next: ctx };
  }

  if (ctx.state === 'Connected') {
    if (key === 'CALL' || key === 'OK' || key === 'ENTER' || key === '1' || key === '2') {
      if (key === '1') {
        return { next: { ...ctx, language: 'bn', state: 'ServiceMenu', serviceSubMode: 'menu' } };
      }
      if (key === '2') {
        return { next: { ...ctx, language: 'en', state: 'ServiceMenu', serviceSubMode: 'menu' } };
      }
      return { next: { ...ctx, state: 'LanguageSelection' } };
    }
    return { next: ctx };
  }

  if (ctx.state === 'LanguageSelection') {
    if (key === '1') {
      return {
        next: {
          ...ctx,
          language: 'bn',
          state: 'ServiceMenu',
          serviceSubMode: 'menu',
        },
      };
    }
    if (key === '2') {
      return {
        next: {
          ...ctx,
          language: 'en',
          state: 'ServiceMenu',
          serviceSubMode: 'menu',
        },
      };
    }
    if (key === 'OK' || key === 'ENTER') {
      return {
        next: {
          ...ctx,
          state: 'ServiceMenu',
          serviceSubMode: 'menu',
        },
      };
    }
    return { next: ctx };
  }

  if (ctx.state === 'ServiceMenu') {
    if (ctx.serviceSubMode === 'menu' && ['1', '2', '3', '4', '5', '0'].includes(key)) {
      const updated = selectServiceMenuOption(ctx, key);
      if (updated) return { next: updated };
    }
    if (key === '0' && ctx.serviceSubMode === 'track') {
      return {
        next: {
          ...ctx,
          serviceSubMode: 'menu',
        },
      };
    }
    return { next: ctx };
  }

  return { next: ctx };
}

export function buildHelplineHandoffDraft(params: {
  district: string;
  category: CaseCategory;
  title?: string;
  narrative: string;
  guidance?: PublicHelplineAssistResult | null;
}): ApplicationDraft | null {
  const safeDistrict =
    normalizeDistrictValue(params.district) &&
    BD_DISTRICTS.some((d) => d === normalizeDistrictValue(params.district))
      ? (normalizeDistrictValue(params.district) as string)
      : 'Dhaka';

  return buildApplicationDraftFromHelpline({
    channel: 'Helpline-16699',
    district: safeDistrict,
    category: params.guidance?.category || params.category,
    title: params.title?.trim() || params.guidance?.suggestedTitle,
    narrative: (params.narrative || '').trim().slice(0, FIELD_LIMITS.SUMMARY_MAX),
    guidance: params.guidance ?? null,
  });
}

export interface SpeechEngineLike {
  cancel: () => void;
  speak: (utterance: SpeechSynthesisUtterance) => void;
}

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.speechSynthesis?.speak === 'function' &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function stopIvrSpeechSafely(engine?: SpeechEngineLike | null): boolean {
  try {
    if (engine) {
      engine.cancel();
      return true;
    }
    if (isSpeechSynthesisSupported()) {
      window.speechSynthesis.cancel();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function speakIvrPromptSafely(
  text: string,
  language: Lang,
  options?: {
    muted?: boolean;
    engine?: SpeechEngineLike | null;
    createUtterance?: (msg: string) => SpeechSynthesisUtterance;
  }
): boolean {
  if (options?.muted) return false;
  const clean = (text || '').trim();
  if (!clean) return false;

  try {
    const engine: SpeechEngineLike | null =
      options?.engine ??
      (isSpeechSynthesisSupported() ? window.speechSynthesis : null);
    if (!engine) return false;

    engine.cancel();
    const utterance = options?.createUtterance
      ? options.createUtterance(clean)
      : new SpeechSynthesisUtterance(clean);
    utterance.lang = language === 'bn' ? 'bn-BD' : 'en-US';
    utterance.rate = 0.96;
    engine.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function pauseIvrSpeechSafely(): boolean {
  try {
    if (isSpeechSynthesisSupported() && window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resumeIvrSpeechSafely(): boolean {
  try {
    if (isSpeechSynthesisSupported() && window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
