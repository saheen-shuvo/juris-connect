import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApiApp } from './server/apiApp.ts';
import {
  MAX_STORAGE_UPLOAD_BYTES,
  resolveAllowedStorageMimeType,
  sanitizeStorageFileName,
  verifyBufferMagicBytes,
} from './src/lib/storageValidation.ts';

/**
 * Firebase Storage Security Rules & Server-Authorized Proxy Test Suite
 *
 * Covers:
 * - Static assertions on hardened storage.rules
 * - Unit tests on MIME / path / magic-byte validation
 * - All 14 executable server upload & download authorization/integrity integration tests
 */
export interface StorageSecurityScenario {
  id: number;
  group: 'Authentication' | 'Case Upload Authorization' | 'Metadata & Path Integrity' | 'Validation & Resilience' | 'Document Download';
  name: string;
  expected: string;
}

export const STORAGE_SECURITY_SCENARIOS: StorageSecurityScenario[] = [
  { id: 1, group: 'Authentication', name: 'Unauthenticated upload is rejected (401)', expected: 'HTTP 401' },
  { id: 2, group: 'Case Upload Authorization', name: 'Citizen uploading to own authorized case succeeds (201)', expected: 'HTTP 201' },
  { id: 3, group: 'Case Upload Authorization', name: 'Citizen uploading to another citizen case is rejected before Storage write (403)', expected: 'HTTP 403' },
  { id: 4, group: 'Case Upload Authorization', name: 'Unassigned lawyer upload is rejected before Storage write (403)', expected: 'HTTP 403' },
  { id: 5, group: 'Case Upload Authorization', name: 'Authorized DLAO / filing UDC / assigned lawyer succeed (201); mediator & Resolved-case non-admin rejected (403)', expected: 'HTTP 201 / 403' },
  { id: 6, group: 'Metadata & Path Integrity', name: 'Forged caseOwnerUid metadata is ignored in Storage and Firestore', expected: 'HTTP 201 (applicantUid used)' },
  { id: 7, group: 'Metadata & Path Integrity', name: 'Forged uploadedByUid & role metadata are ignored', expected: 'HTTP 201 (auth.uid & verified role used)' },
  { id: 8, group: 'Metadata & Path Integrity', name: 'Client cannot choose arbitrary storagePath', expected: 'HTTP 201 (server cases/{caseId}/doc_... path)' },
  { id: 9, group: 'Validation & Resilience', name: 'MIME type spoofing (text/html, image/svg+xml, application/octet-stream) rejected (400)', expected: 'HTTP 400' },
  { id: 10, group: 'Validation & Resilience', name: 'Invalid file signature (HTML/MZ disguised as application/pdf) rejected (400)', expected: 'HTTP 400' },
  { id: 11, group: 'Validation & Resilience', name: 'Oversized (> 15 MB) upload rejected (413)', expected: 'HTTP 413' },
  { id: 12, group: 'Document Download', name: 'Authorized document download works (200) and unauthorized/SSRF/disguised downloads fail closed (401/403)', expected: 'HTTP 200 / 401 / 403' },
  { id: 13, group: 'Validation & Resilience', name: 'Failed Firestore commit triggers Storage DELETE cleanup compensation and leaves no document record', expected: 'HTTP 502 + DELETE called' },
  { id: 14, group: 'Validation & Resilience', name: 'VoiceBridge audio upload, OCR metadata persistence, and idempotent clientUploadId retry succeed', expected: 'HTTP 201 / 200 replay' },
];

function buildSamplePdfBytes(): Uint8Array {
  return new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
}

function buildSamplePngBytes(): Uint8Array {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
}

function buildSampleWavBytes(): Uint8Array {
  return new TextEncoder().encode('RIFF\x24\x00\x00\x00WAVEfmt ');
}

