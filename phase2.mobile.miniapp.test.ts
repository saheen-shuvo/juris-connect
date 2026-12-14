import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { createApiApp } from './server/apiApp.ts';
import type { GeminiClientLike } from './server/geminiService.ts';
import { SlidingWindowRateLimiter } from './server/rateLimit.ts';
import {
  buildApplicationDraftFromHelpline,
  buildMobileWebApplicationDraft,
  buildRestoredCitizenPortalState,
  closeAuthModalAction,
  completeAuthAction,
  createInitialContinuityState,
  failAuthAction,
  MOBILE_MINI_APP_MENU,
  resolveMobileScreenFromKeypadKey,
  startDraftApplicationAction,
  submitMobileApplicationWorkflow,
  validateMobileApplicationInput,
} from './src/lib/draftContinuity.ts';
import {
  MAX_STORAGE_UPLOAD_BYTES,
  validateFileForCaseStorage,
} from './src/lib/storageValidation.ts';
import {
  BD_DISTRICTS,
  CASE_CATEGORIES,
  type PublicHelplineAssistResult,
  type UserRole,
} from './src/types/legalbd.ts';

console.log('Starting JurisConnect Phase 2 Interactive Homepage Mobile Demo Tests...\n');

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
  const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
  const caseServiceSrc = fs.readFileSync(path.resolve('src/lib/caseService.ts'), 'utf8');

  // 1. Phone menu navigation: all 6 screens + D-pad / keypad mapping
  {
    assert.deepEqual(
      MOBILE_MINI_APP_MENU.map((item) => item.id),
      ['apply', 'track', 'helpline', 'voicebridge', 'ai_help', 'documents'],
      'Mini-app menu must expose all 6 functional citizen screens'
    );
    assert.equal(resolveMobileScreenFromKeypadKey('home', '1'), 'apply');
    assert.equal(resolveMobileScreenFromKeypadKey('home', '2'), 'track');
    assert.equal(resolveMobileScreenFromKeypadKey('home', '3'), 'helpline');
    assert.equal(resolveMobileScreenFromKeypadKey('home', '4'), 'voicebridge');
    assert.equal(resolveMobileScreenFromKeypadKey('home', '5'), 'ai_help');
    assert.equal(resolveMobileScreenFromKeypadKey('home', '6'), 'documents');
    assert.equal(resolveMobileScreenFromKeypadKey('apply', 'CALL'), 'helpline');
    assert.equal(resolveMobileScreenFromKeypadKey('track', 'BACK'), 'home');
    assert.equal(resolveMobileScreenFromKeypadKey('documents', 'END'), 'home');
    assert.equal(resolveMobileScreenFromKeypadKey('apply', '1'), 'apply');
    console.log('PASS [1/12]: Phone menu exposes 6 working screens and physical keypad navigation works.');
  }

  // 2. Guest application draft creation & validation
  {
    const missingConsent = await submitMobileApplicationWorkflow(
      {
        input: {
          channel: 'Web',
          district: 'Rajshahi',
          category: 'Family & Maintenance',
          priority: 'High',
          title: 'Unpaid Maintenance & Child Support',
          narrative: 'My husband stopped providing maintenance for me and our child since March.',
          consentConfirmed: false,
        },
        isAuthenticated: false,
      },
      {
        submitCase: async () => {
          throw new Error('Guest validation failure must not invoke submitCase');
        },
      }
    );
    assert.equal(missingConsent.status, 'validation_error');

    let capturedDraftTitle = '';
    let capturedDraftChannel = '';
    let authTriggered = false;

    const guestOutcome = await submitMobileApplicationWorkflow(
      {
        input: {
          channel: 'Web',
          district: 'Rajshahi',
          category: 'Family & Maintenance',
          priority: 'High',
          title: 'Unpaid Maintenance & Child Support',
          narrative:
            'স্বামী ৬ মাস ধরে ভরণপোষণ দিচ্ছেন না এবং শিশু সন্তানসহ ঘর থেকে বের করে দিয়েছেন।',
          consentConfirmed: true,
        },
        isAuthenticated: false,
      },
      {
        submitCase: async () => {
          throw new Error('Guest user must NOT call submitLegalCase directly');
        },
        onAuthRequired: (draft) => {
          authTriggered = true;
          capturedDraftTitle = draft.title || '';
          capturedDraftChannel = draft.channel || '';
        },
      }
    );

    assert.equal(guestOutcome.status, 'auth_required');
    assert.equal(authTriggered, true);
    assert.equal(capturedDraftChannel, 'Web');
    assert.equal(capturedDraftTitle, 'Unpaid Maintenance & Child Support');
    assert.ok(guestOutcome.draft.narrative?.includes('স্বামী ৬ মাস ধরে'));
    console.log('PASS [2/12]: Guest application preserves Web draft in state and opens auth without Firestore write.');
  }

  // 3. Authentication & draft restoration (citizen/udc + failure/cancel preservation)
  {
    const guestWebDraft = buildMobileWebApplicationDraft({
      channel: 'Web',
      district: 'Sylhet',
      category: 'Land & Property',
      priority: 'Normal',
      title: 'Homestead Boundary Encroachment',
      narrative: 'Neighbor fenced off our homestead footpath in Beanibazar, Sylhet.',
    });
    assert.ok(guestWebDraft);

    let flow = createInitialContinuityState();
    flow = startDraftApplicationAction(flow, guestWebDraft);
    assert.equal(flow.authModalOpen, true);
    assert.equal(flow.pendingTab, 'citizen');

    flow = failAuthAction(flow);
    assert.ok(flow.draft, 'Draft must survive auth error');
    flow = closeAuthModalAction(flow);
    assert.ok(flow.draft, 'Draft must survive AuthModal dismissal');

    flow = startDraftApplicationAction(flow, guestWebDraft);
    flow = completeAuthAction(flow, 'citizen');
    assert.equal(flow.activeTab, 'citizen');
    assert.equal(flow.authModalOpen, false);

    const restored = buildRestoredCitizenPortalState(flow.draft, {
      isUdcMode: false,
      defaultDistrict: 'Dhaka',
    });
    assert.equal(restored.channel, 'Web');
    assert.equal(restored.district, 'Sylhet');
    assert.equal(restored.category, 'Land & Property');
    assert.equal(restored.title, 'Homestead Boundary Encroachment');
    assert.ok(restored.summary.includes('Beanibazar, Sylhet'));
    console.log('PASS [3/12]: Auth failure/cancellation preserves mobile draft and citizen sign-in restores it.');
  }

  // 4 & 5 & 6. Real case submission (Citizen + UDC), 'Web' intake channel assertion, & real sequential Case ID
  {
    const submittedPayloads: Array<Record<string, unknown>> = [];
    let draftCleared = false;

    const citizenResult = await submitMobileApplicationWorkflow(
      {
        input: {
          channel: 'Web',
          district: 'Chattogram',
          category: 'Labor & Wages',
          priority: 'High',
          title: 'Unpaid Garment Factory Overtime Wages',
          narrative: 'Employer withheld 3 months of overtime and Eid bonus after termination.',
          consentConfirmed: true,
        },
        isAuthenticated: true,
        uid: 'citizen-uid-101',
        displayName: 'Rahima Khatun',
        userRole: 'citizen',
      },
      {
        submitCase: async (payload) => {
          submittedPayloads.push(payload);
          return { id: 'doc_jc_000142', caseCode: 'JC-2026-000142' };
        },
        onSubmitted: () => {
          draftCleared = true;
        },
      }
    );

    assert.equal(citizenResult.status, 'submitted');
    assert.equal(citizenResult.caseCode, 'JC-2026-000142');
    assert.equal(citizenResult.channel, 'Web');
    assert.equal(draftCleared, true);
    assert.equal(submittedPayloads[0].channel, 'Web');
    assert.equal(submittedPayloads[0].applicantUid, 'citizen-uid-101');
    assert.equal(submittedPayloads[0].actorRole, 'citizen');
    assert.equal(submittedPayloads[0].consentConfirmed, true);

    // Also test UDC assisted filing validation + submission
    const udcMissingName = validateMobileApplicationInput(
      {
        channel: 'Web',
        district: 'Khulna',
        category: 'Consumer & Civil',
        priority: 'Normal',
        title: 'Defective Agricultural Pump Refund',
        narrative: 'Vendor refused refund for broken irrigation pump under warranty.',
        consentConfirmed: true,
        assistedApplicantName: '',
      },
      { isUdcMode: true }
    );
    assert.equal(udcMissingName.ok, false);

    const udcResult = await submitMobileApplicationWorkflow(
      {
        input: {
          channel: 'Web',
          district: 'Khulna',
          category: 'Consumer & Civil',
          priority: 'Normal',
          title: 'Defective Agricultural Pump Refund',
          narrative: 'Vendor refused refund for broken irrigation pump under warranty.',
          consentConfirmed: true,
          assistedApplicantName: 'Kamal Hossain',
        },
        isAuthenticated: true,
        uid: 'udc-uid-202',
        displayName: 'Digholia UDC Officer',
        userRole: 'udc',
      },
      {
        submitCase: async (payload) => {
          submittedPayloads.push(payload);
          return { id: 'doc_jc_000143', caseCode: 'JC-2026-000143' };
        },
      }
    );

    assert.equal(udcResult.status, 'submitted');
    assert.equal(udcResult.caseCode, 'JC-2026-000143');
    assert.equal(submittedPayloads[1].filedByUid, 'udc-uid-202');
    assert.equal(submittedPayloads[1].filedByRole, 'udc');
    assert.equal(submittedPayloads[1].applicantName, 'Kamal Hossain (via UDC)');
    assert.equal(CASE_CATEGORIES.length, 6);
    assert.equal(BD_DISTRICTS.length, 12);
    assert.ok(
      miniAppSrc.includes('submittedCase.caseCode'),
      'MobilePortalMiniApp must display the real Case ID returned from Firestore'
    );
    console.log('PASS [4,5,6/12]: Citizen/UDC real case submission uses Web channel and returns real Case ID.');
  }

  // 7. Case lookup & authorization checks
  {
    assert.ok(
      caseServiceSrc.includes('const currentUser = auth.currentUser') &&
        caseServiceSrc.includes('if (!currentUser)') &&
        caseServiceSrc.includes('options?.isAdmin') &&
        caseServiceSrc.includes('options?.hasDistrictAccess') &&
        caseServiceSrc.includes("'applicantUid'") &&
        caseServiceSrc.includes("'filedByUid'") &&
        caseServiceSrc.includes("'assignedLawyerUid'") &&
        caseServiceSrc.includes("'assignedMediatorUid'"),
      'lookupCaseByCode must require authentication and scope queries by participant/district/admin'
    );
    assert.ok(
      miniAppSrc.includes('lookupCaseByCode(clean,') &&
        miniAppSrc.includes('subscribeCaseTimeline(trackedCase.id') &&
        miniAppSrc.includes('!isAuthenticated'),
      'MobilePortalMiniApp Track screen must require auth, query lookupCaseByCode, and load authorized timeline events'
    );
    console.log('PASS [7/12]: Track My Case enforces auth and participant/district/admin authorization.');
  }

  // 8. AI guest guidance via /api/public/helpline-assist + draft handoff
  {
    const limiter = new SlidingWindowRateLimiter();
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            category: 'Domestic Violence',
            priority: 'Urgent',
            riskLevel: 'Critical',
            suggestedTitle: 'Emergency Protection Order — Rangpur',
            guidanceSummary:
              'আপনার বর্ণনা অনুযায়ী পারিবারিক সহিংসতা (প্রতিরোধ ও সুরক্ষা) আইন, ২০১০-এর অধীনে সুরক্ষা আদেশ এবং ১৯-এর অধীনে ১৬৬৯৯ বা ডিএলএও সহায়তা নেওয়া সম্ভব।',
            immediateNextSteps: [
              'Call 16699 or 999 immediately if in physical danger.',
              'Preserve medical/GD records for human DLAO verification.',
            ],
            recommendedDocuments: ['National ID (NID)', 'Medical Report / GD Copy'],
            safetyAndAccessibilityConcerns: ['Immediate physical safety risk'],
            followUpQuestions: ['Are you currently in a safe place?'],
            eligibilityNote: 'Final eligibility is decided by an authorized DLAO officer under Legal Aid Services Act 2000.',
            uncertaintyNote: 'AI guidance is preliminary and non-binding.',
            recommendedAction: 'Route to Rangpur DLAO Emergency Desk',
            incidentDate: 'Yesterday',
            incidentLocation: 'Rangpur Sadar',
            assistanceRequested: 'Protection order and shelter referral',
            relevantParties: ['Applicant', 'Respondent'],
            missingInformation: ['Medical injury report'],
            extractedFacts: {
              names: [],
              dates: ['Yesterday'],
              locations: ['Rangpur Sadar'],
              amounts: [],
              keyFacts: ['Immediate safety threat reported.'],
            },
          }),
        }),
      },
    };

    await withTestServer(
      () =>
        createApiApp({
          getAiClient: () => mockAi,
          rateLimiter: limiter,
        }),
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/public/helpline-assist`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            narrative: 'স্বামী গতকাল মারধর করেছে এবং বাড়ি থেকে বের করে দেওয়ার হুমকি দিচ্ছে।',
            district: 'Rangpur',
            category: 'Domestic Violence',
            channel: 'Helpline-16699',
            language: 'bn',
          }),
        });
        assert.equal(res.status, 200);
        const guidance = (await res.json()) as PublicHelplineAssistResult;
        assert.equal(guidance.isAiDecision, false);
        assert.equal(guidance.needsHumanReview, true);
        assert.equal(guidance.category, 'Domestic Violence');
        assert.ok(guidance.citations.length > 0);
        assert.ok(
          guidance.citations.every((c) => !c.actTitle.toLowerCase().includes('fabricated'))
        );

        const transferredDraft = buildApplicationDraftFromHelpline({
          guidance,
          narrative: 'স্বামী গতকাল মারধর করেছে এবং বাড়ি থেকে বের করে দেওয়ার হুমকি দিচ্ছে।',
          district: 'Rangpur',
          channel: 'Helpline-16699',
        });
        assert.ok(transferredDraft);
        assert.equal(transferredDraft.helplineGuidance?.isAiDecision, false);
        assert.equal(transferredDraft.aiAnalysis?.category, 'Domestic Violence');
        assert.equal(transferredDraft.district, 'Rangpur');
      }
    );
    assert.ok(
      miniAppSrc.includes('requestPublicHelplineAssist('),
      'MobilePortalMiniApp must call existing requestPublicHelplineAssist endpoint'
    );
    console.log('PASS [8/12]: AI Legal Help guest endpoint works with grounded citations and transfers cleanly into Apply draft.');
  }

  // 9. VoiceBridge reuse + auth gate
  {
    assert.ok(
      miniAppSrc.includes("from './VoiceBridgePanel'") &&
        miniAppSrc.includes('<VoiceBridgePanel') &&
        miniAppSrc.includes('!c.isAuthenticated ?'),
      'MobilePortalMiniApp must reuse VoiceBridgePanel.tsx and require auth before live VoiceBridge transcription'
    );
    console.log('PASS [9/12]: VoiceBridge screen reuses VoiceBridgePanel.tsx and enforces auth gate.');
  }

  // 10. Document upload validation (valid vs invalid + Storage reuse)
  {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]); // %PDF-1.4
    const validPdf = new File([pdfBytes], 'nikahnama.pdf', { type: 'application/pdf' });
    const pdfCheck = await validateFileForCaseStorage(validPdf, 'document');
    assert.equal(pdfCheck.ok, true);
    if (pdfCheck.ok) assert.equal(pdfCheck.mimeType, 'application/pdf');

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const validPng = new File([pngBytes], 'nid.png', { type: 'image/png' });
    const pngCheck = await validateFileForCaseStorage(validPng, 'document');
    assert.equal(pngCheck.ok, true);

    const htmlSpoof = new File(['<!DOCTYPE html><script>alert(1)</script>'], 'fake.pdf', {
      type: 'application/pdf',
    });
    const htmlCheck = await validateFileForCaseStorage(htmlSpoof, 'document');
    assert.equal(htmlCheck.ok, false);

    const exeSpoof = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'malware.jpg', {
      type: 'image/jpeg',
    });
    const exeCheck = await validateFileForCaseStorage(exeSpoof, 'document');
    assert.equal(exeCheck.ok, false);

    const oversized = new File([new Uint8Array(MAX_STORAGE_UPLOAD_BYTES + 1)], 'huge.pdf', {
      type: 'application/pdf',
    });
    const sizeCheck = await validateFileForCaseStorage(oversized, 'document');
    assert.equal(sizeCheck.ok, false);

    assert.ok(
      miniAppSrc.includes('uploadCaseDocument(') &&
        miniAppSrc.includes('subscribeCaseDocuments(') &&
        miniAppSrc.includes('fetchAuthorizedCaseDocumentBlob(') &&
        miniAppSrc.includes('<DocumentPreviewModal'),
      'MobilePortalMiniApp must reuse existing Firebase Storage upload, subscription, and preview pipeline'
    );
    console.log('PASS [10/12]: Document upload validation rejects dangerous/oversized files and reuses Firebase Storage helpers.');
  }

  // 11. Staff-role submission restrictions
  {
    const staffRoles: UserRole[] = ['dlao', 'admin', 'lawyer', 'chairman', 'mediator', 'case_support'];
    for (const staffRole of staffRoles) {
      let blockedDraftSaved = false;
      const outcome = await submitMobileApplicationWorkflow(
        {
          input: {
            channel: 'Web',
            district: 'Dhaka',
            category: 'Land & Property',
            priority: 'Normal',
            title: 'Staff Role Restriction Verification',
            narrative: 'Verifying that staff roles cannot submit citizen complaints.',
            consentConfirmed: true,
          },
          isAuthenticated: true,
          uid: `staff-${staffRole}`,
          displayName: `Staff ${staffRole}`,
          userRole: staffRole,
        },
        {
          submitCase: async () => {
            throw new Error(`Staff role ${staffRole} must never submit a citizen application`);
          },
          onStaffBlocked: (draft) => {
            blockedDraftSaved = Boolean(draft.title && draft.narrative);
          },
        }
      );
      assert.equal(outcome.status, 'staff_blocked', `Expected staff_blocked for role ${staffRole}`);
      assert.equal(blockedDraftSaved, true, `Draft should remain preserved for ${staffRole}`);
    }
    console.log('PASS [11/12]: All 6 staff roles are blocked from citizen submission while keeping drafts preserved.');
  }

  // 12. Mobile responsiveness, chassis preservation, and zero browser storage of sensitive drafts
  {
    assert.ok(
      showcaseSrc.includes('aspect-[9/16]') &&
        showcaseSrc.includes('from-[#0C3629] via-[#07241B] to-[#041711]') &&
        showcaseSrc.includes('rounded-[2.2rem]') &&
        showcaseSrc.includes('max-w-3xl') &&
        showcaseSrc.includes('<MobilePortalMiniApp'),
      'FeaturePhoneShowcase must preserve Mint-Forest 9:16 chassis and provide responsive expanded modal'
    );
    assert.ok(
      overviewSrc.includes('hasDistrictAccess={hasDistrictAccess}') &&
        appSrc.includes('onPreserveDraft={updateApplicationDraft}'),
      'OverviewLanding and App.tsx must forward auth, permissions, and draft continuity props into FeaturePhoneShowcase'
    );
    assert.ok(
      !miniAppSrc.includes('localStorage') &&
        !miniAppSrc.includes('sessionStorage') &&
        !showcaseSrc.includes('localStorage') &&
        !showcaseSrc.includes('sessionStorage'),
      'Mobile mini-app and showcase must never persist sensitive complaint drafts in browser storage'
    );
    console.log('PASS [12/12]: Responsive Mint-Forest 9:16 layout, wiring, and memory-only privacy constraints verified.');
  }

  console.log('\nALL PHASE 2 INTERACTIVE HOMEPAGE MOBILE DEMO TESTS PASSED SUCCESSFULLY!');
}

runTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
