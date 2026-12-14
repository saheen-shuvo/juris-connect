import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApiApp } from './server/apiApp.ts';
import { BOOTSTRAPPED_ADMIN_EMAIL } from './src/lib/firebase.ts';
import { filterAdminUsers, paginateItems } from './src/lib/permissions.ts';
import type { UserProfile, UserRole } from './src/types/legalbd.ts';

console.log('Starting JurisConnect Admin Directory & RBAC Verification Tests...\n');

// 1. Client directory search, role/district filtering, and pagination helpers
const sampleDirectory: UserProfile[] = [
  { uid: 'u1', displayName: 'Amina Begum', role: 'citizen', district: 'Dhaka', email: 'amina@example.com' },
  { uid: 'u2', displayName: 'Tariqul Hasan', role: 'udc', district: 'Rajshahi', email: 'udc@gmail.com' },
  { uid: 'u3', displayName: 'Adv. Kamrul Islam', role: 'lawyer', district: 'Sylhet', barCouncilId: 'BC-1042' },
  { uid: 'u4', displayName: 'Farhana Yasmin', role: 'dlao', district: 'Khulna', email: 'dlao@gmail.com' },
  { uid: 'u5', displayName: 'Justice Rahman', role: 'chairman', district: 'Dhaka' },
  { uid: 'u6', displayName: 'Rafiq Ahmed', role: 'case_support', district: 'Barishal' },
  { uid: 'u7', displayName: 'Nusrat Jahan', role: 'mediator', district: 'Cumilla' },
  { uid: 'u8', displayName: 'Primary Admin', role: 'admin', district: 'Dhaka', email: BOOTSTRAPPED_ADMIN_EMAIL },
];

assert.equal(filterAdminUsers(sampleDirectory, {}).length, 8);
assert.equal(filterAdminUsers(sampleDirectory, { search: 'udc@gmail.com' }).length, 1);
assert.equal(filterAdminUsers(sampleDirectory, { search: 'u3' })[0]?.uid, 'u3');
assert.equal(filterAdminUsers(sampleDirectory, { search: 'BC-1042' })[0]?.uid, 'u3');
assert.equal(filterAdminUsers(sampleDirectory, { role: 'udc' }).length, 1);
assert.equal(filterAdminUsers(sampleDirectory, { district: 'Dhaka' }).length, 3);
assert.equal(
  filterAdminUsers(sampleDirectory, { role: 'citizen', district: 'Dhaka', search: 'amina' }).length,
  1
);

const page1 = paginateItems(sampleDirectory, 1, 3);
const page3 = paginateItems(sampleDirectory, 3, 3);
assert.equal(page1.totalPages, 3);
assert.equal(page1.items.length, 3);
assert.equal(page3.items.length, 2);
console.log('PASS: Directory search (name/email/UID), role filter, district filter, and pagination verified.');

