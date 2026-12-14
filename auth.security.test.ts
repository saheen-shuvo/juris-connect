import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { resolveInitialProfileRole } from './src/lib/permissions.ts';
import { BOOTSTRAPPED_ADMIN_EMAIL } from './src/lib/firebase.ts';
import { createApiApp } from './server/apiApp.ts';

console.log('Starting JurisConnect Auth Security & Staff Provisioning Tests...\n');

// 1. Verify initial profile role resolution invariants
assert(BOOTSTRAPPED_ADMIN_EMAIL, 'Bootstrapped admin email must be defined');

const nonAdminEmails = [
  'udc@gmail.com',
  'dlao@gmail.com',
  'lawyer@gmail.com',
  'chairman@gmail.com',
  'case@gmail.com',
  'mediator@gmail.com',
  'admin@gmail.com',
  'unauthorized.user@example.com',
];

for (const email of nonAdminEmails) {
  assert.equal(
    resolveInitialProfileRole({
      email,
      emailVerified: true,
      bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
    }),
    'citizen',
    `${email} must never receive a privileged role on profile creation`
  );
}

assert.equal(
  resolveInitialProfileRole({
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: false,
    bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
  }),
  'citizen',
  'Unverified bootstrapped admin email must still receive citizen role'
);

assert.equal(
  resolveInitialProfileRole({
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: true,
    bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
  }),
  'admin',
  'Verified bootstrapped admin email receives admin role'
);
console.log('PASS: Public registration & first-login role invariants verified.');

// 2. Static source audit on caseService.ts, demoConfig.ts, and firestore.rules
const caseServiceText = fs.readFileSync(
  path.resolve(process.cwd(), 'src/lib/caseService.ts'),
  'utf8'
);
const demoConfigText = fs.readFileSync(
  path.resolve(process.cwd(), 'src/lib/demoConfig.ts'),
  'utf8'
);
const rulesText = fs.readFileSync(
  path.resolve(process.cwd(), 'firestore.rules'),
  'utf8'
);

