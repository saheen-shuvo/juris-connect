import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createApiApp } from './server/apiApp.ts';
import { buildSilentWavBase64, verifyCitationsInResponse } from './server/evalRunner.ts';
import { verifyCaseAccessForCaller, type AuthorizedCaseContext, type VerifiedFirebaseCaller } from './server/firebaseAuth.ts';
import type { GeminiClientLike } from './server/geminiService.ts';
import { PUBLIC_IP_RATE_LIMIT_TIERS, SlidingWindowRateLimiter } from './server/rateLimit.ts';
import {
  buildApplicationDraftFromHelpline,
  buildMobileWebApplicationDraft,
  buildRestoredCitizenPortalState,
  closeAuthModalAction,
  completeAuthAction,
  createInitialContinuityState,
  discardDraftAction,
  failAuthAction,
  markDraftSubmittedAction,
  signOutContinuityAction,
  startDraftApplicationAction,
  submitMobileApplicationWorkflow,
  switchToCitizenAccountAction,
} from './src/lib/draftContinuity.ts';
import {
  applyIvrKeypadOrKeyboardKey,
  buildHelplineHandoffDraft,
  createInitialIvrContext,
  selectServiceMenuOption,
} from './src/lib/helplineIvr.ts';
import { canSubmitCitizenDraft, getDefaultTabForRole } from './src/lib/permissions.ts';
import type { PublicHelplineAssistResult, UserRole, VoiceIntakeResult } from './src/types/legalbd.ts';

console.log('Starting JurisConnect Phase 4 — End-to-End Integration, QA & Security Audit Tests...\n');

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

function buildMockVerifiedCaller(overrides: Partial<VerifiedFirebaseCaller> = {}): VerifiedFirebaseCaller {
  return {
    ok: true,
    uid: 'citizen_uid_001',
    email: 'citizen@example.com',
    emailVerified: true,
    role: 'citizen',
    district: 'Dhaka',
    displayName: 'Amena Begum',
    idToken: 'mock-valid-id-token',
    ...overrides,
  };
}

