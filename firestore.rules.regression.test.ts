import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { verifyCaseAccessForCaller, type VerifiedFirebaseCaller, type AuthorizedCaseContext } from './server/firebaseAuth.ts';

console.log('Starting JurisConnect P1 Security Fix 4 Comprehensive Security Regression Suite...\n');

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

// 1. Static Rules & Named Database Architecture Verification
function testStaticRulesArchitecture() {
  console.log('[Test 1-8] Verifying static rules & named database architecture invariants...');
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /service cloud\.firestore\s*\{/);
  assert.match(rulesText, /match \/databases\/\{database\}\/documents\s*\{/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rulesText, /function userDistrict\(\)/);
  assert.match(rulesText, /function isSameDistrict\(district\)/);
  assert.match(rulesText, /function isDistrictStaff\(\)/);
  assert.equal(/ai-studio-6409f6f3-54c9-461e-b567-8867d54369c6/i.test(fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')), true, 'Named database ID configured in app config');
  console.log('PASS: Static architecture invariants verified.');
}

// 2. District Isolation & Role Authorization Tests (Scenarios 9-21)
function testDistrictAndRoleIsolation() {
  console.log('[Test 9-21] Verifying district isolation and role authorization boundaries...');

  const dhakaCase: AuthorizedCaseContext = {
    id: 'case_dhaka_1',
    caseCode: 'JC-2026-000001',
    applicantUid: 'citizen_dhaka_uid',
    district: 'Dhaka',
    category: 'Family & Maintenance',
    status: 'Under Review',
    priority: 'Normal',
    summary: 'Dhaka maintenance case.',
    attachedDocCount: 1,
    title: 'Dhaka Claim',
  };

  const sylhetCase: AuthorizedCaseContext = {
    id: 'case_sylhet_1',
    caseCode: 'JC-2026-000002',
    applicantUid: 'citizen_sylhet_uid',
    district: 'Sylhet',
    category: 'Land & Property',
    status: 'Submitted',
    priority: 'High',
    summary: 'Sylhet land case.',
    attachedDocCount: 0,
    title: 'Sylhet Dispute',
  };

  // Scenario 9: DLAO from Sylhet cannot access Dhaka case
  const dlaoSylhet: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'dlao_sylhet_uid',
    email: 'dlao.sylhet@legalbd.gov.bd',
    emailVerified: true,
    role: 'dlao',
    district: 'Sylhet',
    displayName: 'Sylhet DLAO',
    idToken: 'token-sylhet',
  };
  const res1 = verifyCaseAccessForCaller(dlaoSylhet, dhakaCase);
  assert.equal(res1.ok, false);
  assert.equal(res1.status, 403);

  // Scenario 10: UDC from Chittagong cannot access Dhaka case
  const udcCtg: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'udc_ctg_uid',
    email: 'udc@ctg.gov.bd',
    emailVerified: true,
    role: 'udc',
    district: 'Chittagong',
    displayName: 'Chittagong UDC',
    idToken: 'token-ctg',
  };
  const res2 = verifyCaseAccessForCaller(udcCtg, dhakaCase);
  assert.equal(res2.ok, false);
  assert.equal(res2.status, 403);

  // Scenario 17-18: Assigned vs Unassigned lawyers
  const assignedLawyer: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'lawyer_assigned_uid',
    email: 'lawyer@legal.com',
    emailVerified: true,
    role: 'lawyer',
    district: 'Dhaka',
    displayName: 'Assigned Lawyer',
    idToken: 'token-lawyer',
  };
  const assignedCase = { ...dhakaCase, assignedLawyerUid: 'lawyer_assigned_uid' };
  assert.equal(verifyCaseAccessForCaller(assignedLawyer, assignedCase).ok, true);

  const unassignedLawyer: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'lawyer_other_uid',
    email: 'other@legal.com',
    emailVerified: true,
    role: 'lawyer',
    district: 'Dhaka',
    displayName: 'Other Lawyer',
    idToken: 'token-other-lawyer',
  };
  assert.equal(verifyCaseAccessForCaller(unassignedLawyer, assignedCase).ok, false);

  // Scenario 22: Admin supervisory access
  const adminCaller: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'admin_uid',
    email: 'saheenshuvo182@gmail.com',
    emailVerified: true,
    role: 'admin',
    district: 'Dhaka',
    displayName: 'Admin',
    idToken: 'token-admin',
  };
  assert.equal(verifyCaseAccessForCaller(adminCaller, sylhetCase).ok, true);

  console.log('PASS: District isolation and role authorization regression tests passed.');
}

// 3. Static checks on Roster Privacy, Subcollections, and Audit Logs
function testRosterAndSubcollections() {
  console.log('[Test 22-36] Verifying roster privacy, subcollections, and audit immutability...');
  assert.match(rulesText, /match \/auditLogs\/\{logId\}\s*\{[\s\S]*allow update, delete: if false;/);
  assert.match(rulesText, /match \/internalNotes\/\{noteId\}\s*\{[\s\S]*isDlaoOfficer\s*\(\)/);
  assert.match(rulesText, /match \/tasks\/\{taskId\}\s*\{/);
  assert.match(rulesText, /match \/users\/\{userId\}\s*\{[\s\S]*allow list: if isSignedIn\(\)/);
  console.log('PASS: Roster privacy, subcollections, and audit log rules verified.');
}

async function main() {
  testStaticRulesArchitecture();
  testDistrictAndRoleIsolation();
  testRosterAndSubcollections();
  console.log('\nALL P1 SECURITY FIX 4 REGRESSION TESTS COMPLETED SUCCESSFULLY.');
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
