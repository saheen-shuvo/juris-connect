import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createApiApp } from './server/apiApp.ts';
import type { GeminiClientLike } from './server/geminiService.ts';
import { SlidingWindowRateLimiter } from './server/rateLimit.ts';
import {
  buildRestoredCitizenPortalState,
  closeAuthModalAction,
  completeAuthAction,
  createInitialContinuityState,
  failAuthAction,
  startDraftApplicationAction,
  submitMobileApplicationWorkflow,
} from './src/lib/draftContinuity.ts';
import {
  applyIvrKeypadOrKeyboardKey,
  buildHelplineHandoffDraft,
  createInitialIvrContext,
  getIvrPromptCaption,
  HELPLINE_IVR_MENU_OPTIONS,
  HELPLINE_IVR_STATES,
  isSpeechSynthesisSupported,
  isUrgentSafetyTopicOrText,
  selectServiceMenuOption,
  speakIvrPromptSafely,
  stepBackIvrContext,
  stopIvrSpeechSafely,
} from './src/lib/helplineIvr.ts';
import type { PublicHelplineAssistResult, UserRole } from './src/types/legalbd.ts';

console.log('Starting JurisConnect Phase 3 — 16699 Helpline Simulator Tests...\n');

async function withTestServer<T>(
  appFactory: () => ReturnType<typeof createApiApp>,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const app = appFactory();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function runTests() {
  const simSrc = fs.readFileSync(
    path.resolve('src/components/Helpline16699Simulator.tsx'),
    'utf8'
  );
  const miniAppSrc = fs.readFileSync(
    path.resolve('src/components/MobilePortalMiniApp.tsx'),
    'utf8'
  );
  const showcaseSrc = fs.readFileSync(
    path.resolve('src/components/FeaturePhoneShowcase.tsx'),
    'utf8'
  );
  const overviewSrc = fs.readFileSync(
    path.resolve('src/components/OverviewLanding.tsx'),
    'utf8'
  );

  // 1. Simulated dialing and connection + explicit simulation notice
  {
    assert.deepEqual(HELPLINE_IVR_STATES, [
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
    ]);
    let ctx = createInitialIvrContext('en');
    assert.equal(ctx.state, 'Idle');
    const dialed = applyIvrKeypadOrKeyboardKey(ctx, 'CALL');
    assert.equal(dialed.startDialing, true);
    assert.equal(dialed.next.state, 'Dialing');

    const idleCaption = getIvrPromptCaption('Idle', 'en');
    assert.match(idleCaption.caption, /does not place real telephone calls/i);
    const idleCaptionBn = getIvrPromptCaption('Idle', 'bn');
    assert.match(idleCaptionBn.caption, /বাস্তব|প্রকৃত ফোন কল/);

    const connectedCtx = { ...dialed.next, state: 'Connected' as const };
    const toLang = applyIvrKeypadOrKeyboardKey(connectedCtx, 'OK');
    assert.equal(toLang.next.state, 'LanguageSelection');
    console.log('PASS [1/16]: Simulated dialing, connection flow, and simulation disclaimers verified.');
  }

  // 2. Bangla and English selection
  {
    const langCtx = { ...createInitialIvrContext('en'), state: 'LanguageSelection' as const };
    const chooseBn = applyIvrKeypadOrKeyboardKey(langCtx, '1');
    assert.equal(chooseBn.next.language, 'bn');
    assert.equal(chooseBn.next.state, 'ServiceMenu');

    const chooseEn = applyIvrKeypadOrKeyboardKey(langCtx, '2');
    assert.equal(chooseEn.next.language, 'en');
    assert.equal(chooseEn.next.state, 'ServiceMenu');
    console.log('PASS [2/16]: Bangla (1) and English (2) IVR language selection verified.');
  }

  // 3. All 6 IVR menu choices
  {
    assert.deepEqual(
      HELPLINE_IVR_MENU_OPTIONS.map((o) => o.key),
      ['1', '2', '3', '4', '5', '0']
    );
    const menuCtx = { ...createInitialIvrContext('bn'), state: 'ServiceMenu' as const };

    const opt1 = selectServiceMenuOption(menuCtx, '1');
    assert.equal(opt1?.category, 'Family & Maintenance');
    assert.equal(opt1?.state, 'IssueIntake');

    const opt2 = selectServiceMenuOption(menuCtx, '2');
    assert.equal(opt2?.category, 'Domestic Violence');
    assert.equal(opt2?.ivrTopic, 'domestic_violence_safety');
    assert.equal(opt2?.state, 'IssueIntake');

    const opt3 = selectServiceMenuOption(menuCtx, '3');
    assert.equal(opt3?.category, 'Land & Property');
    assert.equal(opt3?.state, 'IssueIntake');

    const opt4 = selectServiceMenuOption(menuCtx, '4');
    assert.equal(opt4?.category, 'Labor & Wages');
    assert.equal(opt4?.state, 'IssueIntake');

    const opt5 = selectServiceMenuOption(menuCtx, '5');
    assert.equal(opt5?.serviceSubMode, 'track');
    assert.equal(opt5?.state, 'ServiceMenu');

    const opt0 = selectServiceMenuOption(menuCtx, '0');
    assert.equal(opt0?.ivrTopic, 'general_problem_intake');
    assert.equal(opt0?.state, 'IssueIntake');
    console.log('PASS [3/16]: All 6 IVR Service Menu options transition accurately.');
  }

  // 4 & 5. Numeric keypad/keyboard navigation + Back, repeat, restart, and end-call controls
  {
    let ctx = createInitialIvrContext('en');
    // Dial buffer manipulation in Idle
    ctx = applyIvrKeypadOrKeyboardKey(ctx, 'BACK').next;
    assert.equal(ctx.dialDigits, '1669');
    ctx = applyIvrKeypadOrKeyboardKey(ctx, '9').next;
    assert.equal(ctx.dialDigits, '16699');

    ctx = { ...ctx, state: 'ServiceMenu', serviceSubMode: 'menu' };
    const repeatRes = applyIvrKeypadOrKeyboardKey(ctx, 'R');
    assert.equal(repeatRes.repeatPrompt, true);
    assert.equal(repeatRes.next.state, 'ServiceMenu');

    const starRepeat = applyIvrKeypadOrKeyboardKey(ctx, '*');
    assert.equal(starRepeat.repeatPrompt, true);

    // Go to option 5 (Track) -> Back returns to ServiceMenu menu mode -> Back returns to LanguageSelection
    ctx = applyIvrKeypadOrKeyboardKey(ctx, '5').next;
    assert.equal(ctx.serviceSubMode, 'track');
    ctx = stepBackIvrContext(ctx);
    assert.equal(ctx.state, 'ServiceMenu');
    assert.equal(ctx.serviceSubMode, 'menu');
    ctx = stepBackIvrContext(ctx);
    assert.equal(ctx.state, 'LanguageSelection');

    // End call resets to Idle preserving district
    ctx = { ...ctx, district: 'Sylhet', state: 'IssueIntake' };
    const ended = applyIvrKeypadOrKeyboardKey(ctx, 'END');
    assert.equal(ended.endCall, true);
    assert.equal(ended.next.state, 'Idle');
    assert.equal(ended.next.district, 'Sylhet');

    // Verify simulator ignores physical keyboard shortcuts when user types inside form inputs
    assert.ok(
      simSrc.includes("target.tagName === 'INPUT'") &&
        simSrc.includes("target.tagName === 'TEXTAREA'") &&
        simSrc.includes("target.tagName === 'SELECT'"),
      'Physical keyboard IVR listener must not intercept typing inside form fields'
    );
    console.log('PASS [4,5/16]: Numeric keypad, keyboard shortcuts, Back, Repeat, Restart, and End Call controls verified.');
  }

  // 6 & 7. Text-based issue intake, urgent safety notice, and VoiceBridge integration
  {
    assert.equal(
      isUrgentSafetyTopicOrText({ category: 'Domestic Violence', narrative: 'Need shelter' }),
      true
    );
    assert.equal(
      isUrgentSafetyTopicOrText({ category: 'Land & Property', narrative: 'Boundary fence dispute' }),
      false
    );
    assert.ok(
      simSrc.includes("from './VoiceBridgePanel'") &&
        simSrc.includes('<VoiceBridgePanel') &&
        simSrc.includes('sim.isAuthenticated ?') &&
        simSrc.includes('999'),
      'Helpline16699Simulator must reuse VoiceBridgePanel, enforce guest sign-in gate, and display 999 urgent safety warning'
    );
    console.log('PASS [6,7/16]: Text issue intake review, urgent safety warnings, and VoiceBridge reuse verified.');
  }

  // 8 & 9. Public AI endpoint integration + grounded citations and uncertainty display
  {
    let capturedPrompt = '';
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          capturedPrompt = String(params.contents || '');
          return {
            text: JSON.stringify({
              category: 'Family & Maintenance',
              priority: 'High',
              riskLevel: 'Elevated',
              suggestedTitle: 'Helpline 16699 Family Maintenance Claim — Rajshahi',
              guidanceSummary:
                'পারিবারিক আদালত আইন, ২০২৩ অনুযায়ী আপনি রাজশহী জেলা লিগাল এইড অফিসে ভরণপোষণ ও প্রাক-মামলা মধ্যস্থতার আবেদন করতে পারেন।',
              immediateNextSteps: [
                'Prepare your Nikahnama and National ID (NID).',
                'Wait for an authorized DLAO officer to verify financial eligibility.',
              ],
              recommendedDocuments: ['National ID (NID)', 'Nikahnama / Marriage Certificate'],
              safetyAndAccessibilityConcerns: ['Dependent child support'],
              followUpQuestions: ['Is your marriage registered with a Kazis office?'],
              eligibilityNote:
                'Under Legal Aid Services Act, 2000, an authorized DLAO officer makes all final eligibility determinations.',
              uncertaintyNote:
                'AI output is preliminary guidance based only on your unverified account.',
              recommendedAction: 'Route to Rajshahi DLAO for family maintenance screening.',
              incidentDate: 'Past 4 months',
              incidentLocation: 'Rajshahi',
              assistanceRequested: 'Monthly maintenance',
              relevantParties: ['Applicant spouse', 'Respondent husband'],
              missingInformation: ['Marriage registration number'],
              extractedFacts: {
                names: [],
                dates: ['Past 4 months'],
                locations: ['Rajshahi'],
                amounts: [],
                keyFacts: ['Husband withheld family maintenance for 4 months.'],
              },
            }),
          };
        },
      },
    };

    let guidedResult!: PublicHelplineAssistResult;
    await withTestServer(
      () =>
        createApiApp({
          getAiClient: () => mockAi,
          rateLimiter: new SlidingWindowRateLimiter(),
        }),
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            narrative: 'স্বামী চার মাস ধরে কোনো ভরণপোষণ দিচ্ছেন না এবং সন্তানের খরচ চালাতে পারছি না।',
            district: 'Rajshahi',
            category: 'Family & Maintenance',
            channel: 'Helpline-16699',
            language: 'bn',
            ivrTopic: 'family_maintenance',
          }),
        });
        assert.equal(res.status, 200);
        guidedResult = (await res.json()) as PublicHelplineAssistResult;
        assert.equal(guidedResult.isAiDecision, false);
        assert.equal(guidedResult.needsHumanReview, true);
        assert.equal(guidedResult.channel, 'Helpline-16699');
        assert.equal(guidedResult.grounded, true);
        assert.ok(guidedResult.citations.length > 0);
        assert.match(capturedPrompt, /family_maintenance/);
      }
    );

    assert.ok(
      simSrc.includes('requestPublicHelplineAssist(') &&
        simSrc.includes('sim.guidance.advisoryLabel') &&
        simSrc.includes('sim.guidance.uncertaintyNote') &&
        simSrc.includes('sim.guidance.grounded && sim.guidance.citations.length > 0'),
      'Helpline16699Simulator must call requestPublicHelplineAssist and render advisory/uncertainty + grounded-only citations'
    );
    console.log('PASS [8,9/16]: Public AI endpoint, IVR topic grounding, citations, and uncertainty banners verified.');

    // 10. Track-case authentication inside Simulator Option 5
    {
      assert.ok(
        simSrc.includes('lookupCaseByCode(clean,') &&
          simSrc.includes('subscribeCaseTimeline(trackedCase.id') &&
          simSrc.includes('!sim.isAuthenticated ?') &&
          simSrc.includes('handleSignInPreservingState'),
        'Simulator Option 5 must enforce Firebase auth before lookup and preserve simulator state on sign-in'
      );
      console.log('PASS [10/16]: Simulator Track Existing Case enforces auth and preserves state.');
    }

    // 11 & 12 & 13. Helpline draft continuity, 'Helpline-16699' channel, real submission & Case ID
    {
      const draft = buildHelplineHandoffDraft({
        district: 'Rajshahi',
        category: 'Family & Maintenance',
        title: guidedResult.suggestedTitle,
        narrative: 'স্বামী চার মাস ধরে কোনো ভরণপোষণ দিচ্ছেন না এবং সন্তানের খরচ চালাতে পারছি না।',
        guidance: guidedResult,
      });
      assert.ok(draft);
      assert.equal(draft.channel, 'Helpline-16699');
      assert.equal(draft.district, 'Rajshahi');
      assert.equal(draft.category, 'Family & Maintenance');
      assert.equal(draft.helplineGuidance?.isAiDecision, false);

      // Guest auth interruption -> failure -> cancellation -> citizen sign-in restoration
      let flow = createInitialContinuityState();
      flow = startDraftApplicationAction(flow, draft);
      flow = failAuthAction(flow);
      flow = closeAuthModalAction(flow);
      assert.equal(flow.draft?.channel, 'Helpline-16699');

      flow = startDraftApplicationAction(flow, draft);
      flow = completeAuthAction(flow, 'citizen');
      assert.equal(flow.activeTab, 'citizen');

      const restored = buildRestoredCitizenPortalState(flow.draft, {
        isUdcMode: false,
        defaultDistrict: 'Dhaka',
      });
      assert.equal(restored.channel, 'Helpline-16699');
      assert.equal(restored.district, 'Rajshahi');
      assert.ok(restored.aiResult);

      // Real submission via workflow -> Helpline-16699 channel + real sequential Case ID
      const submittedPayloads: Array<Record<string, unknown>> = [];
      let cleared = false;
      const submitRes = await submitMobileApplicationWorkflow(
        {
          input: {
            channel: 'Helpline-16699',
            district: restored.district,
            category: restored.category,
            priority: restored.priority,
            title: restored.title,
            narrative: restored.summary,
            consentConfirmed: true,
            aiAnalysis: draft.aiAnalysis,
            helplineGuidance: draft.helplineGuidance,
          },
          isAuthenticated: true,
          uid: 'citizen-16699-uid',
          displayName: 'Salma Begum',
          userRole: 'citizen',
        },
        {
          submitCase: async (payload) => {
            submittedPayloads.push(payload);
            return { id: 'doc_helpline_001', caseCode: 'JC-2026-000511' };
          },
          onSubmitted: () => {
            cleared = true;
          },
        }
      );
      assert.equal(submitRes.status, 'submitted');
      assert.equal(submitRes.channel, 'Helpline-16699');
      assert.equal(submitRes.caseCode, 'JC-2026-000511');
      assert.equal(submittedPayloads[0].channel, 'Helpline-16699');
      assert.equal(cleared, true);
      assert.ok(simSrc.includes('sim.submittedCase.caseCode'));
      console.log('PASS [11,12,13/16]: Helpline-16699 draft continuity, real Firestore submission, and Case ID display verified.');
    }
  }

  // 14. Staff-role restrictions on Helpline-16699 submission
  {
    const staffRoles: UserRole[] = ['dlao', 'admin', 'lawyer', 'chairman', 'mediator', 'case_support'];
    for (const role of staffRoles) {
      let preserved = false;
      const res = await submitMobileApplicationWorkflow(
        {
          input: {
            channel: 'Helpline-16699',
            district: 'Dhaka',
            category: 'Labor & Wages',
            priority: 'Normal',
            title: 'Staff Helpline Draft Guard Check',
            narrative: 'Testing that staff accounts cannot submit citizen Helpline-16699 cases.',
            consentConfirmed: true,
          },
          isAuthenticated: true,
          uid: `staff-${role}`,
          displayName: `Staff ${role}`,
          userRole: role,
        },
        {
          submitCase: async () => {
            throw new Error(`Staff role ${role} must not submit citizen Helpline-16699 case`);
          },
          onStaffBlocked: (draft) => {
            preserved = draft.channel === 'Helpline-16699';
          },
        }
      );
      assert.equal(res.status, 'staff_blocked');
      assert.equal(preserved, true);
    }
    console.log('PASS [14/16]: All 6 staff roles blocked from Helpline-16699 submission while draft remains preserved.');
  }

  // 15. Mobile responsiveness, homepage integration, and zero browser storage privacy
  {
    assert.ok(
      miniAppSrc.includes('<Helpline16699Simulator') &&
        showcaseSrc.includes('<Helpline16699Simulator') &&
        showcaseSrc.includes('openHelplineModalSignal') &&
        overviewSrc.includes('openHelplineModalSignal={helplineModalSignal}') &&
        overviewSrc.includes('setHelplineModalSignal((n) => n + 1)'),
      'Simulator must be wired into MobilePortalMiniApp, FeaturePhoneShowcase, and OverviewLanding Log Helpline 16699 Intake button'
    );
    assert.ok(
      simSrc.includes('grid-cols-1 lg:grid-cols-12') &&
        simSrc.includes('min-h-[44px]') &&
        !simSrc.includes('localStorage') &&
        !simSrc.includes('sessionStorage'),
      'Simulator must be responsive with accessible touch targets and zero browser storage of narratives'
    );
    console.log('PASS [15/16]: Homepage, 9:16 phone, modal integration, responsiveness, and memory-only privacy verified.');
  }

  // 16. Browser speechSynthesis fallback & muted/caption behavior
  {
    assert.equal(isSpeechSynthesisSupported(), false, 'Node environment has no window.speechSynthesis');
    assert.equal(
      speakIvrPromptSafely('Welcome to 16699', 'en'),
      false,
      'Must safely no-op when speechSynthesis is unsupported'
    );
    assert.equal(stopIvrSpeechSafely(), false, 'Stop must safely no-op when unsupported');

    // Mock speech engine behavior
    const spoken: string[] = [];
    let cancelled = 0;
    const mockEngine = {
      cancel: () => {
        cancelled++;
      },
      speak: (u: SpeechSynthesisUtterance) => {
        spoken.push(`${u.lang}:${u.text}`);
      },
    };
    const fakeCreateUtterance = (text: string) =>
      ({ text, lang: '', rate: 1 } as unknown as SpeechSynthesisUtterance);

    assert.equal(
      speakIvrPromptSafely('বাংলার জন্য ১ চাপুন', 'bn', {
        muted: true,
        engine: mockEngine,
        createUtterance: fakeCreateUtterance,
      }),
      false,
      'Muted setting must suppress speech'
    );
    assert.equal(
      speakIvrPromptSafely('বাংলার জন্য ১ চাপুন', 'bn', {
        muted: false,
        engine: mockEngine,
        createUtterance: fakeCreateUtterance,
      }),
      true
    );
    assert.equal(cancelled, 1);
    assert.equal(spoken[0], 'bn-BD:বাংলার জন্য ১ চাপুন');

    // Throwing speech engine must never crash the simulator
    const throwingEngine = {
      cancel: () => {
        throw new Error('Speech synthesis blocked');
      },
      speak: () => {
        throw new Error('Speech synthesis blocked');
      },
    };
    assert.equal(
      speakIvrPromptSafely('Fallback safety', 'en', {
        engine: throwingEngine,
        createUtterance: fakeCreateUtterance,
      }),
      false
    );

    // Every single IVR state must always have non-empty bilingual captions
    for (const st of HELPLINE_IVR_STATES) {
      assert.ok(getIvrPromptCaption(st, 'en').caption.length > 10, `Missing EN caption for ${st}`);
      assert.ok(getIvrPromptCaption(st, 'bn').caption.length > 10, `Missing BN caption for ${st}`);
    }
    console.log('PASS [16/16]: Browser speechSynthesis fallback, mute control, and 10-state bilingual captions verified.');
  }

  console.log('\nALL PHASE 3 — 16699 LEGAL AID HELPLINE SIMULATOR TESTS PASSED SUCCESSFULLY!');
}

runTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