assert.equal(
  /DEMO_EMAIL_ROLE_MAP/.test(caseServiceText) || /DEMO_EMAIL_ROLE_MAP/.test(demoConfigText),
  false,
  'DEMO_EMAIL_ROLE_MAP must not appear in caseService.ts or demoConfig.ts'
);
assert.match(
  caseServiceText,
  /if\s*\(snap\.exists\(\)\)\s*\{[\s\S]*?return existingProfile;/,
  'ensureUserProfile must return existing profiles without overwriting role'
);
assert.match(
  rulesText,
  /request\.auth\.uid == userId\s*&&\s*incoming\(\)\.role == 'citizen'/,
  'firestore.rules must restrict self-creation to citizen role'
);
console.log('PASS: Static invariants verified for caseService.ts, demoConfig.ts, and firestore.rules.');

// 3. API integration tests for POST /api/admin/users/:uid/role (mocked Firebase REST + Auth)
async function testAdminRoleProvisioningEndpoint() {
  const originalFetch = globalThis.fetch;
  const targetUid = 'RXWebr10QsO79p1ZYIUBkc07lOe2';

  let mockCallerRole: 'citizen' | 'admin' = 'admin';
  let mockCallerEmail = BOOTSTRAPPED_ADMIN_EMAIL;
  let mockExistingDocStatus: 200 | 404 = 200;
  let lastCommitBody: { writes?: Array<Record<string, unknown>> } | null = null;
  const readLastCommitBody = (): { writes?: Array<Record<string, unknown>> } | null =>
    lastCommitBody;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith(`/documents/users/${targetUid}`) && init?.method === 'GET') {
      if (mockExistingDocStatus === 404) {
        return new Response(JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          name: `projects/test/databases/(default)/documents/users/${targetUid}`,
          fields: {
            uid: { stringValue: targetUid },
            displayName: { stringValue: 'UDC Candidate' },
            role: { stringValue: 'citizen' },
            district: { stringValue: 'Dhaka' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith(':commit') && init?.method === 'POST') {
      lastCommitBody = JSON.parse(String(init.body || '{}')) as {
        writes?: Array<Record<string, unknown>>;
      };
      return new Response(JSON.stringify({ writeResults: [{}, {}] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected fetch URL in test: ${url}`);
  }) as typeof fetch;

  const app = createApiApp({
    verifyOfficer: async (_req, allowedRoles) => {
      if (!allowedRoles.includes(mockCallerRole)) {
        return {
          ok: false,
          status: 403,
          error: 'Forbidden: Admin access required.',
        };
      }
      return {
        ok: true,
        uid: mockCallerRole === 'admin' ? 'admin_uid' : 'citizen_uid',
        email: mockCallerEmail,
        emailVerified: true,
        role: mockCallerRole,
        district: 'Dhaka',
        displayName: 'Test Caller',
        idToken: 'mock-id-token',
      };
    },
  });

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Case A: Non-admin caller blocked with 403
    mockCallerRole = 'citizen';
    mockCallerEmail = 'udc@gmail.com';
    const resForbidden = await originalFetch(`${baseUrl}/api/admin/users/${targetUid}/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token',
      },
      body: JSON.stringify({ newRole: 'udc' }),
    });
    assert.equal(resForbidden.status, 403, 'Non-admin caller must receive 403');
    console.log('PASS: Non-admin self-promotion rejected with 403.');

    // Case B: Non-bootstrapped admin cannot promote to admin
    mockCallerRole = 'admin';
    mockCallerEmail = 'secondary.admin@example.com';
    const resNonBootstrapped = await originalFetch(`${baseUrl}/api/admin/users/${targetUid}/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token',
      },
      body: JSON.stringify({ newRole: 'admin' }),
    });
    assert.equal(resNonBootstrapped.status, 403, 'Secondary admin cannot grant admin privileges');
    console.log('PASS: Secondary admin blocked from granting admin role (403).');

    // Case C: Bootstrapped admin promotes existing citizen profile (udc@gmail.com UID) to udc
    mockCallerRole = 'admin';
    mockCallerEmail = BOOTSTRAPPED_ADMIN_EMAIL;
    mockExistingDocStatus = 200;
    lastCommitBody = null;
    const resPromote = await originalFetch(`${baseUrl}/api/admin/users/${targetUid}/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token',
      },
      body: JSON.stringify({
        newRole: 'udc',
        district: 'Rajshahi',
        actorName: 'Primary Admin',
      }),
    });
    assert.equal(resPromote.status, 200, 'Admin promoting citizen -> udc must succeed');
    const promoteJson = (await resPromote.json()) as {
      ok: boolean;
      previousRole: string;
      newRole: string;
    };
    assert.equal(promoteJson.ok, true);
    assert.equal(promoteJson.previousRole, 'citizen');
    assert.equal(promoteJson.newRole, 'udc');
    const promoteCommit = readLastCommitBody();
    assert(promoteCommit?.writes && promoteCommit.writes.length >= 2);
    const userWrite = promoteCommit.writes[0] as {
      update?: { fields?: { role?: { stringValue?: string } } };
    };
    assert.equal(userWrite.update?.fields?.role?.stringValue, 'udc');
    console.log('PASS: Admin promotion of existing citizen profile to udc verified.');

    // Case D: Bootstrapped admin provisions missing profile (404 -> create with udc role)
    mockExistingDocStatus = 404;
    lastCommitBody = null;
    const resProvision = await originalFetch(`${baseUrl}/api/admin/users/${targetUid}/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token',
      },
      body: JSON.stringify({
        newRole: 'udc',
        displayName: 'Tariqul Hasan (UDC Kiosk)',
        district: 'Rajshahi',
        actorName: 'Primary Admin',
      }),
    });
    assert.equal(resProvision.status, 200, 'Admin provisioning missing profile must succeed');
    const provisionJson = (await resProvision.json()) as {
      ok: boolean;
      provisioned?: boolean;
      newRole: string;
    };
    assert.equal(provisionJson.ok, true);
    assert.equal(provisionJson.provisioned, true);
    assert.equal(provisionJson.newRole, 'udc');
    const provisionCommit = readLastCommitBody();
    assert(provisionCommit?.writes && provisionCommit.writes.length >= 2);
    const createWrite = provisionCommit.writes[0] as {
      currentDocument?: { exists?: boolean };
      update?: { fields?: { role?: { stringValue?: string }; uid?: { stringValue?: string } } };
      updateTransforms?: Array<{ fieldPath?: string; setToServerValue?: string }>;
    };
    assert.equal(createWrite.currentDocument?.exists, false);
    assert.equal(createWrite.update?.fields?.uid?.stringValue, targetUid);
    assert.equal(createWrite.update?.fields?.role?.stringValue, 'udc');
    const transformFields = (createWrite.updateTransforms || []).map((t) => t.fieldPath);
    assert(transformFields.includes('createdAt') && transformFields.includes('updatedAt'));
    console.log('PASS: Admin provisioning for missing Firestore profile (404) verified.');
  } finally {
    server.close();
    globalThis.fetch = originalFetch;
  }
}

await testAdminRoleProvisioningEndpoint();
console.log('\nALL AUTH SECURITY & STAFF PROVISIONING TESTS PASSED SUCCESSFULLY.');
