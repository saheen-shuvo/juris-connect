import assert from 'node:assert/strict';
import http from 'node:http';
import { createApiApp } from './server/apiApp.ts';
import {
  GEMINI_MODEL_CASCADE_DEFAULTS,
  MAX_RETRY_AFTER_MS,
  GeminiServiceError,
  classifyGeminiError,
  extractSafeClientAiError,
  generateWithFallback,
  validateGeminiServerConfig,
  type GeminiClientLike,
} from './server/geminiService.ts';
import {
  AiResponseValidationError,
  executeValidatedCaseSubmission,
  parseStrictJsonObject,
  validateCaseAiAnalysisForPersistence,
  validateDocumentOcrResponse,
  validateOfficerCopilotResponse,
  validateStructuredCaseAnalysis,
  validateTextAiAnswer,
  validateTriageResponse,
  validateVoiceIntakeResponse,
} from './src/lib/aiValidation.ts';

function validStructuredAnalysisPayload() {
  return {
    category: 'Family & Maintenance',
    priority: 'High',
    riskLevel: 'Elevated',
    confidence: 'Moderate',
    uncertaintyNote: 'Applicant allegations require marriage/nikahnama verification.',
    suggestedTitle: 'Unpaid Maintenance Claim by Applicant',
    summary:
      'Applicant reports non-payment of monthly family maintenance for six months despite repeated family mediation attempts.',
    incidentDate: 'Since January 2026',
    incidentLocation: 'Savar, Dhaka',
    assistanceRequested: 'Monthly maintenance petition under Family Courts Ordinance.',
    extractedFacts: {
      names: ['Rahima Begum'],
      dates: ['January 2026'],
      locations: ['Savar, Dhaka'],
      amounts: ['BDT 8,000/month'],
      keyFacts: ['Applicant states spouse ceased financial support for household and two minor children.'],
    },
    relevantParties: ['Rahima Begum (Applicant)', 'Respondent Spouse'],
    missingInformation: ['Marriage registration number'],
    missingDocuments: ['NID Copy', 'Nikahnama / Marriage Certificate'],
    safetyAndAccessibilityConcerns: ['Dependent minor children without regular income'],
    followUpQuestions: ['Do you currently possess a certified copy of your Nikahnama?'],
    recommendedAction: 'Assign DLAO intake review and verify Nikahnama records.',
    evidenceReferences: ['Applicant intake narrative'],
  };
}

function validTriagePayload() {
  return {
    category: 'Labor & Wages',
    priority: 'Urgent',
    riskLevel: 'Elevated',
    confidence: 'Moderate',
    summary:
      'Applicant alleges three months of unpaid factory wages and abrupt termination without notice in Gazipur.',
    missingDocuments: ['Employment ID Card', 'Pay Slips'],
    recommendedAction: 'Schedule urgent DLAO intake and Labor Act screening.',
    uncertaintyNote: 'Alleged wage arrears require employer pay records for verification.',
  };
}

function validOcrPayload() {
  return {
    documentType: 'National ID Card Copy',
    extractedTextSnippet: 'Name: Karim Uddin, NID: 1988XXXX, District: Cumilla',
    summary: 'Photocopy of National ID showing applicant name and Cumilla district.',
    names: ['Karim Uddin'],
    dates: ['1988-05-14'],
    amounts: [],
    traceableReferences: [{ fact: 'Applicant name Karim Uddin', locationInDoc: 'Page 1, top block' }],
    missingInformation: ['Back side address scan not attached'],
    confidence: 'High',
  };
}

function validVoicePayload() {
  return {
    transcript: 'আমার জমির দলিল জোর করে নিয়ে গেছে।',
    normalizedStatement: 'Applicant states their land deed was forcibly taken.',
    detectedLanguage: 'Standard Bangla',
    confidence: 'Moderate',
    needsHumanReview: true,
    limitationNote: 'Citizen review required prior to formal submission.',
  };
}