function runStaticStorageRulesChecks() {
  const rulesPath = path.resolve(process.cwd(), 'storage.rules');
  const rawRulesText = fs.readFileSync(rulesPath, 'utf8');
  const rulesText = rawRulesText
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');

  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /service firebase\.storage/);
  assert.match(rulesText, /match \/\{allPaths=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesText, /allow list: if false;/);
  assert.match(rulesText, /allow update, delete: if false;/);
  assert.match(rulesText, /request\.auth != null/);
  assert.match(rulesText, /15 \* 1024 \* 1024/);
  assert.match(rulesText, /request\.resource\.metadata\.uploadedByUid == request\.auth\.uid/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /allow get:[\s\S]*isBootstrappedAdmin\(\)/);

  // Critical P0 Fix 3.1 check: direct reads must NOT trust client-supplied caseOwnerUid or resource.metadata
  assert.doesNotMatch(rulesText, /caseOwnerUid/, 'storage.rules must not trust client-supplied caseOwnerUid metadata');
  assert.doesNotMatch(rulesText, /(?<!request\.)resource\.metadata\.uploadedByUid/, 'allow get must not rely on stored resource.metadata.uploadedByUid');
  assert.doesNotMatch(rulesText, /firestore\.get\(/, 'Must not invoke unsupported named-DB firestore.get in storage.rules');
  assert.doesNotMatch(rulesText, /firestore\.exists\(/, 'Must not invoke unsupported named-DB firestore.exists in storage.rules');
  assert.doesNotMatch(rulesText, /application\/octet-stream/);
  assert.doesNotMatch(rulesText, /text\/html/);
  assert.doesNotMatch(rulesText, /image\/svg\+xml/);
}

function runValidationUnitChecks() {
  assert.equal(resolveAllowedStorageMimeType({ name: 'kabinnama.pdf', type: 'application/pdf' }, 'document'), 'application/pdf');
  assert.equal(resolveAllowedStorageMimeType({ name: 'voice.webm', type: 'audio/webm;codecs=opus' }, 'audio'), 'audio/webm');
  assert.equal(resolveAllowedStorageMimeType({ name: 'voice.m4a', type: '' }, 'audio'), 'audio/mp4');
  assert.equal(resolveAllowedStorageMimeType({ name: 'payload.html', type: 'text/html' }, 'all'), null);
  assert.equal(resolveAllowedStorageMimeType({ name: 'xss.svg', type: 'image/svg+xml' }, 'all'), null);
  assert.equal(resolveAllowedStorageMimeType({ name: 'bin.exe', type: 'application/octet-stream' }, 'all'), null);

  assert.equal(sanitizeStorageFileName('../../secret..pdf'), 'secret_pdf');
  assert.ok(!sanitizeStorageFileName('my..doc<script>.pdf').includes('..'));

  assert.equal(verifyBufferMagicBytes(buildSamplePdfBytes(), 'application/pdf'), true);
  assert.equal(verifyBufferMagicBytes(buildSamplePngBytes(), 'image/png'), true);
  assert.equal(verifyBufferMagicBytes(buildSampleWavBytes(), 'audio/wav'), true);

  assert.equal(
    verifyBufferMagicBytes(new TextEncoder().encode('<html><script>alert(1)</script></html>'), 'application/pdf'),
    false
  );
  assert.equal(
    verifyBufferMagicBytes(new TextEncoder().encode('<svg onload=alert(1)>'), 'image/png'),
    false
  );
  assert.equal(
    verifyBufferMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]), 'application/pdf'),
    false
  );
  assert.equal(MAX_STORAGE_UPLOAD_BYTES, 15 * 1024 * 1024);
}

interface CapturedStorageUpload {
  caseId: string;
  objectName: string;
  storageMeta: Record<string, unknown>;
}