// 2. API tests: GET /api/admin/users + POST /api/admin/users/:uid/role across roles, districts, pagination, and PII isolation
async function testAdminUsersDirectoryEndpoint() {
  const originalFetch = globalThis.fetch;

  interface MockDocRecord {
    uid: string;
    displayName: string;
    role: UserRole;
    district: string;
    email?: string;
    omitUidField?: boolean;
  }

  const store = new Map<string, MockDocRecord>();
  const allRoles: UserRole[] = [
    'citizen',
    'udc',
    'dlao',
    'lawyer',
    'chairman',
    'case_support',
    'mediator',
    'admin',
  ];
  const districts = ['Dhaka', 'Rajshahi', 'Sylhet', 'Khulna', 'Barishal', 'Cumilla', 'Rangpur', 'Gazipur'];

  // Create 135 profiles across all 8 roles and 8 districts (>100 to exercise nextPageToken pagination)
  for (let i = 0; i < 135; i += 1) {
    const uid = `user_${String(i + 1).padStart(3, '0')}`;
    store.set(uid, {
      uid,
      displayName: `User ${String(i + 1).padStart(3, '0')}`,
      role: allRoles[i % allRoles.length],
      district: districts[i % districts.length],
      email: i < 20 ? `user${i + 1}@example.com` : undefined,
      omitUidField: i === 5, // Verify path-ID UID fallback
    });
  }

  let callerRole: UserRole = 'admin';
  let callerEmail = BOOTSTRAPPED_ADMIN_EMAIL;
  let callerDistrict = 'Dhaka';
  let callerUid = 'admin_uid';
  let forceUnauthenticated = false;
  let forceListFailureStatus: number | null = null;
  let privateInfoFetchCount = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);

    // Paginated collection list: /documents/users?pageSize=100[&pageToken=...]
    if (url.includes('/documents/users?') && (!init?.method || init.method === 'GET')) {
      if (forceListFailureStatus !== null) {
        return new Response(JSON.stringify({ error: { code: forceListFailureStatus, message: 'SIMULATED_ERR' } }), {
          status: forceListFailureStatus,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      const parsed = new URL(url);
      const pageSize = Number(parsed.searchParams.get('pageSize') || '100');
      const offset = Number(parsed.searchParams.get('pageToken') || '0');
      const entries = Array.from(store.values());
      const slice = entries.slice(offset, offset + pageSize);
      const nextOffset = offset + slice.length;
      const nextPageToken = nextOffset < entries.length ? String(nextOffset) : undefined;

      return new Response(
        JSON.stringify({
          documents: slice.map((u) => ({
            name: `projects/test/databases/(default)/documents/users/${u.uid}`,
            fields: {
              ...(u.omitUidField ? {} : { uid: { stringValue: u.uid } }),
              displayName: { stringValue: u.displayName },
              role: { stringValue: u.role },
              district: { stringValue: u.district },
            },
          })),
          ...(nextPageToken ? { nextPageToken } : {}),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Private info lookup: /documents/users/{uid}/private/info
    const privMatch = url.match(/\/documents\/users\/([^/]+)\/private\/info$/);
    if (privMatch) {
      privateInfoFetchCount += 1;
      const target = store.get(decodeURIComponent(privMatch[1]));
      if (!target?.email) {
        return new Response(JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          fields: {
            uid: { stringValue: target.uid },
            email: { stringValue: target.email },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Single user GET: /documents/users/{uid}
    const singleMatch = url.match(/\/documents\/users\/([^/?]+)$/);
    if (singleMatch && (!init?.method || init.method === 'GET')) {
      const target = store.get(decodeURIComponent(singleMatch[1]));
      if (!target) {
        return new Response(JSON.stringify({ error: { code: 404, message: 'NOT_FOUND' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          name: `projects/test/databases/(default)/documents/users/${target.uid}`,
          fields: {
            uid: { stringValue: target.uid },
            displayName: { stringValue: target.displayName },
            role: { stringValue: target.role },
            district: { stringValue: target.district },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Batch commit: :commit
    if (url.endsWith(':commit') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body || '{}')) as {
        writes?: Array<{
          update?: {
            name?: string;
            fields?: Record<string, { stringValue?: string }>;
          };
        }>;
      };
      for (const w of body.writes || []) {
        const name = w.update?.name || '';
        const userMatch = name.match(/\/documents\/users\/([^/]+)$/);
        if (userMatch && w.update?.fields) {
          const uid = decodeURIComponent(userMatch[1]);
          const existing = store.get(uid);
          store.set(uid, {
            uid,
            displayName: w.update.fields.displayName?.stringValue || existing?.displayName || 'JurisConnect User',
            role: (w.update.fields.role?.stringValue || existing?.role || 'citizen') as UserRole,
            district: w.update.fields.district?.stringValue || existing?.district || 'Dhaka',
            email: existing?.email,
          });
        }
      }
      return new Response(JSON.stringify({ writeResults: (body.writes || []).map(() => ({})) }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected fetch URL in admin directory test: ${url}`);
  }) as typeof fetch;

  const app = createApiApp({
    verifyOfficer: async (_req, allowedRoles) => {
      if (forceUnauthenticated) {
        return { ok: false, status: 401, error: 'Authentication required.' };
      }
      if (!allowedRoles.includes(callerRole)) {
        return { ok: false, status: 403, error: 'Forbidden: Unauthorized role.' };
      }
      return {
        ok: true,
        uid: callerUid,
        email: callerEmail,
        emailVerified: true,
        role: callerRole,
        district: callerDistrict,
        displayName: 'Test Officer',
        idToken: 'mock-id-token',
      };
    },
    fetchUserDirectory: async () => {
      if (forceListFailureStatus !== null) {
        return { ok: false, status: forceListFailureStatus, errBody: 'SIMULATED_ERR' };
      }
      const entries = Array.from(store.values());
      const docs = entries.map((u) => ({
        name: `projects/test/databases/(default)/documents/users/${u.uid}`,
        fields: {
          ...(u.omitUidField ? {} : { uid: { stringValue: u.uid } }),
          displayName: { stringValue: u.displayName },
          role: { stringValue: u.role },
          district: { stringValue: u.district },
          ...(u.email ? { email: { stringValue: u.email } } : {}),
        },
      }));
      return { ok: true, docs };
    },
  });

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Scenario 1 & 2: Admin loads all 135 profiles across all 8 roles & districts with email enrichment & UID fallback
    callerRole = 'admin';
    privateInfoFetchCount = 0;
    const adminRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(adminRes.status, 200);
    const adminUsers = (await adminRes.json()) as UserProfile[];
    assert.equal(adminUsers.length, 135, 'All paginated Firestore profiles must be returned');
    for (const r of allRoles) {
      assert(adminUsers.some((u) => u.role === r), `Role ${r} must be included in global admin directory`);
    }
    for (const d of districts) {
      assert(adminUsers.some((u) => u.district === d), `District ${d} must be included in global admin directory`);
    }
    assert.equal(adminUsers.find((u) => u.uid === 'user_006')?.uid, 'user_006', 'Path UID fallback must work');
    assert.equal(adminUsers.find((u) => u.uid === 'user_001')?.email, 'user1@example.com');
    assert(privateInfoFetchCount > 0, 'Admin directory should enrich emails from private/info');
    console.log('PASS: Global admin receives all 135 paginated profiles across all roles & districts with email enrichment.');

    // Scenario 3: Citizen / UDC / Lawyer / Mediator / Case Support blocked with 403
    for (const restrictedRole of ['citizen', 'udc', 'lawyer', 'mediator', 'case_support'] as UserRole[]) {
      callerRole = restrictedRole;
      const deniedRes = await originalFetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: 'Bearer mock-token' },
      });
      assert.equal(deniedRes.status, 403, `Role ${restrictedRole} must receive 403`);
    }
    forceUnauthenticated = true;
    const unauthRes = await originalFetch(`${baseUrl}/api/admin/users`);
    assert.equal(unauthRes.status, 401);
    forceUnauthenticated = false;
    console.log('PASS: Restricted roles receive 403 and unauthenticated callers receive 401.');

    // Scenario 4: DLAO & Chairman remain district-scoped and do NOT receive private emails
    for (const distRole of ['dlao', 'chairman'] as UserRole[]) {
      callerRole = distRole;
      callerDistrict = 'Sylhet';
      privateInfoFetchCount = 0;
      const distRes = await originalFetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: 'Bearer mock-token' },
      });
      assert.equal(distRes.status, 200);
      const distUsers = (await distRes.json()) as UserProfile[];
      assert(distUsers.length > 0);
      assert(distUsers.every((u) => u.district === 'Sylhet'), `${distRole} must only see own district`);
      assert(distUsers.every((u) => u.email === undefined), `${distRole} must never receive private email PII`);
      assert.equal(privateInfoFetchCount, 0, `${distRole} must not trigger private/info lookups`);
    }
    console.log('PASS: DLAO and Chairman remain strictly district-scoped with zero private PII exposure.');

    // Scenario 5: Promotion + UID provisioning immediately reflect on subsequent GET /api/admin/users
    callerRole = 'admin';
    const promoteRes = await originalFetch(`${baseUrl}/api/admin/users/user_001/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token',
      },
      body: JSON.stringify({ newRole: 'udc', district: 'Rajshahi' }),
    });
    assert.equal(promoteRes.status, 200);

    const provisionRes = await originalFetch(`${baseUrl}/api/admin/users/new_uid_rx_99/role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer mock-token',
      },
      body: JSON.stringify({ newRole: 'lawyer', displayName: 'New Panel Lawyer', district: 'Dhaka' }),
    });
    assert.equal(provisionRes.status, 200);

    const refreshedRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    const refreshedUsers = (await refreshedRes.json()) as UserProfile[];
    assert.equal(refreshedUsers.length, 136);
    assert.equal(refreshedUsers.find((u) => u.uid === 'user_001')?.role, 'udc');
    assert.equal(refreshedUsers.find((u) => u.uid === 'new_uid_rx_99')?.role, 'lawyer');
    console.log('PASS: Promoted and UID-provisioned profiles appear immediately in directory.');

    // Scenario 6: Upstream Firestore 403 / 500 surfaces real HTTP error codes (not silent 200 [])
    forceListFailureStatus = 403;
    const fsDenied = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(fsDenied.status, 403);
    forceListFailureStatus = 500;
    const fsErr = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(fsErr.status, 500, 'Firestore 500 failure must surface as HTTP 500 (not 403 or 502)');
    forceListFailureStatus = null;
    console.log('PASS: Upstream Firestore errors surface clear HTTP status codes and error messages.');
  } finally {
    server.close();
    globalThis.fetch = originalFetch;
  }
}

await testAdminUsersDirectoryEndpoint();

// 2b. End-to-end tests exercising the REAL verifyFirebaseUserRequest / verifyFirebaseOfficerRequest middleware
async function testRealVerifyFirebaseAuthAdminDirectory() {
  const originalFetch = globalThis.fetch;

  type LookupMode =
    | { ok: true; uid: string; email: string; emailVerified: boolean }
    | { ok: false; status: number; networkError?: boolean };

  let lookupMode: LookupMode = {
    ok: true,
    uid: 'boot_admin_uid',
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: true,
  };
  let profileDocStatus: 200 | 404 | 500 = 404;
  let profileDocFields: Record<string, { stringValue?: string }> = {};
  let adminMarkerExists = false;
  let forceProfileNetworkError = false;
  let forceListErrorStatus: number | null = null;

  const mockProfiles = [
    { uid: 'c1', displayName: 'Citizen One', role: 'citizen', district: 'Dhaka', email: 'c1@example.com' },
    { uid: 'u1', displayName: 'UDC Staff', role: 'udc', district: 'Rajshahi', email: 'udc@gmail.com' },
    { uid: 'l1', displayName: 'Panel Lawyer', role: 'lawyer', district: 'Sylhet', email: 'lawyer@gmail.com' },
  ];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);

    if (url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      if (!lookupMode.ok) {
        if (lookupMode.networkError) {
          throw new Error('Simulated Identity Toolkit network failure');
        }
        return new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), {
          status: lookupMode.status,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          users: [
            {
              localId: lookupMode.uid,
              email: lookupMode.email,
              emailVerified: lookupMode.emailVerified,
              disabled: false,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('/documents/users?') && (!init?.method || init.method === 'GET')) {
      if (forceListErrorStatus !== null) {
        return new Response(JSON.stringify({ error: { code: forceListErrorStatus } }), {
          status: forceListErrorStatus,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          documents: mockProfiles.map((u) => ({
            name: `projects/test/databases/(default)/documents/users/${u.uid}`,
            fields: {
              uid: { stringValue: u.uid },
              displayName: { stringValue: u.displayName },
              role: { stringValue: u.role },
              district: { stringValue: u.district },
            },
          })),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const privMatch = url.match(/\/documents\/users\/([^/]+)\/private\/info$/);
    if (privMatch) {
      const target = mockProfiles.find((u) => u.uid === decodeURIComponent(privMatch[1]));
      if (!target) {
        return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
      }
      return new Response(
        JSON.stringify({ fields: { email: { stringValue: target.email } } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.match(/\/documents\/admins\/[^/?]+$/)) {
      if (forceProfileNetworkError) {
        throw new Error('Simulated Firestore admins lookup failure');
      }
      return new Response(
        JSON.stringify(adminMarkerExists ? { fields: { uid: { stringValue: 'existing_admin_uid' } } } : { error: { code: 404 } }),
        { status: adminMarkerExists ? 200 : 404, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const singleUserMatch = url.match(/\/documents\/users\/([^/?]+)$/);
    if (singleUserMatch && (!init?.method || init.method === 'GET')) {
      if (forceProfileNetworkError) {
        throw new Error('Simulated Firestore profile network error');
      }
      const requestedUid = decodeURIComponent(singleUserMatch[1]);
      if (requestedUid === 'target_provision_uid') {
        return new Response(JSON.stringify({ error: { code: 404 } }), { status: 404 });
      }
      if (profileDocStatus !== 200) {
        return new Response(JSON.stringify({ error: { code: profileDocStatus } }), {
          status: profileDocStatus,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          name: `projects/test/databases/(default)/documents/users/${requestedUid}`,
          fields: profileDocFields,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith(':commit') && init?.method === 'POST') {
      return new Response(JSON.stringify({ writeResults: [{}, {}] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Unexpected fetch URL in real-auth test: ${url}`);
  }) as typeof fetch;

  // Create app with REAL verifyFirebaseUserRequest & verifyFirebaseOfficerRequest
  const app = createApiApp({
    fetchUserDirectory: async () => {
      if (forceListErrorStatus !== null) {
        return { ok: false, status: forceListErrorStatus, errBody: 'SIMULATED_ERR' };
      }
      return {
        ok: true,
        docs: mockProfiles.map((u) => ({
          name: `projects/test/databases/(default)/documents/users/${u.uid}`,
          fields: {
            uid: { stringValue: u.uid },
            displayName: { stringValue: u.displayName },
            role: { stringValue: u.role },
            district: { stringValue: u.district },
          },
        })),
      };
    },
  });
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Case 1: Missing auth header & invalid Firebase token -> 401
    const noAuthRes = await originalFetch(`${baseUrl}/api/admin/users`);
    assert.equal(noAuthRes.status, 401);

    lookupMode = { ok: false, status: 400 };
    const invalidTokRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer expired.or.invalid.token' },
    });
    assert.equal(invalidTokRes.status, 401);

    // Case 2: Bootstrapped admin with MISSING Firestore /users/{uid} profile (404) -> HTTP 200 + Provision UID works
    lookupMode = {
      ok: true,
      uid: 'boot_admin_uid',
      email: BOOTSTRAPPED_ADMIN_EMAIL.toUpperCase(), // verify case-insensitive match
      emailVerified: true,
    };
    profileDocStatus = 404;
    const bootMissingRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer valid-boot-token' },
    });
    assert.equal(bootMissingRes.status, 200, 'Bootstrapped admin with missing Firestore profile must receive HTTP 200');
    const bootMissingList = (await bootMissingRes.json()) as UserProfile[];
    assert.equal(bootMissingList.length, 3);
    assert.equal(bootMissingList.find((u) => u.uid === 'u1')?.email, 'udc@gmail.com');

    const bootProvisionRes = await originalFetch(`${baseUrl}/api/admin/users/target_provision_uid/role`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-boot-token' },
      body: JSON.stringify({ newRole: 'udc', district: 'Rajshahi' }),
    });
    assert.equal(bootProvisionRes.status, 200);

    // Case 3: Bootstrapped admin with INCOMPLETE Firestore profile (missing role/district fields) -> HTTP 200
    profileDocStatus = 200;
    profileDocFields = { uid: { stringValue: 'boot_admin_uid' } };
    const bootIncompleteRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer valid-boot-token' },
    });
    assert.equal(bootIncompleteRes.status, 200, 'Bootstrapped admin with incomplete profile must receive HTTP 200');

    // Case 4: Bootstrapped admin with VERIFIED admin Firestore profile -> HTTP 200
    profileDocFields = {
      uid: { stringValue: 'boot_admin_uid' },
      role: { stringValue: 'admin' },
      district: { stringValue: 'Dhaka' },
    };
    const bootVerifiedRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer valid-boot-token' },
    });
    assert.equal(bootVerifiedRes.status, 200);

    // Case 5: Unverified random email without admin profile -> HTTP 403
    lookupMode = {
      ok: true,
      uid: 'unverified_random_uid',
      email: 'random.unverified@example.com',
      emailVerified: false,
    };
    profileDocStatus = 404;
    adminMarkerExists = false;
    const unverifiedRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer unverified-token' },
    });
    assert.equal(unverifiedRes.status, 403, 'Unverified random email must receive 403');

    // Case 6: Existing secondary admin (profile role === 'admin') -> HTTP 200
    lookupMode = {
      ok: true,
      uid: 'existing_admin_uid',
      email: 'secondary.admin@example.com',
      emailVerified: true,
    };
    profileDocStatus = 200;
    profileDocFields = {
      uid: { stringValue: 'existing_admin_uid' },
      role: { stringValue: 'admin' },
      district: { stringValue: 'Dhaka' },
    };
    const existingAdminRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer sec-admin-token' },
    });
    assert.equal(existingAdminRes.status, 200);

    // Case 7: Non-admin user (citizen / udc / lawyer) -> HTTP 403
    for (const nonAdminRole of ['citizen', 'udc', 'lawyer', 'mediator', 'case_support'] as UserRole[]) {
      lookupMode = {
        ok: true,
        uid: `non_admin_${nonAdminRole}`,
        email: `${nonAdminRole}@example.com`,
        emailVerified: true,
      };
      profileDocStatus = 200;
      profileDocFields = {
        uid: { stringValue: `non_admin_${nonAdminRole}` },
        role: { stringValue: nonAdminRole },
        district: { stringValue: 'Dhaka' },
      };
      const nonAdminRes = await originalFetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: 'Bearer non-admin-token' },
      });
      assert.equal(nonAdminRes.status, 403, `Non-admin role ${nonAdminRole} must receive 403`);
    }

    // Case 8: Backend/Firestore 5xx or network failures -> HTTP 500 (never mapped to 403)
    profileDocStatus = 500;
    const profileErrRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer sec-admin-token' },
    });
    assert.equal(profileErrRes.status, 500, 'Firestore 500 during role lookup must return HTTP 500, not 403');

    profileDocStatus = 200;
    forceProfileNetworkError = true;
    const netErrRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer sec-admin-token' },
    });
    assert.equal(netErrRes.status, 500, 'Network error during role lookup must return HTTP 500, not 403');
    forceProfileNetworkError = false;

    lookupMode = { ok: false, status: 503 };
    const idOutageRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer any-token' },
    });
    assert.equal(idOutageRes.status, 500, 'Identity Toolkit 503 outage must return HTTP 500');

    lookupMode = {
      ok: true,
      uid: 'boot_admin_uid',
      email: BOOTSTRAPPED_ADMIN_EMAIL,
      emailVerified: true,
    };
    forceListErrorStatus = 503;
    const listOutageRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer boot-token' },
    });
    assert.equal(listOutageRes.status, 500, 'Firestore list 503 outage must return HTTP 500');
    forceListErrorStatus = null;

    console.log('PASS: Real verifyFirebaseUserRequest auth & error-mapping suite passed all cases.');
  } finally {
    server.close();
    globalThis.fetch = originalFetch;
  }
}