function validCopilotPayload() {
  return {
    caseSummary: 'Applicant alleges unlawful eviction threat from homestead land in Bogura.',
    allegedFacts: ['Applicant states neighbor erected fencing over disputed boundary.'],
    documentVerifiedFacts: ['CS/RS Khatian reference noted in attached scan.'],
    missingInformation: ['Upazila Mutation Khatian copy'],
    draftQuestionsForCitizen: '1. Can you bring the certified Khatian and tax receipt?',
    preliminaryAssistanceNotes: 'Review under NLASO guidelines and District Land Registry records.',
    uncertaintiesRequiringHumanReview: ['Boundary survey status unverified'],
  };
}

async function runFallbackAndErrorClassificationTests() {
  // Scenario 0: Centralized config validation & deprecated model rejection
  {
    const cfg = validateGeminiServerConfig({ GEMINI_API_KEY: 'test-key-placeholder' });
    assert.equal(cfg.valid, true);
    assert.deepEqual(
      cfg.cascade.map((c) => c.model),
      [...GEMINI_MODEL_CASCADE_DEFAULTS]
    );
    assert.equal(cfg.cascade[0].useLowThinking, true);
    assert.equal(cfg.cascade[1].useLowThinking, false);
    assert.equal(cfg.cascade[2].useLowThinking, false);

    const deprecatedCfg = validateGeminiServerConfig({
      GEMINI_API_KEY: 'test-key-placeholder',
      GEMINI_PRIMARY_MODEL: 'gemini-1.5-pro',
      GEMINI_SECONDARY_MODEL: 'gemini-2.0-flash',
    });
    assert.equal(deprecatedCfg.valid, false);
    assert.deepEqual(
      deprecatedCfg.cascade.map((c) => c.model),
      [...GEMINI_MODEL_CASCADE_DEFAULTS]
    );
  }

  // Scenario 1: Primary succeeds (also verifies Gemini 4 strips temperature & uses ThinkingLevel.LOW + attempts:1)
  {
    const calls: Array<{ model: string; config?: Record<string, unknown> }> = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push({ model: params.model, config: params.config as Record<string, unknown> });
          return { text: '{"ok":true}' };
        },
      },
    };
    const res = await generateWithFallback(mockAi, {
      contents: 'test',
      config: { temperature: 0 },
    });
    assert.equal(res.modelUsed, 'gemini-4-hydrogen');
    assert.equal(res.fallbackTriggered, false);
    assert.equal(res.attemptsUsed, 1);
    assert.equal(calls.length, 1);
    assert.equal('temperature' in (calls[0].config || {}), false);
    assert.ok((calls[0].config as { thinkingConfig?: unknown })?.thinkingConfig);
    assert.equal(
      (calls[0].config as { httpOptions?: { retryOptions?: { attempts?: number } } })?.httpOptions
        ?.retryOptions?.attempts,
      1
    );
  }

  // Scenario 2: Primary returns HTTP 404 / NOT_FOUND -> Immediate fallback (0ms delay) to secondary
  {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          if (params.model === 'gemini-4-hydrogen') {
            const err = new Error('{"error":{"code":404,"message":"models/gemini-4-hydrogen is not found for API version v1beta","status":"NOT_FOUND"}}') as Error & {
              status: number;
            };
            err.status = 404;
            throw err;
          }
          return { text: '{"ok":true}' };
        },
      },
    };
    const res = await generateWithFallback(
      mockAi,
      { contents: 'test', config: { temperature: 0 } },
      { sleepFn: async (ms) => { sleeps.push(ms); }, logger: () => {} }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
    assert.equal(res.modelUsed, 'gemini-3.1-flash-lite');
    assert.equal(res.fallbackTriggered, true);
    assert.equal(sleeps.length, 0);
  }

  // Scenario 3: Primary returns 503 -> Falls back to secondary
  {
    const calls: string[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          if (params.model === 'gemini-4-hydrogen') {
            const err = new Error('Model temporarily overloaded') as Error & { status: number };
            err.status = 503;
            throw err;
          }
          return { text: '{"ok":true}' };
        },
      },
    };
    const res = await generateWithFallback(
      mockAi,
      { contents: 'test' },
      { sleepFn: async () => {}, logger: () => {} }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
    assert.equal(res.modelUsed, 'gemini-3.1-flash-lite');
    assert.equal(res.fallbackTriggered, true);
  }

  // Scenario 4: Primary returns 429 -> Bounded retry/fallback succeeds
  {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          if (params.model === 'gemini-4-hydrogen') {
            const err = new Error('RESOURCE_EXHAUSTED: quota limit') as Error & { status: number };
            err.status = 429;
            throw err;
          }
          return { text: '{"ok":true}' };
        },
      },
    };
    const res = await generateWithFallback(
      mockAi,
      { contents: 'test' },
      { sleepFn: async (ms) => { sleeps.push(ms); }, logger: () => {} }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
    assert.equal(res.modelUsed, 'gemini-3.1-flash-lite');
    assert.equal(res.fallbackTriggered, true);
    assert.ok(sleeps.every((ms) => ms <= MAX_RETRY_AFTER_MS));
  }

  // Scenario 5: Primary + Secondary fail -> Tertiary succeeds
  {
    const calls: string[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          if (params.model === 'gemini-4-hydrogen') {
            const err = new Error('NOT_FOUND') as Error & { status: number };
            err.status = 404;
            throw err;
          }
          if (params.model === 'gemini-3.1-flash-lite') {
            const err = new Error('Service Unavailable') as Error & { status: number };
            err.status = 503;
            throw err;
          }
          return { text: '{"ok":true}' };
        },
      },
    };
    const res = await generateWithFallback(
      mockAi,
      { contents: 'test' },
      { sleepFn: async () => {}, logger: () => {} }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash']);
    assert.equal(res.modelUsed, 'gemini-2.5-flash');
    assert.equal(res.fallbackTriggered, true);
  }

  // Scenario 6: All 3 models fail -> Returns controlled safe error (no model names or keys exposed)
  {
    const calls: string[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          const err = new Error(`models/${params.model} failed with 503 unavailable`) as Error & {
            status: number;
          };
          err.status = 503;
          throw err;
        },
      },
    };
    await assert.rejects(
      () =>
        generateWithFallback(
          mockAi,
          { contents: 'test' },
          { sleepFn: async () => {}, logger: () => {} }
        ),
      (err: unknown) => {
        assert.ok(err instanceof GeminiServiceError);
        assert.equal(err.statusCode, 503);
        assert.equal(err.retryable, true);
        assert.equal(/gemini-/i.test(err.message), false);
        return true;
      }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash']);
  }

  // Scenario 7: 400 Bad Request -> Does NOT trigger fallback
  {
    const calls: string[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          const err = new Error('INVALID_ARGUMENT: malformed responseSchema') as Error & {
            status: number;
          };
          err.status = 400;
          throw err;
        },
      },
    };
    await assert.rejects(
      () =>
        generateWithFallback(
          mockAi,
          { contents: 'test' },
          { sleepFn: async () => {}, logger: () => {} }
        ),
      (err: unknown) => {
        assert.ok(err instanceof GeminiServiceError);
        assert.equal(err.statusCode, 400);
        assert.equal(err.retryable, false);
        return true;
      }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen']);
  }

  // Scenario 8: 401/403 Auth error -> Does NOT trigger fallback & never leaks API keys
  {
    const calls: string[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          const err = new Error('PERMISSION_DENIED: API key AIzaSyFAKE1234567890SECRET is invalid') as Error & {
            status: number;
          };
          err.status = 403;
          throw err;
        },
      },
    };
    await assert.rejects(
      () =>
        generateWithFallback(
          mockAi,
          { contents: 'test' },
          { sleepFn: async () => {}, logger: () => {} }
        ),
      (err: unknown) => {
        assert.ok(err instanceof GeminiServiceError);
        assert.equal(err.statusCode, 503);
        assert.equal(err.retryable, false);
        assert.equal(err.message.includes('AIzaSy'), false);
        return true;
      }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen']);
  }

  // Scenario 9: Timeout -> Bounded failure / immediate fallback with no unbounded retries
  {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          calls.push(params.model);
          const err = new Error('The operation was aborted due to timeout');
          err.name = 'AbortError';
          throw err;
        },
      },
    };
    await assert.rejects(
      () =>
        generateWithFallback(
          mockAi,
          { contents: 'test' },
          { sleepFn: async (ms) => { sleeps.push(ms); }, logger: () => {} }
        ),
      (err: unknown) => {
        assert.ok(err instanceof GeminiServiceError);
        assert.equal(err.statusCode, 504);
        assert.equal(err.code, 'AI_TIMEOUT');
        assert.equal(err.retryable, true);
        return true;
      }
    );
    assert.deepEqual(calls, ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash']);
    assert.equal(sleeps.length, 0);

    // Also test safety block -> non-recoverable 422 with zero fallback
    const safetyCalls: string[] = [];
    const safetyAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          safetyCalls.push(params.model);
          return { candidates: [{ finishReason: 'SAFETY' }], text: '' };
        },
      },
    };
    await assert.rejects(
      () => generateWithFallback(safetyAi, { contents: 'test' }, { logger: () => {} }),
      (err: unknown) => {
        assert.ok(err instanceof GeminiServiceError);
        assert.equal(err.statusCode, 422);
        assert.equal(err.retryable, false);
        return true;
      }
    );
    assert.deepEqual(safetyCalls, ['gemini-4-hydrogen']);
  }

  // Scenario 10: Provider returns large Retry-After -> Backoff capped cleanly <= MAX_RETRY_AFTER_MS
  {
    const sleeps: number[] = [];
    const mockAi: GeminiClientLike = {
      models: {
        generateContent: async (params) => {
          if (params.model === 'gemini-4-hydrogen') {
            const err = new Error('429 RESOURCE_EXHAUSTED') as Error & {
              status: number;
              headers: Record<string, string>;
            };
            err.status = 429;
            err.headers = { 'Retry-After': '99999' };
            throw err;
          }
          return { text: '{"ok":true}' };
        },
      },
    };
    const res = await generateWithFallback(
      mockAi,
      { contents: 'test' },
      { sleepFn: async (ms) => { sleeps.push(ms); }, logger: () => {} }
    );
    assert.equal(res.modelUsed, 'gemini-3.1-flash-lite');
    assert.equal(sleeps.length, 1);
    assert.equal(sleeps[0], MAX_RETRY_AFTER_MS);
    assert.ok(classifyGeminiError({ status: 404, message: 'not found' }).recoverable);
    assert.equal(classifyGeminiError({ status: 400, message: 'bad arg' }).recoverable, false);
  }
}