async function runTests() {
  // =========================================================================
  // JOURNEY A — Guest Web Application (Mobile Portal -> Auth -> Restore -> Submit -> Track)
  // =========================================================================
  {
    const guestWebDraft = buildMobileWebApplicationDraft({
      channel: 'Web',
      district: 'Khulna',
      category: 'Labor & Wages',
      priority: 'High',
      title: 'Withheld Factory Severance & Overtime',
      narrative:
        'My employer dismissed me without notice and withheld four months of earned wages in Khulna.',
    });
    assert.ok(guestWebDraft);

    let authPromptCount = 0;
    const preAuthOutcome = await submitMobileApplicationWorkflow(
      {
        input: {
          channel: 'Web',
          district: 'Khulna',
          category: 'Labor & Wages',
          priority: 'High',
          title: guestWebDraft.title!,
          narrative: guestWebDraft.narrative!,
          consentConfirmed: true,
        },
        isAuthenticated: false,
      },
      {
        submitCase: async () => {
          throw new Error('Guest submit must never touch Firestore');
        },
        onAuthRequired: () => {
          authPromptCount++;
        },
      }
    );
    assert.equal(preAuthOutcome.status, 'auth_required');
    assert.equal(authPromptCount, 1);

    // Preserve across auth error & modal dismissal, then restore upon citizen login
    let flow = createInitialContinuityState();
    flow = startDraftApplicationAction(flow, preAuthOutcome.draft);
    flow = failAuthAction(flow);
    assert.equal(flow.draft?.title, 'Withheld Factory Severance & Overtime');
    flow = closeAuthModalAction(flow);
    assert.equal(flow.draft?.channel, 'Web');

    flow = startDraftApplicationAction(flow, undefined);
    flow = completeAuthAction(flow, 'citizen');
    assert.equal(flow.activeTab, 'citizen');

    const restored = buildRestoredCitizenPortalState(flow.draft, {
      isUdcMode: false,
      defaultDistrict: 'Dhaka',
    });
    assert.equal(restored.channel, 'Web');
    assert.equal(restored.district, 'Khulna');
    assert.equal(restored.category, 'Labor & Wages');
    assert.equal(restored.hasRestoredDraft, true);

    // Submit real application and verify sequential Unified Case ID + tracking visibility
    const inMemoryCases = new Map<string, AuthorizedCaseContext>();
    const submitRes = await submitMobileApplicationWorkflow(
      {
        input: {
          channel: restored.channel,
          district: restored.district,
          category: restored.category,
          priority: restored.priority,
          title: restored.title,
          narrative: restored.summary,
          consentConfirmed: true,
        },
        isAuthenticated: true,
        uid: 'citizen_khulna_1',
        displayName: 'Taslima Akter',
        userRole: 'citizen',
      },
      {
        submitCase: async (payload) => {
          const caseCode = 'JC-2026-000701';
          inMemoryCases.set(caseCode, {
            id: 'case_doc_701',
            caseCode,
            applicantUid: payload.applicantUid,
            district: payload.district,
            category: payload.category,
            status: 'Submitted',
            priority: payload.priority,
            summary: payload.summary,
            attachedDocCount: 0,
            title: payload.title,
          });
          return { id: 'case_doc_701', caseCode };
        },
        onSubmitted: () => {
          flow = markDraftSubmittedAction(flow);
        },
      }
    );

    assert.equal(submitRes.status, 'submitted');
    if (submitRes.status === 'submitted') {
      assert.equal(submitRes.caseCode, 'JC-2026-000701');
      const tracked = inMemoryCases.get(submitRes.caseCode);
      assert.ok(tracked);
      const ownerAccess = verifyCaseAccessForCaller(
        buildMockVerifiedCaller({ uid: 'citizen_khulna_1', district: 'Khulna' }),
        tracked
      );
      assert.equal(ownerAccess.ok, true);
    }
    assert.equal(flow.draft, null);
    console.log('PASS [Journey A]: Guest mobile Web flow -> Auth -> Draft restore -> Submission -> Tracked Case ID.');
  }

  // =========================================================================
  // JOURNEY B — Guest 16699 Helpline (Dial -> Bangla -> IVR -> AI -> Draft -> Submit)
  // =========================================================================
  {
    let ctx = createInitialIvrContext('en');
    ctx = applyIvrKeypadOrKeyboardKey(ctx, 'CALL').next;
    assert.equal(ctx.state, 'Dialing');
    ctx = { ...ctx, state: 'Connected' };
    ctx = applyIvrKeypadOrKeyboardKey(ctx, 'OK').next;
    assert.equal(ctx.state, 'LanguageSelection');
    ctx = applyIvrKeypadOrKeyboardKey(ctx, '1').next; // Bangla
    assert.equal(ctx.language, 'bn');
    assert.equal(ctx.state, 'ServiceMenu');
    const selected = selectServiceMenuOption(ctx, '1'); // Family & Maintenance
    assert.ok(selected);
    ctx = selected;
    assert.equal(ctx.state, 'IssueIntake');

    const bnNarrative =
      'স্বামী গত ছয় মাস ধরে কোনো ভরণপোষণ দিচ্ছেন না এবং আমাকে ও সন্তানকে বাড়ি থেকে বের করে দিয়েছেন।';
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            category: 'Family & Maintenance',
            priority: 'High',
            riskLevel: 'Elevated',
            suggestedTitle: 'ভরণপোষণ ও পারিবারিক সহায়তা — রাজশাহী',
            guidanceSummary:
              'পারিবারিক আদালত আইন, ২০২৩ (Section 5, Section 14) এবং আইনগত সহায়তা প্রদান আইন, ২০০০ অনুযায়ী আপনি রাজশাহী জেলা লিগাল এইড অফিসে সহায়তা চাইতে পারেন।',
            immediateNextSteps: [
              'জাতীয় পরিচয়পত্র এবং কাবিননামার কপি সংগ্রহ করুন।',
              'ডিএলএও কর্মকর্তার মানবিক যাচাইয়ের জন্য আবেদন জমা দিন।',
            ],
            recommendedDocuments: ['National ID (NID)', 'Nikahnama / Marriage Certificate'],
            safetyAndAccessibilityConcerns: ['Dependent child support'],
            followUpQuestions: ['কাবিননামার রেজিস্ট্রেশন নম্বর আপনার কাছে আছে কি?'],
            eligibilityNote:
              'আইনগত সহায়তা প্রদান আইন, ২০০০ অনুযায়ী অনুমোদিত ডিএলএও কর্মকর্তা চূড়ান্ত যোগ্যতা নির্ধারণ করেন।',
            uncertaintyNote:
              'এটি কেবল প্রাথমিক নির্দেশনা; চূড়ান্ত সিদ্ধান্ত মানবিক ডিএলএও কর্মকর্তার ওপর নির্ভরশীল।',
            recommendedAction: 'Rajshahi DLAO preliminary family screening',
            incidentDate: 'Past 6 months',
            incidentLocation: 'Rajshahi',
            assistanceRequested: 'Monthly family maintenance',
            relevantParties: ['Applicant spouse', 'Respondent husband'],
            missingInformation: ['Marriage registration details'],
            extractedFacts: {
              names: [],
              dates: ['Past 6 months'],
              locations: ['Rajshahi'],
              amounts: [],
              keyFacts: ['Husband withheld maintenance for 6 months.'],
            },
          }),
        }),
      },
    };

    let guidance!: PublicHelplineAssistResult;
    await withTestServer(
      () =>
        createApiApp({
          getAiClient: () => mockAi,
          rateLimiter: new SlidingWindowRateLimiter(),
        }),
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '203.0.113.210',
          },
          body: JSON.stringify({
            narrative: bnNarrative,
            district: 'Rajshahi',
            category: 'Family & Maintenance',
            channel: 'Helpline-16699',
            language: 'bn',
            ivrTopic: ctx.ivrTopic,
          }),
        });
        assert.equal(res.status, 200);
        guidance = (await res.json()) as PublicHelplineAssistResult;
      }
    );

    assert.equal(guidance.isAiDecision, false);
    assert.equal(guidance.needsHumanReview, true);
    assert.equal(guidance.grounded, true);
    assert.ok(guidance.citations.length >= 1);
    assert.ok(guidance.uncertaintyNote.length > 5);

    const helplineDraft = buildHelplineHandoffDraft({
      district: 'Rajshahi',
      category: ctx.category,
      title: guidance.suggestedTitle,
      narrative: bnNarrative,
      guidance,
    });
    assert.ok(helplineDraft);
    assert.equal(helplineDraft.channel, 'Helpline-16699');

    let flow = startDraftApplicationAction(createInitialContinuityState(), helplineDraft);
    flow = completeAuthAction(flow, 'citizen');
    const restored = buildRestoredCitizenPortalState(flow.draft, {
      isUdcMode: false,
      defaultDistrict: 'Dhaka',
    });
    assert.equal(restored.channel, 'Helpline-16699');
    assert.equal(restored.district, 'Rajshahi');

    const submitted = await submitMobileApplicationWorkflow(
      {
        input: {
          channel: 'Helpline-16699',
          district: restored.district,
          category: restored.category,
          priority: restored.priority,
          title: restored.title,
          narrative: restored.summary,
          consentConfirmed: true,
          aiAnalysis: helplineDraft.aiAnalysis,
          helplineGuidance: helplineDraft.helplineGuidance,
        },
        isAuthenticated: true,
        uid: 'citizen_rajshahi_2',
        displayName: 'Salma Khatun',
        userRole: 'citizen',
      },
      {
        submitCase: async (payload) => {
          assert.equal(payload.channel, 'Helpline-16699');
          return { id: 'case_doc_702', caseCode: 'JC-2026-000702' };
        },
      }
    );
    assert.equal(submitted.status, 'submitted');
    if (submitted.status === 'submitted') {
      assert.equal(submitted.caseCode, 'JC-2026-000702');
      assert.equal(submitted.channel, 'Helpline-16699');
    }
    console.log('PASS [Journey B]: Guest 16699 IVR (Bangla) -> Public AI -> Grounded cites -> Submit Case ID.');
  }

  // =========================================================================
  // JOURNEY C — VoiceBridge Audio Intake (Auth Gate, Silence Guard, Dialect Review, Retry)
  // =========================================================================
  {
    const limiter = new SlidingWindowRateLimiter();
    let voiceAiMode: 'chakma_forced_high' | 'upstream_leak_error' = 'chakma_forced_high';
    let geminiVoiceCalls = 0;

    const mockVoiceAi: GeminiClientLike = {
      models: {
        generateContent: async () => {
          geminiVoiceCalls++;
          if (voiceAiMode === 'upstream_leak_error') {
            throw new Error('Network failure with key AIzaSySecretKey999 on models/gemini-4-hydrogen');
          }
          return {
            text: JSON.stringify({
              transcript: 'আমাদের জমির সীমানা দখল করেছে',
              normalizedStatement: 'Neighbor encroached upon ancestral hill land boundary.',
              detectedLanguage: 'Chakma (চাকমা)',
              confidence: 'High', // Backend validation MUST downgrade regional/indigenous dialect & require human review
              needsHumanReview: false,
              limitationNote: '',
            }),
          };
        },
      },
    };

    // Unauthenticated gate returns 401
    await withTestServer(
      () =>
        createApiApp({
          getAiClient: () => mockVoiceAi,
          rateLimiter: limiter,
          verifyUser: async () => ({
            ok: false,
            status: 401,
            error: 'Missing Firebase Authentication token.',
          }),
        }),
      async (baseUrl) => {
        const unauthRes = await fetch(`${baseUrl}/api/ai/voice-intake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: 'audio/wav',
            base64Data: buildSilentWavBase64(),
          }),
        });
        assert.equal(unauthRes.status, 401);
      }
    );

    // Authenticated VoiceBridge checks
    await withTestServer(
      () =>
        createApiApp({
          getAiClient: () => mockVoiceAi,
          rateLimiter: limiter,
          verifyUser: async () => buildMockVerifiedCaller({ uid: 'voice_citizen_1' }),
        }),
      async (baseUrl) => {
        // Invalid MIME rejected cleanly
        const badMime = await fetch(`${baseUrl}/api/ai/voice-intake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: 'application/x-msdownload',
            base64Data: 'A'.repeat(200),
          }),
        });
        assert.equal(badMime.status, 400);

        // Oversized inline audio rejected with 413 before Gemini
        const huge = await fetch(`${baseUrl}/api/ai/voice-intake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: 'audio/webm',
            base64Data: 'A'.repeat(6_200_100),
          }),
        });
        assert.equal(huge.status, 413);
        assert.equal(geminiVoiceCalls, 0);

        // Silent WAV anti-hallucination guard short-circuits before Gemini
        const silentRes = await fetch(`${baseUrl}/api/ai/voice-intake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: 'audio/wav',
            base64Data: buildSilentWavBase64(),
            dialectHint: 'Standard Bangla (বাংলা)',
            language: 'bn',
          }),
        });
        assert.equal(silentRes.status, 200);
        const silentJson = (await silentRes.json()) as VoiceIntakeResult;
        assert.equal(silentJson.transcript, '[no speech detected]');
        assert.equal(silentJson.normalizedStatement, '');
        assert.equal(silentJson.confidence, 'Low / Uncertain');
        assert.equal(silentJson.needsHumanReview, true);
        assert.equal(geminiVoiceCalls, 0, 'Silent audio must not trigger Gemini call');

        // Indigenous dialect safeguard: forces human review and downgrades unsafe "High" claim
        const noisyWav = Buffer.alloc(44 + 3200);
        noisyWav.write('RIFF', 0);
        noisyWav.writeUInt32LE(36 + 3200, 4);
        noisyWav.write('WAVE', 8);
        noisyWav.write('fmt ', 12);
        noisyWav.writeUInt32LE(16, 16);
        noisyWav.writeUInt16LE(1, 20);
        noisyWav.writeUInt16LE(1, 22);
        noisyWav.writeUInt32LE(16000, 24);
        noisyWav.writeUInt32LE(32000, 28);
        noisyWav.writeUInt16LE(2, 32);
        noisyWav.writeUInt16LE(16, 34);
        noisyWav.write('data', 36);
        noisyWav.writeUInt32LE(3200, 40);
        for (let i = 44; i < noisyWav.length; i += 2) {
          noisyWav.writeInt16LE(5000, i);
        }

        voiceAiMode = 'chakma_forced_high';
        const dialectRes = await fetch(`${baseUrl}/api/ai/voice-intake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: 'audio/wav',
            base64Data: noisyWav.toString('base64'),
            dialectHint: 'Chakma (চাকমা)',
            language: 'en',
          }),
        });
        assert.equal(dialectRes.status, 200);
        const dialectJson = (await dialectRes.json()) as VoiceIntakeResult;
        assert.equal(dialectJson.needsHumanReview, true);
        assert.notEqual(dialectJson.confidence, 'High');
        assert.ok(dialectJson.limitationNote.length > 10);

        // Upstream AI failure scrubs secret keys and model identifiers cleanly
        voiceAiMode = 'upstream_leak_error';
        const errRes = await fetch(`${baseUrl}/api/ai/voice-intake`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mimeType: 'audio/wav',
            base64Data: noisyWav.toString('base64'),
            dialectHint: 'Auto-detect',
            language: 'en',
          }),
        });
        assert.ok(errRes.status >= 500);
        const errText = await errRes.text();
        assert.equal(errText.includes('AIzaSySecretKey999'), false);
        assert.equal(errText.includes('gemini-4-hydrogen'), false);
      }
    );
    console.log('PASS [Journey C]: VoiceBridge auth gate, silence guard, dialect review & secret scrubbing verified.');
  }

  // =========================================================================
  // JOURNEY D — Case Tracking Privacy & Cross-User / Cross-District Isolation
  // =========================================================================
  {
    const dhakaCitizenCase: AuthorizedCaseContext = {
      id: 'case_dhaka_priv_1',
      caseCode: 'JC-2026-000888',
      applicantUid: 'citizen_owner_a',
      district: 'Dhaka',
      category: 'Family & Maintenance',
      status: 'Under Review',
      priority: 'High',
      summary: 'Confidential family maintenance case.',
      attachedDocCount: 1,
      title: 'Private Maintenance Claim',
    };

    const ownerCaller = buildMockVerifiedCaller({ uid: 'citizen_owner_a', role: 'citizen', district: 'Dhaka' });
    const otherCitizenCaller = buildMockVerifiedCaller({ uid: 'citizen_other_b', role: 'citizen', district: 'Dhaka' });
    const sylhetDlaoCaller = buildMockVerifiedCaller({ uid: 'dlao_sylhet', role: 'dlao', district: 'Sylhet' });
    const dhakaDlaoCaller = buildMockVerifiedCaller({ uid: 'dlao_dhaka', role: 'dlao', district: 'Dhaka' });

    assert.equal(verifyCaseAccessForCaller(ownerCaller, dhakaCitizenCase).ok, true);
    assert.equal(verifyCaseAccessForCaller(otherCitizenCaller, dhakaCitizenCase).ok, false);
    assert.equal(verifyCaseAccessForCaller(sylhetDlaoCaller, dhakaCitizenCase).ok, false);
    assert.equal(verifyCaseAccessForCaller(dhakaDlaoCaller, dhakaCitizenCase).ok, true);

    const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
    assert.match(rulesText, /match \/cases\/\{caseId\}/);
    assert.match(rulesText, /allow get: if isSignedIn\(\) && isValidId\(caseId\)/);
    assert.match(rulesText, /existing\(\)\.applicantUid == request\.auth\.uid/);

    const storageRulesText = fs.readFileSync(path.resolve('storage.rules'), 'utf8');
    assert.match(storageRulesText, /allow list: if false;/);
    assert.match(storageRulesText, /allow update, delete: if false;/);
    console.log('PASS [Journey D]: Case tracking ownership, district isolation, and Firestore/Storage privacy rules verified.');
  }

  // =========================================================================
  // JOURNEY E — Staff Restrictions Across All 6 Non-Citizen Roles
  // =========================================================================
  {
    const staffRoles: Array<{ role: UserRole; expectedTab: 'dlao' | 'supervisory' | 'mediation' }> = [
      { role: 'dlao', expectedTab: 'dlao' },
      { role: 'admin', expectedTab: 'supervisory' },
      { role: 'lawyer', expectedTab: 'dlao' },
      { role: 'chairman', expectedTab: 'supervisory' },
      { role: 'mediator', expectedTab: 'mediation' },
      { role: 'case_support', expectedTab: 'dlao' },
    ];

    const pendingHelplineDraft = buildHelplineHandoffDraft({
      district: 'Sylhet',
      category: 'Land & Property',
      title: 'Khatian Boundary Trespass',
      narrative: 'Neighbor encroached onto inherited family homestead path in Sylhet.',
    });
    assert.ok(pendingHelplineDraft);

    for (const { role, expectedTab } of staffRoles) {
      assert.equal(canSubmitCitizenDraft(role), false);
      assert.equal(getDefaultTabForRole(role), expectedTab);

      let flow = startDraftApplicationAction(createInitialContinuityState(), pendingHelplineDraft);
      flow = completeAuthAction(flow, role);
      assert.equal(flow.activeTab, expectedTab);
      assert.notEqual(flow.activeTab, 'citizen');
      assert.equal(flow.roleMismatchNotice, true);
      assert.equal(flow.draft?.narrative, pendingHelplineDraft.narrative);

      const blockedSubmit = await submitMobileApplicationWorkflow(
        {
          input: {
            channel: 'Helpline-16699',
            district: 'Sylhet',
            category: 'Land & Property',
            priority: 'Normal',
            title: pendingHelplineDraft.title!,
            narrative: pendingHelplineDraft.narrative!,
            consentConfirmed: true,
          },
          isAuthenticated: true,
          uid: `uid-${role}`,
          displayName: `Staff ${role}`,
          userRole: role,
        },
        {
          submitCase: async () => {
            throw new Error(`Role ${role} must NEVER invoke submitLegalCase`);
          },
        }
      );
      assert.equal(blockedSubmit.status, 'staff_blocked');

      // Staff switches to citizen account -> draft resumes cleanly
      let switched = switchToCitizenAccountAction(flow);
      switched = completeAuthAction(switched, 'citizen');
      assert.equal(switched.activeTab, 'citizen');
      assert.equal(switched.roleMismatchNotice, false);
      assert.equal(switched.draft?.channel, 'Helpline-16699');

      // Staff signs out without switching -> draft still preserved until explicit discard
      const signedOut = signOutContinuityAction(flow);
      assert.equal(signedOut.draft?.title, 'Khatian Boundary Trespass');
      const discarded = discardDraftAction(flow);
      assert.equal(discarded.draft, null);
      assert.equal(discarded.roleMismatchNotice, false);
    }
    console.log('PASS [Journey E]: All 6 staff roles retain dashboard routing, block citizen submit, and preserve draft.');
  }

  // =========================================================================
  // PUBLIC ENDPOINT HARDENING, CITATION CHECKER & PHASE 4 FIX VERIFICATIONS
  // =========================================================================
  {
    // Verify non-canonical district is normalized safely to 'Dhaka' before prompt construction
    let observedPrompt = '';
    const limiter = new SlidingWindowRateLimiter();
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          observedPrompt = String(params.contents || '');
          return {
            text: JSON.stringify({
              category: 'Consumer & Civil',
              priority: 'Normal',
              riskLevel: 'Low',
              suggestedTitle: 'Civil Contract Query',
              guidanceSummary: 'Consult your District Legal Aid Office via 16699.',
              immediateNextSteps: ['Consult DLAO officer'],
              recommendedDocuments: ['National ID (NID)'],
              safetyAndAccessibilityConcerns: [],
              followUpQuestions: [],
              eligibilityNote: 'DLAO verifies eligibility under Legal Aid Services Act, 2000.',
              uncertaintyNote: 'Preliminary advisory note only.',
              recommendedAction: 'Consult DLAO',
              incidentDate: 'Not specified',
              incidentLocation: 'Not specified',
              assistanceRequested: 'General guidance',
              relevantParties: [],
              missingInformation: [],
              extractedFacts: { names: [], dates: [], locations: [], amounts: [], keyFacts: [] },
            }),
          };
        },
      },
    };

    await withTestServer(
      () => createApiApp({ getAiClient: () => mockAi, rateLimiter: limiter }),
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '198.51.100.77',
          },
          body: JSON.stringify({
            narrative: 'Need civil guidance about an unfulfilled local purchase receipt.',
            district: 'NotARealDistrict<script>',
          }),
        });
        assert.equal(res.status, 200);
        assert.equal(observedPrompt.includes('NotARealDistrict'), false);
        assert.match(observedPrompt, /District:\s*Dhaka/);

        // Exhaust IP bucket to confirm limit enforcement
        for (let i = 1; i < PUBLIC_IP_RATE_LIMIT_TIERS.publicHelpline.maxPerIp; i++) {
          await fetch(`${baseUrl}/api/public/helpline-assist`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
            body: JSON.stringify({
              narrative: 'Need civil guidance about an unfulfilled local purchase receipt.',
            }),
          });
        }
        const throttled = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.77' },
          body: JSON.stringify({
            narrative: 'Need civil guidance about an unfulfilled local purchase receipt.',
          }),
        });
        assert.equal(throttled.status, 429);
        assert.ok(throttled.headers.get('retry-after'));
      }
    );

    // Verify citation checker flags fabricated DLR/BLD citations
    const audit = verifyCitationsInResponse(
      'See 42 DLR 188 and Section 404 of the Imaginary Act, 2022.',
      []
    );
    assert.equal(audit.verified, false);
    assert.ok(audit.ungroundedReferences.length >= 2);

    // Static verification of Phase 4 UI, privacy, cleanup, and accessibility fixes
    const filesToAudit = [
      'src/App.tsx',
      'src/components/AuthModal.tsx',
      'src/components/FeaturePhoneShowcase.tsx',
      'src/components/Helpline16699Simulator.tsx',
      'src/components/MobilePortalMiniApp.tsx',
      'src/components/VoiceBridgePanel.tsx',
      'src/lib/draftContinuity.ts',
    ];
    for (const rel of filesToAudit) {
      const content = fs.readFileSync(path.resolve(rel), 'utf8');
      assert.equal(
        /\b(?:window\.)?(?:localStorage|sessionStorage)\s*[.\[]/.test(content),
        false,
        `${rel} must never store legal narratives or drafts in browser storage`
      );
      assert.equal(
        /GEMINI_API_KEY|AIzaSy/.test(content),
        false,
        `${rel} must never reference server secrets or API keys`
      );
    }

    const simSrc = fs.readFileSync(path.resolve('src/components/Helpline16699Simulator.tsx'), 'utf8');
    assert.equal(simSrc.includes('[isCompact, sim]'), false, 'Helpline16699Simulator keydown listener must not rebind on whole sim object');
    assert.match(simSrc, /flashTimerRef/);
    assert.match(simSrc, /prevInitialDraftRef/);
    assert.match(simSrc, /\[data-auth-modal="true"\]/);

    const showcaseSrc = fs.readFileSync(path.resolve('src/components/FeaturePhoneShowcase.tsx'), 'utf8');
    assert.match(showcaseSrc, /stopIvrSpeechSafely\(\)/);
    assert.match(showcaseSrc, /role="dialog"/);
    assert.match(showcaseSrc, /aria-modal="true"/);
    assert.match(showcaseSrc, /Escape/);
    assert.match(showcaseSrc, /flashTimerRef/);

    const miniAppSrc = fs.readFileSync(path.resolve('src/components/MobilePortalMiniApp.tsx'), 'utf8');
    assert.match(miniAppSrc, /prevInitialDraftRef/);
    assert.match(miniAppSrc, /VoiceBridge audio:/);
    assert.match(miniAppSrc, /aria-label=\{isBn \? 'মামলার কোড \(Case ID\)' : 'Unified Case ID to track'\}/);

    const voiceSrc = fs.readFileSync(path.resolve('src/components/VoiceBridgePanel.tsx'), 'utf8');
    assert.match(voiceSrc, /if \(!isMountedRef\.current\) return;/);

    const authSrc = fs.readFileSync(path.resolve('src/components/AuthModal.tsx'), 'utf8');
    assert.match(authSrc, /data-auth-modal="true"/);
    assert.match(authSrc, /e\.key === 'Escape'/);

    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    assert.match(appSrc, /aria-label="Close account drawer"/);

    console.log('PASS [Audit Hardening]: District canonicalization, IP throttling, citation checks & Phase 4 fixes verified.');
  }

  console.log('\nALL PHASE 4 END-TO-END QA & SECURITY AUDIT TESTS PASSED SUCCESSFULLY!');
}

runTests().catch((err) => {
  console.error('\nPHASE 4 AUDIT TEST FAILED:', err);
  process.exit(1);
});
