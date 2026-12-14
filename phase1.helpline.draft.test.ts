import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createApiApp } from './server/apiApp.ts';
import { PUBLIC_IP_RATE_LIMIT_TIERS, SlidingWindowRateLimiter } from './server/rateLimit.ts';
import {
  buildApplicationDraftFromHelpline,
  buildRestoredCitizenPortalState,
  closeAuthModalAction,
  completeAuthAction,
  createInitialContinuityState,
  discardDraftAction,
  failAuthAction,
  markDraftSubmittedAction,
  normalizeApplicationDraft,
  signOutContinuityAction,
  startDraftApplicationAction,
  switchToCitizenAccountAction,
} from './src/lib/draftContinuity.ts';
import { canSubmitCitizenDraft, getDefaultTabForRole } from './src/lib/permissions.ts';
import type { GeminiClientLike } from './server/geminiService.ts';
import type { PublicHelplineAssistResult, UserRole } from './src/types/legalbd.ts';

console.log('Starting JurisConnect Phase 1 Helpline & Draft Continuity Tests...\n');

function validMockHelplineJson(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    category: 'Family & Maintenance',
    priority: 'High',
    riskLevel: 'Elevated',
    suggestedTitle: 'Unpaid Maintenance & Eviction Support — Rajshahi',
    guidanceSummary:
      'Based on your unverified account, you may seek pre-litigation mediation or file for family maintenance under the Family Courts Act, 2023 (Section 5, Section 14) with assistance from the Rajshahi District Legal Aid Office.',
    immediateNextSteps: [
      'Contact the Rajshahi District Legal Aid Office (DLAO) or dial 16699 to verify legal aid eligibility.',
      'Gather your Nikahnama (marriage registration), NID copy, and any witness or income details.',
      'Wait for human DLAO verification before relying on formal court remedies.',
    ],
    recommendedDocuments: ['National ID (NID)', 'Nikahnama / Marriage Certificate', 'Union Parishad Residence Proof'],
    safetyAndAccessibilityConcerns: ['Dependent child support and risk of household eviction'],
    followUpQuestions: ['Do you have a copy of your Nikahnama or marriage registrar details?'],
    eligibilityNote:
      'Under the Legal Aid Services Act, 2000 (Section 2, Section 7), an authorized DLAO officer verifies financial insolvency and eligibility.',
    uncertaintyNote:
      'Guidance reflects your unverified helpline narrative only; an authorized human DLAO officer makes all final legal aid decisions.',
    recommendedAction: 'Schedule human DLAO intake and verify Nikahnama records.',
    incidentDate: 'Past 6 months',
    incidentLocation: 'Bagha, Rajshahi',
    assistanceRequested: 'Monthly family maintenance and protection from eviction',
    relevantParties: ['Applicant spouse', 'Respondent husband'],
    missingInformation: ['Exact date of marriage'],
    extractedFacts: {
      names: ['Karim Mia'],
      dates: ['8 months ago'],
      locations: ['Bagha, Rajshahi'],
      amounts: [],
      keyFacts: ['Spouse reportedly stopped providing maintenance for applicant and minor child.'],
    },
    ...overrides,
  });
}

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
  let dbOrAuthTouched = false;
  const throwingAdmin = () => {
    dbOrAuthTouched = true;
    throw new Error('Firestore/Auth Admin must NEVER be accessed by /api/public/helpline-assist');
  };

  // 1. Valid guest requests (Helpline-16699 & USSD-*16699#, en & bn) + Zero DB/Storage writes
  {
    const limiter = new SlidingWindowRateLimiter();
    let capturedPrompt = '';
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          capturedPrompt = String(params.contents || '');
          return { text: validMockHelplineJson() };
        },
      },
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      // Allow local test HTTP calls to 127.0.0.1 only; fail if Firestore or Storage REST endpoints are ever hit
      if (url.startsWith('http://127.0.0.1:')) {
        return originalFetch(input, init);
      }
      dbOrAuthTouched = true;
      throw new Error(`Unexpected external fetch call during public helpline request: ${url}`);
    }) as typeof fetch;

    try {
      await withTestServer(
        () =>
          createApiApp({
            getAiClient: () => mockAi,
            rateLimiter: limiter,
            getAdminFirestoreFn: throwingAdmin as never,
            getAdminAuthFn: throwingAdmin as never,
          }),
        async (baseUrl) => {
          const res1 = await originalFetch(`${baseUrl}/api/public/helpline-assist`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': '203.0.113.10',
            },
            body: JSON.stringify({
              narrative:
                'আমার স্বামী গত ৮ মাস ধরে ভরণপোষণ দিচ্ছেন না এবং আমাকে ও সন্তানকে বাড়ি থেকে বের করে দিয়েছেন।',
              title: 'Maintenance Support Request',
              district: 'rajshahi',
              category: 'Family & Maintenance',
              channel: 'Helpline-16699',
              language: 'bn',
              ivrTopic: 'family_maintenance',
            }),
          });
          assert.equal(res1.status, 200, 'Guest request without Firebase token must succeed');
          const data1 = (await res1.json()) as PublicHelplineAssistResult;

          assert.equal(data1.isAiDecision, false, 'Must explicitly mark output as NOT a final AI decision');
          assert.equal(data1.needsHumanReview, true, 'Must require human DLAO review');
          assert.equal(data1.channel, 'Helpline-16699');
          assert.equal(data1.language, 'bn');
          assert.equal(data1.grounded, true, 'Matching Bangladesh family law corpus entry should ground output');
          assert(data1.citations.length >= 1, 'Relevant BD_LEGAL_CORPUS citations must be included');
          assert.match(data1.advisoryLabel, /DLAO|জেলা লিগাল এইড/);
          assert.equal(data1.aiAnalysis.category, 'Family & Maintenance');
          assert.equal(data1.aiAnalysis.preservedStatement?.includes('ভরণপোষণ'), true);
          assert.match(capturedPrompt, /<untrusted_helpline_narrative>/);

          // Test USSD-*16699# channel in English
          const res2 = await originalFetch(`${baseUrl}/api/public/helpline-assist`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': '203.0.113.11',
            },
            body: JSON.stringify({
              narrative: 'My factory employer withheld three months of salary and terminated me without notice.',
              channel: 'USSD-*16699#',
              language: 'en',
            }),
          });
          assert.equal(res2.status, 200, 'Guest USSD-*16699# request must succeed');
          const data2 = (await res2.json()) as PublicHelplineAssistResult;
          assert.equal(data2.channel, 'USSD-*16699#');
          assert.equal(data2.isAiDecision, false);
          assert.equal(data2.grounded, true);
        }
      );
      assert.equal(dbOrAuthTouched, false, 'Public helpline endpoint must make zero Firestore/Auth/Storage calls');
    } finally {
      globalThis.fetch = originalFetch;
    }
    console.log('PASS: Valid guest Helpline-16699 & USSD-*16699# requests succeed with zero DB/Storage access.');
  }

  // 2. Invalid & Oversized Payload Validation
  {
    const limiter = new SlidingWindowRateLimiter();
    let aiCalled = false;
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async () => {
          aiCalled = true;
          return { text: validMockHelplineJson() };
        },
      },
    };

    await withTestServer(
      () => createApiApp({ getAiClient: () => mockAi, rateLimiter: limiter }),
      async (baseUrl) => {
        const cases: Array<{ name: string; body: unknown }> = [
          { name: 'missing narrative', body: { district: 'Dhaka' } },
          { name: 'short narrative (<10 chars)', body: { narrative: 'Help me' } },
          { name: 'oversized narrative (2501 chars)', body: { narrative: 'a'.repeat(2501) } },
          { name: 'non-string narrative', body: { narrative: { $gt: '' } } },
          { name: 'unexpected role/uid key', body: { narrative: 'Valid legal complaint description.', isAdmin: true } },
          { name: 'invalid channel', body: { narrative: 'Valid legal complaint description.', channel: 'Web' } },
          { name: 'invalid category', body: { narrative: 'Valid legal complaint description.', category: 'Tax Evasion' } },
          { name: 'invalid language', body: { narrative: 'Valid legal complaint description.', language: 'fr' } },
          { name: 'oversized title (>160)', body: { narrative: 'Valid legal complaint description.', title: 'x'.repeat(161) } },
        ];

        for (let idx = 0; idx < cases.length; idx++) {
          const tc = cases[idx];
          const res = await fetch(`${baseUrl}/api/public/helpline-assist`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': `198.51.100.${idx + 1}`,
            },
            body: JSON.stringify(tc.body),
          });
          assert.equal(res.status, 400, `Expected 400 for invalid case: ${tc.name}`);
        }
        assert.equal(aiCalled, false, 'Invalid payloads must be rejected before calling Gemini');
      }
    );
    console.log('PASS: Invalid, malformed, oversized (>2500 chars), and spoofed payloads rejected cleanly.');
  }

  // 3. Strict IP-Based Rate Limiting
  {
    const limiter = new SlidingWindowRateLimiter();
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async () => ({ text: validMockHelplineJson() }),
      },
    };

    await withTestServer(
      () => createApiApp({ getAiClient: () => mockAi, rateLimiter: limiter }),
      async (baseUrl) => {
        const limit = PUBLIC_IP_RATE_LIMIT_TIERS.publicHelpline.maxPerIp;
        for (let i = 0; i < limit; i++) {
          const res = await fetch(`${baseUrl}/api/public/helpline-assist`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Forwarded-For': '192.0.2.50',
            },
            body: JSON.stringify({
              narrative: 'Need guidance on unpaid wages and unlawful dismissal from factory.',
            }),
          });
          assert.equal(res.status, 200, `Request ${i + 1} within IP limit should pass`);
        }

        const blocked = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '192.0.2.50',
          },
          body: JSON.stringify({
            narrative: 'Need guidance on unpaid wages and unlawful dismissal from factory.',
          }),
        });
        assert.equal(blocked.status, 429, 'Exceeding IP limit must return HTTP 429');
        const blockedJson = (await blocked.json()) as { code?: string; scope?: string; retryAfterSeconds?: number };
        assert.equal(blockedJson.code, 'RATE_LIMIT_EXCEEDED');
        assert.equal(blockedJson.scope, 'ip');
        assert(Number(blockedJson.retryAfterSeconds) >= 1, '429 response must include retryAfterSeconds');
        assert(blocked.headers.get('retry-after'), '429 response must set Retry-After header');

        // Different IP remains unaffected
        const otherIp = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '192.0.2.99',
          },
          body: JSON.stringify({
            narrative: 'Need guidance on unpaid wages and unlawful dismissal from factory.',
          }),
        });
        assert.equal(otherIp.status, 200, 'Different IP address must have independent rate limit bucket');
      }
    );
    console.log('PASS: Strict IP-based rate limiting enforces 429 + Retry-After per client IP.');
  }

  // 4. Legal Corpus Grounding & Uncertainty / Hallucination Guardrails
  {
    const limiter = new SlidingWindowRateLimiter();
    let mode: 'out_of_corpus' | 'hallucinated_cite' = 'out_of_corpus';
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async () => {
          if (mode === 'out_of_corpus') {
            return {
              text: validMockHelplineJson({
                category: 'Consumer & Civil',
                priority: 'Normal',
                guidanceSummary:
                  'Verified statutory coverage for deep-sea orbital salvage agreements is unavailable in the current JurisConnect legal corpus. Please consult a human District Legal Aid Officer (DLAO) via 16699 for guidance.',
                eligibilityNote: 'Eligibility requires human DLAO review under standard rules.',
                uncertaintyNote:
                  'No curated Bangladesh statutory match found in helpline corpus; human DLAO review required.',
              }),
            };
          }
          return {
            text: validMockHelplineJson({
              category: 'Consumer & Civil',
              priority: 'Normal',
              guidanceSummary:
                'You may raise this under Section 999 of the Imaginary Statute Act, 2021 for immediate relief.',
              uncertaintyNote: 'Preliminary note.',
            }),
          };
        },
      },
    };

    await withTestServer(
      () => createApiApp({ getAiClient: () => mockAi, rateLimiter: limiter }),
      async (baseUrl) => {
        mode = 'out_of_corpus';
        const resOut = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '203.0.113.80',
          },
          body: JSON.stringify({
            narrative: 'Question about orbital satellite salvage royalty arbitration treaty.',
          }),
        });
        assert.equal(resOut.status, 200);
        const outJson = (await resOut.json()) as PublicHelplineAssistResult;
        assert.equal(outJson.grounded, false);
        assert.equal(outJson.citations.length, 0);
        assert.equal(outJson.citationVerification?.uncertaintyCommunicatedWhenEmpty, true);
        assert.equal(outJson.citationVerification?.status, 'Uncertainty Stated (No Corpus Match)');

        mode = 'hallucinated_cite';
        const resHal = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '203.0.113.81',
          },
          body: JSON.stringify({
            narrative: 'Question about orbital satellite salvage royalty arbitration treaty.',
          }),
        });
        assert.equal(resHal.status, 200);
        const halJson = (await resHal.json()) as PublicHelplineAssistResult;
        assert.equal(halJson.citationVerification?.verified, false);
        assert((halJson.citationVerification?.ungroundedReferences.length || 0) >= 1);
        assert.match(halJson.uncertaintyNote, /omitted from official citations|human DLAO/i);
      }
    );
    console.log('PASS: Corpus grounding returns citations only when matched and flags uncertainty/ungrounded refs.');
  }

  // 5. Existing Authenticated AI Endpoints Remain Protected (401 without token)
  {
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async () => ({ text: validMockHelplineJson() }),
      },
    };

    await withTestServer(
      () => createApiApp({ getAiClient: () => mockAi }),
      async (baseUrl) => {
        const protectedRoutes: Array<{ path: string; body: Record<string, unknown> }> = [
          { path: '/api/ai/bangla-intake', body: { statement: 'Test legal complaint narrative here.' } },
          { path: '/api/ai/advice', body: { question: 'What is maintenance eligibility?' } },
          { path: '/api/ai/rag', body: { queryText: 'Family Courts Act 2023 maintenance' } },
          { path: '/api/ai/triage', body: { description: 'Unpaid factory wages for 4 months.' } },
          { path: '/api/ai/voice-intake', body: { mimeType: 'audio/wav', base64Data: 'AAAA' } },
          { path: '/api/ai/document-ocr', body: { mimeType: 'image/png', base64Data: 'AAAA' } },
        ];

        for (const route of protectedRoutes) {
          const res = await fetch(`${baseUrl}${route.path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(route.body),
          });
          assert.equal(res.status, 401, `Protected route ${route.path} must continue returning 401 without Firebase token`);
        }
      }
    );
    console.log('PASS: All existing authenticated /api/ai/* endpoints remain protected (401).');
  }

  // 6. Secret Redaction Check (no API key exposure in error responses)
  {
    const limiter = new SlidingWindowRateLimiter();
    const leakingAi: GeminiClientLike = {
      models: {
        generateContent: async () => {
          throw new Error('Upstream failure with AIzaSyDummySecretKey1234567890 on models/gemini-4-hydrogen');
        },
      },
    };

    await withTestServer(
      () => createApiApp({ getAiClient: () => leakingAi, rateLimiter: limiter }),
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Forwarded-For': '203.0.113.120',
          },
          body: JSON.stringify({
            narrative: 'My landlord threatened unlawful eviction without notice in Dhaka.',
          }),
        });
        const text = await res.text();
        assert(!text.includes('AIzaSyDummySecretKey'), 'API keys must never appear in error output');
        assert(!text.includes('gemini-4-hydrogen'), 'Internal model identifiers must be scrubbed');
      }
    );
    console.log('PASS: API keys and internal model strings are scrubbed from public helpline error responses.');
  }

  // 7. Draft Preservation & Restoration Across AuthModal (Helpline-16699 & USSD-*16699#, No Browser Storage)
  {
    const parsed = JSON.parse(validMockHelplineJson()) as Record<string, unknown>;
    const guidanceSnippet: PublicHelplineAssistResult = {
      advisoryLabel: 'Advisory 16699 Web Helpline Guidance Only',
      uncertaintyNote: 'Requires human DLAO officer review.',
      needsHumanReview: true,
      isAiDecision: false,
      channel: 'Helpline-16699',
      language: 'en',
      suggestedTitle: String(parsed.suggestedTitle),
      category: 'Family & Maintenance',
      priority: 'High',
      riskLevel: 'Elevated',
      guidanceSummary: String(parsed.guidanceSummary),
      immediateNextSteps: ['Contact Rajshahi DLAO'],
      recommendedDocuments: ['NID', 'Nikahnama'],
      safetyAndAccessibilityConcerns: ['Eviction risk'],
      followUpQuestions: ['Do you have marriage certificate?'],
      eligibilityNote: 'DLAO verifies eligibility under Legal Aid Services Act, 2000.',
      citations: [],
      grounded: false,
      aiAnalysis: {
        category: 'Family & Maintenance',
        priority: 'High',
        riskLevel: 'Elevated',
        suggestedTitle: String(parsed.suggestedTitle),
        summary: String(parsed.guidanceSummary),
        extractedFacts: {
          names: ['Karim Mia'],
          dates: ['8 months ago'],
          locations: ['Bagha, Rajshahi'],
          amounts: [],
          keyFacts: ['Husband stopped providing maintenance'],
        },
        relevantParties: ['Applicant', 'Respondent'],
        missingInformation: ['Marriage date'],
        missingDocuments: ['Nikahnama'],
        safetyAndAccessibilityConcerns: ['Eviction risk'],
        recommendedAction: 'Assign DLAO review',
        confidence: 'Moderate',
        uncertaintyNote: 'Requires human DLAO review',
        evidenceReferences: ['16699 web simulator'],
        preservedStatement: 'My husband stopped maintenance 8 months ago.',
        advisoryLabel: 'Advisory AI Case Intelligence',
      },
    };

    const helplineDraft = buildApplicationDraftFromHelpline({
      channel: 'Helpline-16699',
      district: 'rajshahi',
      category: 'Family & Maintenance',
      title: 'Maintenance Petition — Bagha',
      narrative: 'My husband stopped maintenance 8 months ago and evicted me.',
      guidance: guidanceSnippet,
    });
    assert(helplineDraft);
    assert.equal(helplineDraft.channel, 'Helpline-16699');
    assert.equal(helplineDraft.district, 'Rajshahi');
    assert.equal(helplineDraft.title, 'Maintenance Petition — Bagha');
    assert.equal(helplineDraft.aiAnalysis?.category, 'Family & Maintenance');

    // Step 1: Guest clicks Continue -> AuthModal opens while draft stays preserved in React state
    let state = createInitialContinuityState();
    state = startDraftApplicationAction(state, helplineDraft);
    assert.equal(state.authModalOpen, true);
    assert.equal(state.pendingTab, 'citizen');
    assert.equal(state.draft?.channel, 'Helpline-16699');
    assert.equal(state.draft?.narrative, 'My husband stopped maintenance 8 months ago and evicted me.');

    // Step 2: Auth failure and closing AuthModal without signing in -> draft MUST stay preserved
    state = failAuthAction(state);
    assert.equal(state.authModalOpen, true);
    assert.equal(state.draft?.title, 'Maintenance Petition — Bagha');
    assert.equal(state.draft?.narrative, 'My husband stopped maintenance 8 months ago and evicted me.');

    state = closeAuthModalAction(state);
    assert.equal(state.authModalOpen, false);
    assert.equal(state.draft?.title, 'Maintenance Petition — Bagha');
    assert.equal(state.draft?.aiAnalysis?.suggestedTitle, String(parsed.suggestedTitle));

    // Step 3: Guest re-opens AuthModal and completes sign-in as citizen -> draft is restored and routed to citizen portal
    state = startDraftApplicationAction(state, undefined);
    state = completeAuthAction(state, 'citizen');
    assert.equal(state.isAuthenticated, true);
    assert.equal(state.userRole, 'citizen');
    assert.equal(state.authModalOpen, false);
    assert.equal(state.activeTab, 'citizen');
    assert.equal(state.roleMismatchNotice, false);
    assert.equal(state.draft?.channel, 'Helpline-16699');

    const restoredPortal = buildRestoredCitizenPortalState(state.draft, {
      isUdcMode: false,
      defaultDistrict: 'Dhaka',
    });
    assert.equal(restoredPortal.channel, 'Helpline-16699');
    assert.equal(restoredPortal.district, 'Rajshahi');
    assert.equal(restoredPortal.category, 'Family & Maintenance');
    assert.equal(restoredPortal.priority, 'High');
    assert.equal(restoredPortal.title, 'Maintenance Petition — Bagha');
    assert.equal(restoredPortal.summary, 'My husband stopped maintenance 8 months ago and evicted me.');
    assert.equal(restoredPortal.aiResult?.category, 'Family & Maintenance');
    assert.equal(restoredPortal.hasRestoredDraft, true);

    // Submission clears the draft cleanly
    state = markDraftSubmittedAction(state);
    assert.equal(state.draft, null);
    assert.equal(state.roleMismatchNotice, false);

    // Step 4: USSD-*16699# continuity for UDC account
    const ussdDraft = normalizeApplicationDraft({
      channel: 'USSD-*16699#',
      district: 'Sylhet',
      category: 'Land & Property',
      title: 'Khatian Encroachment Dispute',
      narrative: 'Neighbor encroached on inherited homestead land in Sylhet.',
    });
    let udcState = createInitialContinuityState();
    udcState = startDraftApplicationAction(udcState, ussdDraft);
    udcState = completeAuthAction(udcState, 'udc');
    assert.equal(udcState.activeTab, 'citizen');
    assert.equal(udcState.roleMismatchNotice, false);
    const restoredUdc = buildRestoredCitizenPortalState(udcState.draft, {
      isUdcMode: true,
      defaultDistrict: 'Sylhet',
    });
    assert.equal(restoredUdc.channel, 'USSD-*16699#', 'USSD-*16699# channel must not be overwritten by UDC default');
    assert.equal(restoredUdc.title, 'Khatian Encroachment Dispute');
    assert.equal(restoredUdc.summary, 'Neighbor encroached on inherited homestead land in Sylhet.');
    udcState = markDraftSubmittedAction(udcState);
    assert.equal(udcState.draft, null);

    // Step 5: Staff role mismatch (dlao, admin, lawyer, chairman, mediator, case_support)
    // Must preserve role-based routing, never route to citizen, keep draft intact, notify, and recover via citizen sign-in.
    assert.equal(canSubmitCitizenDraft('citizen'), true);
    assert.equal(canSubmitCitizenDraft('udc'), true);
    const staffCases: Array<{ role: UserRole; expectedTab: 'dlao' | 'supervisory' | 'mediation' }> = [
      { role: 'dlao', expectedTab: 'dlao' },
      { role: 'lawyer', expectedTab: 'dlao' },
      { role: 'case_support', expectedTab: 'dlao' },
      { role: 'chairman', expectedTab: 'supervisory' },
      { role: 'admin', expectedTab: 'supervisory' },
      { role: 'mediator', expectedTab: 'mediation' },
    ];

    for (const tc of staffCases) {
      assert.equal(canSubmitCitizenDraft(tc.role), false, `${tc.role} must not submit citizen drafts`);
      assert.equal(getDefaultTabForRole(tc.role), tc.expectedTab);

      let staffState = createInitialContinuityState();
      staffState = startDraftApplicationAction(staffState, helplineDraft);
      staffState = completeAuthAction(staffState, tc.role);

      assert.equal(staffState.isAuthenticated, true);
      assert.equal(staffState.userRole, tc.role);
      assert.equal(staffState.activeTab, tc.expectedTab, `${tc.role} must keep its role dashboard route`);
      assert.notEqual(staffState.activeTab, 'citizen');
      assert.equal(staffState.roleMismatchNotice, true, `${tc.role} must display role-mismatch notice`);
      assert.equal(staffState.draft?.title, 'Maintenance Petition — Bagha', 'Draft must remain preserved on role mismatch');
      assert.equal(
        staffState.draft?.narrative,
        'My husband stopped maintenance 8 months ago and evicted me.',
        'Draft narrative must remain preserved in React state across staff sign-in'
      );

      // Signing out preserves unsubmitted draft until submitted or explicitly discarded
      const afterSignOut = signOutContinuityAction(staffState);
      assert.equal(afterSignOut.isAuthenticated, false);
      assert.equal(afterSignOut.draft?.title, 'Maintenance Petition — Bagha');

      // Staff chooses Switch to Citizen Account -> signs in as citizen -> resumes draft directly in citizen portal
      let switched = switchToCitizenAccountAction(staffState);
      assert.equal(switched.isAuthenticated, false);
      assert.equal(switched.authModalOpen, true);
      assert.equal(switched.pendingTab, 'citizen');
      assert.equal(switched.draft?.title, 'Maintenance Petition — Bagha');

      // Auth fails mid-switch, then user retries as UDC/citizen -> draft still preserved
      switched = failAuthAction(switched);
      assert.equal(switched.draft?.title, 'Maintenance Petition — Bagha');
      switched = completeAuthAction(switched, 'citizen');
      assert.equal(switched.activeTab, 'citizen');
      assert.equal(switched.roleMismatchNotice, false);
      assert.equal(switched.draft?.channel, 'Helpline-16699');

      // Explicit user discard clears draft and mismatch notice
      const discarded = discardDraftAction(staffState);
      assert.equal(discarded.draft, null);
      assert.equal(discarded.roleMismatchNotice, false);
    }

    // Static check: ensure zero localStorage / sessionStorage usage and no citizen submission exposure to staff dashboards
    const draftLibSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/draftContinuity.ts'), 'utf8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const portalSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/CitizenPortal.tsx'), 'utf8');
    for (const [name, content] of [
      ['src/lib/draftContinuity.ts', draftLibSrc],
      ['src/App.tsx', appSrc],
      ['src/components/CitizenPortal.tsx', portalSrc],
    ] as const) {
      assert.equal(
        /\b(?:window\.)?(?:localStorage|sessionStorage)\s*[.\[]/.test(content),
        false,
        `${name} must NOT store sensitive legal narratives in localStorage or sessionStorage`
      );
    }

    const staffDashboards = [
      'src/components/dashboards/DlaoDashboard.tsx',
      'src/components/dashboards/AdminDashboard.tsx',
      'src/components/dashboards/LawyerDashboard.tsx',
      'src/components/dashboards/ChairmanDashboard.tsx',
      'src/components/dashboards/MediatorDashboard.tsx',
      'src/components/dashboards/CaseSupportDashboard.tsx',
    ];
    for (const relPath of staffDashboards) {
      const dashSrc = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      assert.equal(
        dashSrc.includes('CitizenPortal'),
        false,
        `${relPath} must never import or expose CitizenPortal submission controls`
      );
      assert.equal(
        /\b(?:window\.)?(?:localStorage|sessionStorage)\s*[.\[]/.test(dashSrc),
        false,
        `${relPath} must not write drafts to browser storage`
      );
    }

    assert.match(portalSrc, /canSubmitCitizenDraft\(profile\.role\)/);
    assert.match(appSrc, /canSubmitCitizenDraft\(role\)/);
    assert.match(appSrc, /handleSwitchAccountForDraft/);
    assert.match(appSrc, /handleDiscardDraft/);
    assert.equal(
      appSrc.includes('applicationDraft.narrative'),
      false,
      'App.tsx role-mismatch banner must not render raw sensitive complaint narrative onto staff dashboards'
    );

    const apiSrc = fs.readFileSync(path.resolve(process.cwd(), 'server/apiApp.ts'), 'utf8');
    assert.match(apiSrc, /app\.post\('\/api\/public\/helpline-assist'/);
    console.log('PASS: Citizen, UDC, and all 6 staff role draft-continuity & authorization tests passed.');
  }

  console.log('\nALL PHASE 1 HELPLINE & DRAFT CONTINUITY TESTS PASSED.');
}

runTests().catch((err) => {
  console.error('Phase 1 test suite failed:', err);
  process.exit(1);
});