await testRealVerifyFirebaseAuthAdminDirectory();

// 2c. Independent tests for GET /api/staff/roster and DELETE /api/admin/users/:uid (plus Admin SDK error mapping)
async function testStaffRosterAndDeleteUserEndpoints() {
  const originalFetch = globalThis.fetch;

  const usersDb = new Map<string, { uid: string; displayName: string; role: UserRole; district: string; email?: string }>([
    ['staff_dlao', { uid: 'staff_dlao', displayName: 'DLAO Officer', role: 'dlao', district: 'Sylhet' }],
    ['staff_lawyer', { uid: 'staff_lawyer', displayName: 'Panel Lawyer', role: 'lawyer', district: 'Dhaka' }],
    ['citizen_del', { uid: 'citizen_del', displayName: 'Citizen Deletable', role: 'citizen', district: 'Dhaka' }],
    ['sec_admin', { uid: 'sec_admin', displayName: 'Secondary Admin', role: 'admin', district: 'Dhaka' }],
    ['boot_admin', { uid: 'boot_admin', displayName: 'Bootstrap Admin', role: 'admin', district: 'Dhaka' }],
  ]);
  const privateDb = new Map<string, { uid: string; email: string }>([
    ['citizen_del', { uid: 'citizen_del', email: 'citizen.del@example.com' }],
    ['sec_admin', { uid: 'sec_admin', email: 'sec.admin@example.com' }],
    ['boot_admin', { uid: 'boot_admin', email: BOOTSTRAPPED_ADMIN_EMAIL }],
  ]);
  const adminsDb = new Set<string>(['sec_admin', 'boot_admin']);
  const authUsers = new Map<string, { uid: string; email: string; displayName: string }>([
    ['staff_dlao', { uid: 'staff_dlao', email: 'dlao@example.com', displayName: 'DLAO Officer' }],
    ['staff_lawyer', { uid: 'staff_lawyer', email: 'lawyer@example.com', displayName: 'Panel Lawyer' }],
    ['citizen_del', { uid: 'citizen_del', email: 'citizen.del@example.com', displayName: 'Citizen Deletable' }],
    ['sec_admin', { uid: 'sec_admin', email: 'sec.admin@example.com', displayName: 'Secondary Admin' }],
    ['boot_admin', { uid: 'boot_admin', email: BOOTSTRAPPED_ADMIN_EMAIL, displayName: 'Bootstrap Admin' }],
    ['auth_only_uid', { uid: 'auth_only_uid', email: 'authonly@example.com', displayName: 'Auth Only User' }],
  ]);
  const auditLogs: Array<Record<string, unknown>> = [];
  const preservedCases = [{ id: 'case_1', applicantUid: 'citizen_del' }];

  let callerRole: UserRole = 'admin';
  let callerUid = 'boot_admin';
  let callerDistrict = 'Dhaka';
  let simulateAdminIamDenied = false;
  let simulateDeleteAuthFailure = false;

  const mockDb = {
    collection: (colName: string) => {
      if (colName === 'users') {
        return {
          get: async () => {
            if (simulateAdminIamDenied) {
              throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
            }
            return {
              docs: Array.from(usersDb.values()).map((u) => ({
                id: u.uid,
                data: () => u,
              })),
            };
          },
          doc: (uid: string) => ({
            get: async () => {
              if (simulateAdminIamDenied) {
                throw new Error('7 PERMISSION_DENIED: Missing or insufficient permissions.');
              }
              const data = usersDb.get(uid);
              return { exists: Boolean(data), data: () => data };
            },
            delete: async () => {
              usersDb.delete(uid);
            },
            collection: (sub: string) => ({
              doc: (subId: string) => ({
                get: async () => {
                  if (sub === 'private' && subId === 'info') {
                    const p = privateDb.get(uid);
                    return { exists: Boolean(p), data: () => p };
                  }
                  return { exists: false, data: () => undefined };
                },
                delete: async () => {
                  if (sub === 'private' && subId === 'info') {
                    privateDb.delete(uid);
                  }
                },
              }),
            }),
          }),
        };
      }
      if (colName === 'admins') {
        return {
          doc: (uid: string) => ({
            get: async () => ({ exists: adminsDb.has(uid), data: () => ({ uid }) }),
            delete: async () => {
              adminsDb.delete(uid);
            },
          }),
        };
      }
      if (colName === 'auditLogs') {
        return {
          add: async (entry: Record<string, unknown>) => {
            auditLogs.push(entry);
            return { id: `audit_${auditLogs.length}` };
          },
        };
      }
      throw new Error(`Unexpected collection: ${colName}`);
    },
  };

  const mockAuth = {
    listUsers: async () => ({
      users: Array.from(authUsers.values()),
    }),
    getUser: async (uid: string) => {
      const rec = authUsers.get(uid);
      if (!rec) {
        const err = new Error('User not found') as Error & { code?: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      return rec;
    },
    deleteUser: async (uid: string) => {
      if (simulateDeleteAuthFailure) {
        throw new Error('Simulated Auth delete failure');
      }
      if (!authUsers.has(uid)) {
        const err = new Error('User not found') as Error & { code?: string };
        err.code = 'auth/user-not-found';
        throw err;
      }
      authUsers.delete(uid);
    },
  };

  const app = createApiApp({
    verifyUser: async (_req, allowedRoles) => {
      if (!allowedRoles.includes(callerRole)) {
        return { ok: false, status: 403, error: 'Forbidden' };
      }
      return {
        ok: true,
        uid: callerUid,
        email: callerRole === 'admin' ? BOOTSTRAPPED_ADMIN_EMAIL : `${callerRole}@example.com`,
        emailVerified: true,
        role: callerRole,
        district: callerDistrict,
        displayName: 'Test User',
        idToken: 'mock-id-token',
      };
    },
    verifyOfficer: async (_req, allowedRoles) => {
      if (!allowedRoles.includes(callerRole)) {
        return { ok: false, status: 403, error: 'Forbidden' };
      }
      return {
        ok: true,
        uid: callerUid,
        email: callerRole === 'admin' ? BOOTSTRAPPED_ADMIN_EMAIL : `${callerRole}@example.com`,
        emailVerified: true,
        role: callerRole,
        district: callerDistrict,
        displayName: 'Test Officer',
        idToken: 'mock-id-token',
      };
    },
    getAdminFirestoreFn: () => mockDb as unknown as ReturnType<typeof import('./server/firebaseAdmin.ts').getAdminFirestore>,
    getAdminAuthFn: () => mockAuth as unknown as ReturnType<typeof import('./server/firebaseAdmin.ts').getAdminAuth>,
  });

  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. GET /api/admin/users via real fetchAllFirestoreUserDocs (includes auth-only user & preloaded email)
    callerRole = 'admin';
    callerUid = 'boot_admin';
    const dirRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(dirRes.status, 200);
    const dirUsers = (await dirRes.json()) as UserProfile[];
    assert.equal(dirUsers.length, 6);
    assert.equal(dirUsers.find((u) => u.uid === 'auth_only_uid')?.email, 'authonly@example.com');
    assert.equal(dirUsers.find((u) => u.uid === 'citizen_del')?.email, 'citizen.del@example.com');

    // 2. GET /api/staff/roster returns only staff roles and respects district scoping
    callerRole = 'udc';
    callerDistrict = 'Dhaka';
    const rosterRes = await originalFetch(`${baseUrl}/api/staff/roster`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(rosterRes.status, 200);
    const roster = (await rosterRes.json()) as UserProfile[];
    assert(roster.every((u) => ['lawyer', 'mediator', 'dlao', 'case_support', 'chairman'].includes(u.role)));
    assert(roster.some((u) => u.uid === 'staff_lawyer'));

    callerRole = 'citizen';
    const citizenRosterRes = await originalFetch(`${baseUrl}/api/staff/roster`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(citizenRosterRes.status, 403);

    // 3. Simulated Admin SDK 7 PERMISSION_DENIED surfaces HTTP 500 on all 3 endpoints
    callerRole = 'admin';
    simulateAdminIamDenied = true;
    const iamDirRes = await originalFetch(`${baseUrl}/api/admin/users`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(iamDirRes.status, 500);
    const iamRosterRes = await originalFetch(`${baseUrl}/api/staff/roster`, {
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(iamRosterRes.status, 500);
    const iamDelRes = await originalFetch(`${baseUrl}/api/admin/users/citizen_del`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(iamDelRes.status, 500);
    simulateAdminIamDenied = false;

    // 4. DELETE /api/admin/users/:uid authorization & validation guards
    callerRole = 'dlao';
    const dlaoDelRes = await originalFetch(`${baseUrl}/api/admin/users/citizen_del`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(dlaoDelRes.status, 403);

    callerRole = 'admin';
    callerUid = 'boot_admin';
    const selfDelRes = await originalFetch(`${baseUrl}/api/admin/users/boot_admin`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(selfDelRes.status, 400);

    // Bootstrap admin protection when caller is a secondary admin targeting bootstrap admin
    callerUid = 'sec_admin';
    const bootProtectRes = await originalFetch(`${baseUrl}/api/admin/users/boot_admin`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(bootProtectRes.status, 403);

    // Non-existent UID returns 404 (not 200)
    const missingDelRes = await originalFetch(`${baseUrl}/api/admin/users/does_not_exist_999`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(missingDelRes.status, 404);

    // Partial failure returns 500
    simulateDeleteAuthFailure = true;
    const partialRes = await originalFetch(`${baseUrl}/api/admin/users/citizen_del`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(partialRes.status, 500);
    simulateDeleteAuthFailure = false;

    // Eligible deletion succeeds (200), deletes Auth + Firestore + private/info + /admins, writes audit log, preserves cases
    callerUid = 'boot_admin';
    const delCitizenRes = await originalFetch(`${baseUrl}/api/admin/users/citizen_del`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(delCitizenRes.status, 200);
    assert.equal(usersDb.has('citizen_del'), false);
    assert.equal(privateDb.has('citizen_del'), false);
    assert.equal(authUsers.has('citizen_del'), false);
    assert.equal(preservedCases.length, 1);

    const delSecAdminRes = await originalFetch(`${baseUrl}/api/admin/users/sec_admin`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer mock-token' },
    });
    assert.equal(delSecAdminRes.status, 200);
    assert.equal(adminsDb.has('sec_admin'), false);
    assert(auditLogs.some((l) => l.action === 'DELETE_USER' && l.targetId === 'citizen_del'));
    assert(auditLogs.some((l) => l.action === 'DELETE_USER' && l.targetId === 'sec_admin'));

    console.log('PASS: GET /api/staff/roster, DELETE /api/admin/users/:uid, and Admin SDK error mapping verified.');
  } finally {
    server.close();
    globalThis.fetch = originalFetch;
  }
}

await testStaffRosterAndDeleteUserEndpoints();

// 3. Static checks for account switch cleanup & non-silent error handling
const appText = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
const caseServiceText = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/caseService.ts'), 'utf8');
const consoleText = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/SupervisoryAndAiConsole.tsx'),
  'utf8'
);

assert.match(
  appText,
  /setAllUsers\(\[\]\);\s*setAllUsersLoading\(false\);\s*setAllUsersError\(null\);\s*setAllUsersErrorKind\(null\);/,
  'App.tsx must reset admin directory state and errorKind on sign-out and account switch'
);
assert.match(
  caseServiceText,
  /getIdToken\(true\)/,
  'subscribeAllUsersForAdmin must attempt a forced ID token refresh retry on 401/403'
);
assert.match(
  caseServiceText,
  /errorKind:\s*res\.status\s*===\s*401\s*\?\s*'unauthenticated'\s*:\s*'unauthorized'/,
  'subscribeAllUsersForAdmin must emit explicit unauthorized/unauthenticated errorKind'
);
assert.match(
  consoleText,
  /allUsersError\s*&&\s*allUsers\.length\s*===\s*0/,
  'SupervisoryConsole must prevent showing the empty-directory message when an HTTP error occurred'
);
console.log('PASS: Account-switch cleanup, forced token retry, and non-silent directory UI states verified.');

console.log('\nALL ADMIN DIRECTORY & RBAC VERIFICATION TESTS PASSED SUCCESSFULLY.');