async function runUploadAndProxyIntegrationChecks() {
  const originalFetch = globalThis.fetch;
  const pdfBytes = buildSamplePdfBytes();
  const wavBytes = buildSampleWavBytes();
  const pdfBase64 = Buffer.from(pdfBytes).toString('base64');
  const wavBase64 = Buffer.from(wavBytes).toString('base64');

  const capturedStorageUploads: CapturedStorageUpload[] = [];
  const capturedStorageDeletes: string[] = [];
  const capturedCommits: Array<Record<string, unknown>> = [];
  const persistedDocs = new Map<string, Record<string, unknown>>();
  let forceCommitFailureForCase = '';

  const TOKEN_USERS: Record<
    string,
    { uid: string; email: string; role: string; displayName: string }
  > = {
    'token-citizen-a': { uid: 'citizen_a', email: 'citizena@example.com', role: 'citizen', displayName: 'Ayesha Rahman' },
    'token-citizen-b': { uid: 'citizen_b', email: 'citizenb@example.com', role: 'citizen', displayName: 'Babul Mia' },
    'token-udc-filer': { uid: 'udc_filer', email: 'udc1@example.com', role: 'udc', displayName: 'Kamal UDC' },
    'token-dlao-1': { uid: 'dlao_1', email: 'dlao@example.com', role: 'dlao', displayName: 'DLAO Dhaka' },
    'token-lawyer-assigned': { uid: 'lawyer_assigned', email: 'lawyer1@example.com', role: 'lawyer', displayName: 'Adv. Hasan' },
    'token-lawyer-unassigned': { uid: 'lawyer_unassigned', email: 'lawyer2@example.com', role: 'lawyer', displayName: 'Adv. Unassigned' },
    'token-mediator-assigned': { uid: 'mediator_assigned', email: 'mediator1@example.com', role: 'mediator', displayName: 'Mediator Karim' },
    'token-admin': { uid: 'admin_1', email: 'saheenshuvo182@gmail.com', role: 'admin', displayName: 'Primary Admin' },
  };

  function resolveCallerFromAuthHeader(authHeader: string | undefined) {
    const token = String(authHeader || '').replace(/^Bearer\s+|^Firebase\s+/i, '').trim();
    return TOKEN_USERS[token] || null;
  }

  // Mock external Google Identity, Firestore REST, and Firebase Storage REST endpoints
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    // 1. Firebase Auth accounts:lookup
    if (url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      const parsedBody = JSON.parse(String(init?.body || '{}')) as { idToken?: string };
      const caller = parsedBody.idToken ? TOKEN_USERS[parsedBody.idToken] : null;
      if (!caller) {
        return new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          users: [{ localId: caller.uid, email: caller.email, emailVerified: true }],
        }),
        { status: 200 }
      );
    }

    const headersObj = (init?.headers || {}) as Record<string, string>;
    const caller = resolveCallerFromAuthHeader(headersObj.Authorization || headersObj.authorization);

    // 2. Firestore /users/{uid}
    if (url.includes('/documents/users/')) {
      if (!caller) return new Response('Unauthorized', { status: 401 });
      return new Response(
        JSON.stringify({
          fields: {
            role: { stringValue: caller.role },
            displayName: { stringValue: caller.displayName },
          },
        }),
        { status: 200 }
      );
    }

    // 3. Firestore /documents/cases/{caseId}/documents/{docId}
    const docMatch = url.match(/\/documents\/cases\/([^/]+)\/documents\/([^/?]+)$/);
    if (docMatch) {
      const targetCaseId = decodeURIComponent(docMatch[1]);
      const targetDocId = decodeURIComponent(docMatch[2]);

      if (!caller) return new Response('Unauthorized', { status: 401 });
      if (caller.uid === 'citizen_b' || caller.uid === 'lawyer_unassigned') {
        return new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED' } }), { status: 403 });
      }

      if (targetCaseId === 'case_A' && targetDocId === 'doc_1') {
        return new Response(
          JSON.stringify({
            fields: {
              fileName: { stringValue: 'kabinnama.pdf' },
              documentTitle: { stringValue: 'Kabinnama Copy' },
              mimeType: { stringValue: 'application/pdf' },
              sizeBytes: { integerValue: String(pdfBytes.length) },
              storagePath: { stringValue: 'cases/case_A/doc_1_kabinnama.pdf' },
              downloadUrl: {
                stringValue:
                  'https://firebasestorage.googleapis.com/v0/b/jurisconnect-4abc0.firebasestorage.app/o/cases%2Fcase_A%2Fdoc_1_kabinnama.pdf?alt=media&token=secret-storage-token',
              },
            },
          }),
          { status: 200 }
        );
      }

      if (targetCaseId === 'case_A' && targetDocId === 'doc_ssrf') {
        return new Response(
          JSON.stringify({
            fields: {
              fileName: { stringValue: 'evil.pdf' },
              documentTitle: { stringValue: 'Tampered' },
              mimeType: { stringValue: 'application/pdf' },
              sizeBytes: { integerValue: '100' },
              storagePath: { stringValue: 'cases/case_A/doc_ssrf_evil.pdf' },
              downloadUrl: { stringValue: 'https://evil.example.com/steal-ssrf' },
            },
          }),
          { status: 200 }
        );
      }

      if (targetCaseId === 'case_A' && targetDocId === 'doc_html_disguise') {
        return new Response(
          JSON.stringify({
            fields: {
              fileName: { stringValue: 'xss.pdf' },
              documentTitle: { stringValue: 'XSS Disguise' },
              mimeType: { stringValue: 'application/pdf' },
              sizeBytes: { integerValue: '40' },
              storagePath: { stringValue: 'cases/case_A/doc_html_disguise_xss.pdf' },
              downloadUrl: {
                stringValue:
                  'https://firebasestorage.googleapis.com/v0/b/jurisconnect-4abc0.firebasestorage.app/o/cases%2Fcase_A%2Fdoc_html_disguise_xss.pdf?alt=media&token=abc',
              },
            },
          }),
          { status: 200 }
        );
      }

      const key = `${targetCaseId}/${targetDocId}`;
      const existing = persistedDocs.get(key);
      if (existing) {
        return new Response(JSON.stringify({ fields: existing }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: { status: 'NOT_FOUND' } }), { status: 404 });
    }

    // 4. Firestore /documents/cases/{caseId}
    const caseMatch = url.match(/\/documents\/cases\/([^/?]+)$/);
    if (caseMatch) {
      const targetCaseId = decodeURIComponent(caseMatch[1]);
      if (!caller) return new Response('Unauthorized', { status: 401 });

      const caseStatus = targetCaseId === 'case_resolved' ? 'Resolved' : 'Under Review';
      const isParticipant =
        caller.uid === 'citizen_a' ||
        caller.uid === 'udc_filer' ||
        caller.uid === 'lawyer_assigned' ||
        caller.uid === 'mediator_assigned' ||
        ['dlao', 'chairman', 'case_support', 'admin'].includes(caller.role);

      if (!isParticipant) {
        return new Response(JSON.stringify({ error: { status: 'PERMISSION_DENIED' } }), { status: 403 });
      }

      return new Response(
        JSON.stringify({
          fields: {
            caseCode: { stringValue: targetCaseId === 'case_resolved' ? 'JC-2026-000099' : 'JC-2026-000001' },
            applicantUid: { stringValue: 'citizen_a' },
            filedByUid: { stringValue: 'udc_filer' },
            assignedLawyerUid: { stringValue: 'lawyer_assigned' },
            assignedMediatorUid: { stringValue: 'mediator_assigned' },
            attachedDocCount: { integerValue: '1' },
            title: { stringValue: 'Maintenance Support Application' },
            category: { stringValue: 'Family & Maintenance' },
            district: { stringValue: 'Dhaka' },
            status: { stringValue: caseStatus },
            priority: { stringValue: 'High' },
            summary: { stringValue: 'Citizen requesting lawful family maintenance and documentation verification.' },
          },
        }),
        { status: 200 }
      );
    }

    // 5. Firestore :commit
    if (url.endsWith('/documents:commit') && init?.method === 'POST') {
      const payload = JSON.parse(String(init.body || '{}')) as {
        writes?: Array<{
          update?: { name?: string; fields?: Record<string, Record<string, string>> };
        }>;
      };
      const firstUpdateName = payload.writes?.[0]?.update?.name || '';
      if (forceCommitFailureForCase && firstUpdateName.includes(`/cases/${forceCommitFailureForCase}/`)) {
        return new Response(JSON.stringify({ error: { message: 'Injected Firestore commit outage' } }), {
          status: 500,
        });
      }
      capturedCommits.push(payload as Record<string, unknown>);
      for (const write of payload.writes || []) {
        const match = write.update?.name?.match(/\/documents\/cases\/([^/]+)\/documents\/([^/]+)$/);
        if (match && write.update?.fields) {
          persistedDocs.set(`${match[1]}/${match[2]}`, write.update.fields);
        }
      }
      return new Response(JSON.stringify({ writeResults: [] }), { status: 200 });
    }

    // 6. Firebase Storage multipart upload
    if (
      url.startsWith('https://firebasestorage.googleapis.com/v0/b/jurisconnect-4abc0.firebasestorage.app/o?name=') &&
      init?.method === 'POST'
    ) {
      const parsed = new URL(url);
      const objectName = decodeURIComponent(parsed.searchParams.get('name') || '');
      const rawBody = Buffer.isBuffer(init.body)
        ? init.body.toString('utf8')
        : String(init.body || '');
      const jsonMatch = rawBody.match(/Content-Type: application\/json[^\r\n]*\r\n\r\n(\{[\s\S]*?\})\r\n--/);
      const storageMeta = jsonMatch ? (JSON.parse(jsonMatch[1]) as Record<string, unknown>) : {};
      const caseMatchObj = objectName.match(/^cases\/([^/]+)\//);
      capturedStorageUploads.push({
        caseId: caseMatchObj?.[1] || '',
        objectName,
        storageMeta,
      });
      return new Response(
        JSON.stringify({
          name: objectName,
          downloadTokens: 'server-generated-download-token',
        }),
        { status: 200 }
      );
    }

    // 7. Firebase Storage compensation DELETE
    if (
      url.startsWith('https://firebasestorage.googleapis.com/v0/b/jurisconnect-4abc0.firebasestorage.app/o/') &&
      init?.method === 'DELETE'
    ) {
      const parsed = new URL(url);
      const encodedName = parsed.pathname.split('/o/')[1] || '';
      capturedStorageDeletes.push(decodeURIComponent(encodedName));
      return new Response(null, { status: 204 });
    }

    // 8. Firebase Storage GET downloads
    if (url.startsWith('https://firebasestorage.googleapis.com/v0/b/jurisconnect-4abc0.firebasestorage.app/o/cases%2Fcase_A%2Fdoc_1_kabinnama.pdf')) {
      return new Response(Buffer.from(pdfBytes), {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      });
    }

    if (url.startsWith('https://firebasestorage.googleapis.com/v0/b/jurisconnect-4abc0.firebasestorage.app/o/cases%2Fcase_A%2Fdoc_html_disguise_xss.pdf')) {
      return new Response(Buffer.from('<script>alert(1)</script>'), {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      });
    }

    return new Response('Not mocked', { status: 404 });
  }) as typeof fetch;

  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    // Test 1: Unauthenticated upload -> 401
    const unauthUpload = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'nid.pdf', mimeType: 'application/pdf', base64Data: pdfBase64 }),
    });
    assert.equal(unauthUpload.status, 401, 'Test 1: Unauthenticated upload must return 401');

    // Test 2: Citizen uploading to own authorized case -> 201 + no raw downloadUrl leaked
    const citizenUpload = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-citizen-a',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileName: 'kabinnama_copy.pdf',
        mimeType: 'application/pdf',
        base64Data: pdfBase64,
        documentTitle: 'Kabinnama Copy',
      }),
    });
    assert.equal(citizenUpload.status, 201, 'Test 2: Citizen upload to own case must succeed with 201');
    const citizenBody = (await citizenUpload.json()) as Record<string, unknown>;
    assert.equal(citizenBody.caseOwnerUid, 'citizen_a');
    assert.equal(citizenBody.uploadedByUid, 'citizen_a');
    assert.equal(citizenBody.uploadedByRole, 'citizen');
    assert.equal(citizenBody.downloadUrl, undefined, 'Test 2: Raw downloadUrl token must NOT be returned');
    assert.match(String(citizenBody.storagePath), /^cases\/case_A\/doc_/);

    const uploadsBeforeDeniedTests = capturedStorageUploads.length;

    // Test 3: Citizen B uploading to Citizen A case -> 403 BEFORE Storage upload
    const citizenBUpload = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-citizen-b',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fileName: 'spoof.pdf', mimeType: 'application/pdf', base64Data: pdfBase64 }),
    });
    assert.equal(citizenBUpload.status, 403, 'Test 3: Unrelated citizen upload must return 403');
    assert.equal(capturedStorageUploads.length, uploadsBeforeDeniedTests, 'Test 3: Must reject before Storage write');

    // Test 4: Unassigned lawyer uploading to case -> 403 BEFORE Storage upload
    const unassignedLawyerUpload = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-lawyer-unassigned',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fileName: 'brief.pdf', mimeType: 'application/pdf', base64Data: pdfBase64 }),
    });
    assert.equal(unassignedLawyerUpload.status, 403, 'Test 4: Unassigned lawyer upload must return 403');
    assert.equal(capturedStorageUploads.length, uploadsBeforeDeniedTests, 'Test 4: Must reject before Storage write');

    // Test 5: Authorized staff (DLAO), filing UDC, and assigned lawyer succeed; mediator & Resolved non-admin fail (403)
    for (const [label, tok] of [
      ['DLAO', 'token-dlao-1'],
      ['UDC filer', 'token-udc-filer'],
      ['Assigned lawyer', 'token-lawyer-assigned'],
    ] as const) {
      const okRes = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: `${label.replace(/\s+/g, '_')}.pdf`, mimeType: 'application/pdf', base64Data: pdfBase64 }),
      });
      assert.equal(okRes.status, 201, `Test 5: ${label} upload must return 201`);
    }

    const uploadsBeforeRoleBlocks = capturedStorageUploads.length;
    const mediatorUpload = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-mediator-assigned', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'mediation.pdf', mimeType: 'application/pdf', base64Data: pdfBase64 }),
    });
    assert.equal(mediatorUpload.status, 403, 'Test 5: Mediator cannot upload case documents (attachedDocCount blocked)');
    const resolvedUpload = await originalFetch(`${baseUrl}/api/storage/documents/case_resolved`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-citizen-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'late.pdf', mimeType: 'application/pdf', base64Data: pdfBase64 }),
    });
    assert.equal(resolvedUpload.status, 403, 'Test 5: Non-admin upload on Resolved case must return 403');
    assert.equal(capturedStorageUploads.length, uploadsBeforeRoleBlocks);

    // Tests 6, 7, 8: Forged caseOwnerUid, forged uploadedByUid, forged role, and arbitrary storagePath are ignored
    const uploadIdxBeforeSpoof = capturedStorageUploads.length;
    const commitIdxBeforeSpoof = capturedCommits.length;
    const spoofAttemptRes = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-dlao-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'legal_memo.pdf',
        mimeType: 'application/pdf',
        base64Data: pdfBase64,
        caseId: 'case_OTHER',
        caseOwnerUid: 'attacker_forged_owner',
        uploadedByUid: 'attacker_forged_uploader',
        uploadedByRole: 'admin',
        actorUid: 'attacker_forged_actor',
        storagePath: 'staff/internal/arbitrary_override.pdf',
        downloadUrl: 'https://evil.example.com/override',
      }),
    });
    assert.equal(spoofAttemptRes.status, 201, 'Tests 6-8: Server overrides forged metadata safely and creates doc');
    const spoofBody = (await spoofAttemptRes.json()) as Record<string, unknown>;
    assert.equal(spoofBody.caseId, 'case_A');
    assert.equal(spoofBody.caseOwnerUid, 'citizen_a', 'Test 6: Forged caseOwnerUid must be ignored');
    assert.equal(spoofBody.uploadedByUid, 'dlao_1', 'Test 7: Forged uploadedByUid must be ignored');
    assert.equal(spoofBody.uploadedByRole, 'dlao', 'Test 7: Forged role must be ignored');
    assert.match(String(spoofBody.storagePath), /^cases\/case_A\/doc_[a-zA-Z0-9_-]+_legal_memo\.pdf$/, 'Test 8: Server chooses storagePath');

    const capturedUpload = capturedStorageUploads[uploadIdxBeforeSpoof];
    assert.ok(capturedUpload);
    assert.deepEqual((capturedUpload.storageMeta as { metadata?: Record<string, string> }).metadata, {
      caseId: 'case_A',
      caseOwnerUid: 'citizen_a',
      uploadedByUid: 'dlao_1',
      uploadedByRole: 'dlao',
    });
    assert.match(capturedUpload.objectName, /^cases\/case_A\/doc_/);

    const capturedCommit = capturedCommits[commitIdxBeforeSpoof] as {
      writes?: Array<{ update?: { fields?: Record<string, { stringValue?: string }> } }>;
    };
    const commitFields = capturedCommit.writes?.[0]?.update?.fields;
    assert.equal(commitFields?.caseOwnerUid?.stringValue, 'citizen_a');
    assert.equal(commitFields?.uploadedByUid?.stringValue, 'dlao_1');
    assert.equal(commitFields?.uploadedByRole?.stringValue, 'dlao');

    // Test 9: MIME type spoofing rejected -> 400
    for (const [badName, badMime] of [
      ['xss.html', 'text/html'],
      ['vec.svg', 'image/svg+xml'],
      ['bin.exe', 'application/octet-stream'],
    ] as const) {
      const badMimeRes = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
        method: 'POST',
        headers: { Authorization: 'Bearer token-citizen-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: badName, mimeType: badMime, base64Data: pdfBase64 }),
      });
      assert.equal(badMimeRes.status, 400, `Test 9: Disallowed MIME ${badMime} must return 400`);
    }

    // Test 10: Invalid file signature (HTML / MZ disguised as application/pdf) -> 400
    const htmlAsPdfBase64 = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const mzAsPdfBase64 = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]).toString('base64');
    for (const badPayload of [htmlAsPdfBase64, mzAsPdfBase64]) {
      const sigRes = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
        method: 'POST',
        headers: { Authorization: 'Bearer token-citizen-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'disguised.pdf', mimeType: 'application/pdf', base64Data: badPayload }),
      });
      assert.equal(sigRes.status, 400, 'Test 10: Disguised magic bytes must return 400');
    }

    // Test 11: Oversized (> 15 MB) upload -> 413
    const oversizedBuf = Buffer.alloc(15 * 1024 * 1024 + 64, 0x20);
    Buffer.from('%PDF-1.7\n').copy(oversizedBuf, 0);
    const oversizedBase64 = oversizedBuf.toString('base64');
    const oversizedRes = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-citizen-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'huge.pdf', mimeType: 'application/pdf', base64Data: oversizedBase64 }),
    });
    assert.equal(oversizedRes.status, 413, 'Test 11: Oversized >15 MB upload must return 413');

    // Test 12: Existing authorized document download (`GET /api/storage/documents/:caseId/:docId`) + SSRF/XSS fail-closed
    const unauthGet = await originalFetch(`${baseUrl}/api/storage/documents/case_A/doc_1`);
    assert.equal(unauthGet.status, 401);
    const citizenBGet = await originalFetch(`${baseUrl}/api/storage/documents/case_A/doc_1`, {
      headers: { Authorization: 'Bearer token-citizen-b' },
    });
    assert.equal(citizenBGet.status, 403);
    const unassignedLawyerGet = await originalFetch(`${baseUrl}/api/storage/documents/case_A/doc_1`, {
      headers: { Authorization: 'Bearer token-lawyer-unassigned' },
    });
    assert.equal(unassignedLawyerGet.status, 403);
    const dlaoGet = await originalFetch(`${baseUrl}/api/storage/documents/case_A/doc_1`, {
      headers: { Authorization: 'Bearer token-dlao-1' },
    });
    assert.equal(dlaoGet.status, 200);
    assert.equal(dlaoGet.headers.get('content-type'), 'application/pdf');
    assert.equal(dlaoGet.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(dlaoGet.headers.get('cache-control'), 'private, no-store');
    assert.equal(dlaoGet.headers.get('content-security-policy'), 'sandbox');
    assert.equal(Buffer.from(await dlaoGet.arrayBuffer()).toString('utf8'), Buffer.from(pdfBytes).toString('utf8'));
    const assignedGet = await originalFetch(`${baseUrl}/api/storage/documents/case_A/doc_1`, {
      headers: { Authorization: 'Bearer token-lawyer-assigned' },
    });
    assert.equal(assignedGet.status, 200);
    const ssrfGet = await originalFetch(`${baseUrl}/api/storage/documents/case_A/doc_ssrf`, {
      headers: { Authorization: 'Bearer token-dlao-1' },
    });
    assert.equal(ssrfGet.status, 403);
    const disguiseGet = await originalFetch(`${baseUrl}/api/storage/documents/case_A/doc_html_disguise`, {
      headers: { Authorization: 'Bearer token-dlao-1' },
    });
    assert.equal(disguiseGet.status, 403);

    // Test 13: Failed Firestore commit executes compensating Storage DELETE & writes no doc record
    forceCommitFailureForCase = 'case_fail_commit';
    const deletesBefore = capturedStorageDeletes.length;
    const failCommitRes = await originalFetch(`${baseUrl}/api/storage/documents/case_fail_commit`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-citizen-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'evidence.pdf',
        mimeType: 'application/pdf',
        base64Data: pdfBase64,
        clientUploadId: 'fail_commit_id_01',
      }),
    });
    forceCommitFailureForCase = '';
    assert.equal(failCommitRes.status, 502, 'Test 13: Failed Firestore commit must return 502');
    assert.equal(capturedStorageDeletes.length, deletesBefore + 1, 'Test 13: Compensation DELETE must be invoked');
    assert.equal(
      persistedDocs.has('case_fail_commit/doc_fail_commit_id_01'),
      false,
      'Test 13: Failed commit must leave zero Firestore document record'
    );

    // Test 14: VoiceBridge audio upload + OCR metadata persistence + idempotent retry via clientUploadId
    const audioUploadRes = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-citizen-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'voicebridge-intake.wav',
        mimeType: 'audio/wav',
        base64Data: wavBase64,
        documentTitle: 'VoiceBridge Audio (Sylheti)',
        ocrResult: {
          documentType: 'VoiceIntake',
          summary: 'Citizen recorded intake statement.',
          extractedTextSnippet: 'Claim regarding unpaid maintenance.',
          confidence: 'Moderate',
        },
        clientUploadId: 'voice_upload_001',
      }),
    });
    assert.equal(audioUploadRes.status, 201, 'Test 14: VoiceBridge audio upload must succeed with 201');
    const audioBody = (await audioUploadRes.json()) as Record<string, unknown>;
    assert.equal(audioBody.id, 'doc_voice_upload_001');
    assert.equal(audioBody.mimeType, 'audio/wav');
    assert.equal(audioBody.ocrConfidence, 'Moderate');

    const uploadsBeforeRetry = capturedStorageUploads.length;
    const replayRes = await originalFetch(`${baseUrl}/api/storage/documents/case_A`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-citizen-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'voicebridge-intake.wav',
        mimeType: 'audio/wav',
        base64Data: wavBase64,
        clientUploadId: 'voice_upload_001',
      }),
    });
    assert.equal(replayRes.status, 200, 'Test 14: Idempotent retry returns 200');
    const replayBody = (await replayRes.json()) as Record<string, unknown>;
    assert.equal(replayBody.idempotentReplay, true);
    assert.equal(replayBody.downloadUrl, undefined);
    assert.equal(capturedStorageUploads.length, uploadsBeforeRetry, 'Test 14: Idempotent retry must not re-upload to Storage');
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function main() {
  assert.equal(STORAGE_SECURITY_SCENARIOS.length, 14, 'Expected all 14 Storage upload/download security scenarios');
  runStaticStorageRulesChecks();
  runValidationUnitChecks();
  await runUploadAndProxyIntegrationChecks();
  console.log('PASS: storage.rules static assertions, validation unit tests, and 14 server-authorized upload/download security tests passed.');
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1]) &&
  process.argv[1].endsWith('storage.rules.test.ts');

if (isDirectExecution) {
  main().catch((err) => {
    console.error('FAIL:', err);
    process.exit(1);
  });
}