async function runAiResponseValidationAndCaseProtectionTests() {
  // Scenario 11: Valid AI structured output across all pipelines accepted
  {
    const analysis = validateStructuredCaseAnalysis(validStructuredAnalysisPayload(), {
      strictModelSchema: true,
    });
    assert.equal(analysis.category, 'Family & Maintenance');
    assert.equal(analysis.needsHumanReview, true);

    const triage = validateTriageResponse(validTriagePayload());
    assert.equal(triage.priority, 'Urgent');

    const ocr = validateDocumentOcrResponse(validOcrPayload(), 'nid.pdf');
    assert.equal(ocr.fileName, 'nid.pdf');
    assert.equal(ocr.names[0], 'Karim Uddin');

    const voice = validateVoiceIntakeResponse(validVoicePayload(), 'Standard Bangla');
    assert.equal(voice.confidence, 'Moderate');
    assert.equal(voice.needsHumanReview, true);

    const copilot = validateOfficerCopilotResponse(validCopilotPayload(), {
      hasDocs: true,
      matchedLaws: [],
    });
    assert.equal(copilot.documentVerifiedFacts[0], 'CS/RS Khatian reference noted in attached scan.');

    const text = validateTextAiAnswer('Consult your local DLAO or National Legal Aid Helpline 16699.');
    assert.ok(text.includes('16699'));
  }

  // Scenario 12: Empty AI response rejected
  {
    assert.throws(() => parseStrictJsonObject(''), AiResponseValidationError);
    assert.throws(() => parseStrictJsonObject('   '), AiResponseValidationError);
    assert.throws(() => validateTextAiAnswer(''), AiResponseValidationError);
  }

  // Scenario 13: Malformed JSON rejected
  {
    assert.throws(() => parseStrictJsonObject('not valid json {oops'), AiResponseValidationError);
  }

  // Scenario 14: Missing required fields rejected
  {
    const missingSummary = { ...validStructuredAnalysisPayload() } as Record<string, unknown>;
    delete missingSummary.summary;
    assert.throws(
      () => validateStructuredCaseAnalysis(missingSummary, { strictModelSchema: true }),
      AiResponseValidationError
    );

    const missingOcrDocType = { ...validOcrPayload() } as Record<string, unknown>;
    delete missingOcrDocType.documentType;
    assert.throws(
      () => validateDocumentOcrResponse(missingOcrDocType, 'doc.pdf'),
      AiResponseValidationError
    );

    const missingCopilotNotes = { ...validCopilotPayload() } as Record<string, unknown>;
    delete missingCopilotNotes.preliminaryAssistanceNotes;
    assert.throws(
      () => validateOfficerCopilotResponse(missingCopilotNotes, { hasDocs: false, matchedLaws: [] }),
      AiResponseValidationError
    );
  }

  // Scenario 15: Invalid enum values rejected
  {
    assert.throws(
      () =>
        validateStructuredCaseAnalysis(
          { ...validStructuredAnalysisPayload(), category: 'Space Law' },
          { strictModelSchema: true }
        ),
      AiResponseValidationError
    );
    assert.throws(
      () =>
        validateTriageResponse({
          ...validTriagePayload(),
          priority: 'SuperMegaUrgent',
        }),
      AiResponseValidationError
    );
    assert.throws(
      () =>
        validateStructuredCaseAnalysis(
          { ...validStructuredAnalysisPayload(), riskLevel: 'Apocalyptic' },
          { strictModelSchema: true }
        ),
      AiResponseValidationError
    );
    assert.throws(
      () =>
        validateVoiceIntakeResponse(
          { ...validVoicePayload(), confidence: '100% Guaranteed' },
          'Standard Bangla'
        ),
      AiResponseValidationError
    );
  }

  // Scenario 16: Excessively long string fields rejected
  {
    assert.throws(
      () =>
        validateStructuredCaseAnalysis(
          { ...validStructuredAnalysisPayload(), summary: 'A'.repeat(2500) },
          { strictModelSchema: true }
        ),
      AiResponseValidationError
    );
    assert.throws(
      () =>
        validateDocumentOcrResponse(
          { ...validOcrPayload(), extractedTextSnippet: 'X'.repeat(5000) },
          'scan.png'
        ),
      AiResponseValidationError
    );
  }

  // Scenario 17: Unexpected object/array structures rejected
  {
    assert.throws(() => parseStrictJsonObject('["unexpected","array"]'), AiResponseValidationError);
    assert.throws(
      () =>
        validateStructuredCaseAnalysis(
          { ...validStructuredAnalysisPayload(), extractedFacts: ['not-an-object'] },
          { strictModelSchema: true }
        ),
      AiResponseValidationError
    );
    assert.throws(
      () =>
        validateDocumentOcrResponse(
          { ...validOcrPayload(), traceableReferences: ['invalid-string-entry'] },
          'doc.pdf'
        ),
      AiResponseValidationError
    );
  }

  // Scenario 18: Truncated JSON handled safely without crash
  {
    assert.throws(
      () => parseStrictJsonObject('{"category":"Family & Maintenance","summary":"Half cut'),
      AiResponseValidationError
    );
  }

  // Scenario 19: AI-generated ownership/authorization/path fields stripped & needsHumanReview forced true
  {
    const poisoned = {
      ...validStructuredAnalysisPayload(),
      needsHumanReview: false,
      applicantUid: 'attacker-uid',
      caseOwnerUid: 'attacker-uid',
      role: 'admin',
      eligibilityVerified: true,
      humanDecision: 'Approved',
      storagePath: 'cases/other/secret.pdf',
      downloadUrl: 'https://evil.example.com/payload',
    };
    const sanitized = validateCaseAiAnalysisForPersistence(poisoned) as unknown as Record<string, unknown>;
    assert.equal(sanitized.needsHumanReview, true);
    assert.equal('applicantUid' in sanitized, false);
    assert.equal('caseOwnerUid' in sanitized, false);
    assert.equal('role' in sanitized, false);
    assert.equal('eligibilityVerified' in sanitized, false);
    assert.equal('humanDecision' in sanitized, false);
    assert.equal('storagePath' in sanitized, false);
    assert.equal('downloadUrl' in sanitized, false);
  }

  // Scenario 20: End-to-end Express routes (/api/ai/bangla-intake, /api/ai/document-ocr) reject bad AI outputs & sanitize 503s
  {
    let mode: '404_fallback_ok' | 'malformed_json' | 'all_fail_leak_attempt' | 'bad_enum' =
      '404_fallback_ok';
    const app = createApiApp({
      verifyUser: async () => ({
        ok: true,
        uid: 'citizen_1',
        role: 'citizen',
        district: 'Dhaka',
        displayName: 'Citizen One',
        email: 'citizen@example.com',
        emailVerified: true,
        idToken: 'mock-token',
      }),
      getAiClient: () => ({
        models: {
          generateContent: async (params) => {
            if (mode === '404_fallback_ok') {
              if (params.model === 'gemini-4-hydrogen') {
                const err = new Error('models/gemini-4-hydrogen NOT_FOUND') as Error & { status: number };
                err.status = 404;
                throw err;
              }
              return { text: JSON.stringify(validStructuredAnalysisPayload()) };
            }
            if (mode === 'malformed_json') {
              return { text: '{"category":"Family & Maintenance", "summary": ' };
            }
            if (mode === 'bad_enum') {
              return {
                text: JSON.stringify({ ...validOcrPayload(), documentType: 12345 }),
              };
            }
            const err = new Error('models/gemini-2.5-flash unavailable with AIzaSyLEAK999999999999') as Error & {
              status: number;
            };
            err.status = 503;
            throw err;
          },
        },
      }),
    });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // 20a: 404 on primary -> fallback to secondary returns 200 over Express
      mode = '404_fallback_ok';
      const okRes = await fetch(`${baseUrl}/api/ai/bangla-intake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock' },
        body: JSON.stringify({
          statement: 'My employer withheld 3 months of salary without explanation.',
          district: 'Dhaka',
          language: 'en',
        }),
      });
      assert.equal(okRes.status, 200);
      const okBody = (await okRes.json()) as { modelUsed?: string; fallbackTriggered?: boolean };
      assert.equal(okBody.modelUsed, 'gemini-3.1-flash-lite');
      assert.equal(okBody.fallbackTriggered, true);

      // 20b: Truncated JSON -> HTTP 502 AI_INVALID_RESPONSE
      mode = 'malformed_json';
      const badJsonRes = await fetch(`${baseUrl}/api/ai/bangla-intake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock' },
        body: JSON.stringify({
          statement: 'My employer withheld 3 months of salary without explanation.',
          district: 'Dhaka',
          language: 'en',
        }),
      });
      assert.equal(badJsonRes.status, 502);
      const badJsonBody = (await badJsonRes.json()) as { error?: string; code?: string };
      assert.equal(badJsonBody.code, 'AI_INVALID_RESPONSE');
      assert.equal(/gemini-/i.test(badJsonBody.error || ''), false);

      // 20c: Invalid OCR schema -> HTTP 502 (not spread raw into response!)
      mode = 'bad_enum';
      const pdfBase64 = Buffer.from('%PDF-1.7\n%test-document-payload\n').toString('base64');
      const badOcrRes = await fetch(`${baseUrl}/api/ai/document-ocr`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock' },
        body: JSON.stringify({
          fileName: 'evidence.pdf',
          mimeType: 'application/pdf',
          base64Data: pdfBase64,
          language: 'en',
        }),
      });
      assert.equal(badOcrRes.status, 502);

      // 20d: All 3 tiers fail -> HTTP 503 safe error with NO model name and NO API key leak
      mode = 'all_fail_leak_attempt';
      const failRes = await fetch(`${baseUrl}/api/ai/bangla-intake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer mock' },
        body: JSON.stringify({
          statement: 'My employer withheld 3 months of salary without explanation.',
          district: 'Dhaka',
          language: 'en',
        }),
      });
      assert.equal(failRes.status, 503);
      const failBody = (await failRes.json()) as { error?: string; retryable?: boolean };
      assert.equal(failBody.retryable, true);
      assert.equal(/gemini-|AIzaSy/i.test(failBody.error || ''), false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  // Scenario 21 & 22: Case creation & sequential case ID allocation protection!
  {
    let counterAllocations = 0;
    let persistedCases = 0;

    // Invalid AI analysis (bad category / missing summary / injected authority fields) MUST reject BEFORE allocateCaseCode!
    await assert.rejects(
      () =>
        executeValidatedCaseSubmission(
          {
            applicantUid: 'citizen_1',
            applicantName: 'Rahima Begum',
            district: 'Dhaka',
            category: 'Family & Maintenance',
            priority: 'High',
            title: 'Maintenance dispute',
            summary: 'Applicant requests legal aid for six months of unpaid family maintenance.',
            consentConfirmed: true,
            aiAnalysis: {
              ...validStructuredAnalysisPayload(),
              category: 'NotARealCategory',
            } as never,
          },
          {
            allocateCaseCode: async () => {
              counterAllocations += 1;
              return `JC-2026-${String(counterAllocations).padStart(6, '0')}`;
            },
            persistCase: async () => {
              persistedCases += 1;
              return { id: 'case_1', caseCode: 'JC-2026-000001' };
            },
          }
        ),
      AiResponseValidationError
    );
    assert.equal(counterAllocations, 0, 'Case ID counter must NOT increment when AI validation fails');
    assert.equal(persistedCases, 0, 'Case document must NOT persist when AI validation fails');

    // Invalid citizen summary (< 10 chars) MUST also reject BEFORE allocateCaseCode!
    await assert.rejects(
      () =>
        executeValidatedCaseSubmission(
          {
            applicantUid: 'citizen_1',
            applicantName: 'Rahima Begum',
            district: 'Dhaka',
            category: 'Family & Maintenance',
            priority: 'High',
            title: 'Test',
            summary: 'Short',
            consentConfirmed: true,
          },
          {
            allocateCaseCode: async () => {
              counterAllocations += 1;
              return 'JC-2026-000001';
            },
            persistCase: async () => {
              persistedCases += 1;
              return { id: 'case_1', caseCode: 'JC-2026-000001' };
            },
          }
        ),
      AiResponseValidationError
    );
    assert.equal(counterAllocations, 0);
    assert.equal(persistedCases, 0);

    // Valid citizen-confirmed case submission (including VoiceBridge 'Pending Officer Triage' metadata) allocates & strips authority keys
    let storedAiAnalysis: Record<string, unknown> | undefined;
    const validResult = await executeValidatedCaseSubmission(
      {
        applicantUid: 'citizen_1',
        applicantName: 'Rahima Begum',
        district: 'Dhaka',
        category: 'Family & Maintenance',
        priority: 'High',
        title: 'Maintenance and family support application',
        summary: 'Applicant states spouse stopped monthly family maintenance for two children.',
        consentConfirmed: true,
        aiAnalysis: {
          ...validStructuredAnalysisPayload(),
          riskLevel: 'Pending Officer Triage',
          applicantUid: 'spoofed-uid',
          eligibilityVerified: true,
        } as never,
      },
      {
        allocateCaseCode: async () => {
          counterAllocations += 1;
          return `JC-2026-${String(counterAllocations).padStart(6, '0')}`;
        },
        persistCase: async ({ sanitizedAiAnalysis, caseCode }) => {
          persistedCases += 1;
          storedAiAnalysis = sanitizedAiAnalysis as unknown as Record<string, unknown>;
          return { id: 'case_valid', caseCode };
        },
      }
    );
    assert.equal(counterAllocations, 1);
    assert.equal(persistedCases, 1);
    assert.equal(validResult.caseCode, 'JC-2026-000001');
    assert.equal(storedAiAnalysis?.needsHumanReview, true);
    assert.equal('applicantUid' in (storedAiAnalysis || {}), false);
    assert.equal('eligibilityVerified' in (storedAiAnalysis || {}), false);
  }

  // Sanity check safe client error scrubber
  {
    const err = new Error('models/gemini-4-hydrogen failed with AIzaSyDUMMYKEY123456');
    const safe = extractSafeClientAiError(err, 'AI fallback failed.');
    assert.equal(safe.statusCode, 502);
    assert.equal(/gemini-|AIzaSy/.test(safe.message), false);
  }
}

async function main() {
  await runFallbackAndErrorClassificationTests();
  await runAiResponseValidationAndCaseProtectionTests();
  console.log('ALL 22+ GEMINI FALLBACK & AI RESPONSE VALIDATION TESTS PASSED.');
}

main().catch((err) => {
  console.error('Gemini fallback/validation test suite failed:', err);
  process.exit(1);
});
