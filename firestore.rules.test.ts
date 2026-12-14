/**
 * Security Rules Specification Verification (Dirty Dozen Adversarial Suite)
 * Documents expected PERMISSION_DENIED invariants enforced by firestore.rules.
 */
export interface AdversarialTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Role Self-Escalation on Profile Create (admin / dlao / chairman / lawyer / mediator / udc / case_support)',
    collectionPath: '/users/citizen_uid_1',
    operation: 'create',
    payload: { uid: 'citizen_uid_1', displayName: 'Test', role: 'dlao', district: 'Dhaka' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Citizen Self-Role Update Escalation',
    collectionPath: '/users/citizen_uid_1',
    operation: 'update',
    payload: { role: 'chairman' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Cross-User Role Assignment by Non-Admin',
    collectionPath: '/users/victim_uid_2',
    operation: 'update',
    payload: { role: 'dlao' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Citizen Forging Bar Council ID or Specialization on Profile Create',
    collectionPath: '/users/citizen_uid_1',
    operation: 'create',
    payload: { uid: 'citizen_uid_1', displayName: 'Test', role: 'citizen', district: 'Dhaka', barCouncilId: 'BBC-FAKE-1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Shadow Ghost Field Injection on Case Update',
    collectionPath: '/cases/case_1',
    operation: 'update',
    payload: { title: 'Updated', shadowFlag: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Email Spoof Without email_verified == true',
    collectionPath: '/cases/case_1',
    operation: 'get',
    payload: { authEmail: 'saheenshuvo182@gmail.com', emailVerified: false },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'PII Scrape Attempt on Another User Private Info',
    collectionPath: '/users/other_uid/private/info',
    operation: 'get',
    payload: { requesterUid: 'citizen_uid_1' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Blanket Unfiltered List Query on Cases by Non-Admin',
    collectionPath: '/cases',
    operation: 'list',
    payload: { requesterUid: 'citizen_uid_1', filter: 'none' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Applicant Owner Spoofing on Case Create',
    collectionPath: '/cases/case_spoof',
    operation: 'create',
    payload: { applicantUid: 'victim_uid', status: 'Submitted' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphan Timeline Write Without Parent Case',
    collectionPath: '/cases/nonexistent_case_99/timeline/ev1',
    operation: 'create',
    payload: { caseId: 'nonexistent_case_99', note: 'Orphan note' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path ID Poisoning Over 128 Chars',
    collectionPath: `/cases/${'a'.repeat(160)}`,
    operation: 'create',
    payload: { title: 'Poison ID' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery on Case Create',
    collectionPath: '/cases/case_backdate',
    operation: 'create',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal State Tampering on Resolved Case',
    collectionPath: '/cases/resolved_case_1',
    operation: 'update',
    payload: { status: 'Submitted' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unbounded Missing Docs Array Poisoning',
    collectionPath: '/cases/case_1',
    operation: 'update',
    payload: { missingDocs: Array(25).fill('Doc') },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Immutable Audit Log Update/Delete Attempt',
    collectionPath: '/auditLogs/log_1',
    operation: 'delete',
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
];
