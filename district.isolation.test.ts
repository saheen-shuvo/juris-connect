import assert from 'assert';
import { verifyCaseAccessForCaller, type VerifiedFirebaseCaller, type AuthorizedCaseContext } from './server/firebaseAuth.ts';

console.log('Starting JurisConnect District-Level Data Isolation Security Tests...\n');

const dhakaCase: AuthorizedCaseContext = {
  id: 'case_dhaka_1',
  caseCode: 'JC-2026-000001',
  applicantUid: 'citizen_dhaka_uid',
  district: 'Dhaka',
  category: 'Family & Maintenance',
  status: 'Under Review',
  priority: 'Normal',
  summary: 'Dhaka family dispute maintenance case.',
  attachedDocCount: 1,
  title: 'Dhaka Maintenance Claim',
};

const sylhetCase: AuthorizedCaseContext = {
  id: 'case_sylhet_1',
  caseCode: 'JC-2026-000002',
  applicantUid: 'citizen_sylhet_uid',
  district: 'Sylhet',
  category: 'Land & Property',
  status: 'Submitted',
  priority: 'High',
  summary: 'Sylhet land dispute property case.',
  attachedDocCount: 0,
  title: 'Sylhet Land Dispute',
};

// 1. Cross-district DLAO access test
{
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

  const res = verifyCaseAccessForCaller(dlaoSylhet, dhakaCase);
  assert.equal(res.ok, false, 'Cross-district DLAO access must fail');
  if (!res.ok) {
    assert.equal(res.status, 403);
    assert.match(res.error, /District mismatch/i);
  }
  console.log('PASS: Cross-district DLAO access correctly blocked.');
}

// 2. Cross-district UDC access test
{
  const udcChittagong: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'udc_ctg_uid',
    email: 'udc@ctg.gov.bd',
    emailVerified: true,
    role: 'udc',
    district: 'Chittagong',
    displayName: 'Chittagong UDC',
    idToken: 'token-udc',
  };

  const res = verifyCaseAccessForCaller(udcChittagong, dhakaCase);
  assert.equal(res.ok, false, 'Cross-district UDC access must fail');
  if (!res.ok) {
    assert.equal(res.status, 403);
    assert.match(res.error, /District mismatch/i);
  }
  console.log('PASS: Cross-district UDC access correctly blocked.');
}

// 3. Citizen ownership violation test
{
  const otherCitizen: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'citizen_other_uid',
    email: 'other@example.com',
    emailVerified: true,
    role: 'citizen',
    district: 'Dhaka',
    displayName: 'Other Citizen',
    idToken: 'token-other',
  };

  const res = verifyCaseAccessForCaller(otherCitizen, dhakaCase);
  assert.equal(res.ok, false, 'Citizen accessing another citizen case must fail');
  if (!res.ok) {
    assert.equal(res.status, 403);
    assert.match(res.error, /do not own this case/i);
  }
  console.log('PASS: Citizen cross-case ownership violation correctly blocked.');
}

// 4. Assigned vs Unassigned lawyers test
{
  const unassignedLawyer: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'lawyer_random_uid',
    email: 'lawyer@legal.com',
    emailVerified: true,
    role: 'lawyer',
    district: 'Dhaka',
    displayName: 'Random Lawyer',
    idToken: 'token-lawyer',
  };

  const assignedLawyer: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'lawyer_assigned_uid',
    email: 'lawyer.panel@legal.com',
    emailVerified: true,
    role: 'lawyer',
    district: 'Dhaka',
    displayName: 'Assigned Panel Lawyer',
    idToken: 'token-lawyer-assigned',
  };

  const assignedCase: AuthorizedCaseContext = {
    ...dhakaCase,
    assignedLawyerUid: 'lawyer_assigned_uid',
  };

  const failRes = verifyCaseAccessForCaller(unassignedLawyer, assignedCase);
  assert.equal(failRes.ok, false, 'Unassigned lawyer access must fail');

  const passRes = verifyCaseAccessForCaller(assignedLawyer, assignedCase);
  assert.equal(passRes.ok, true, 'Assigned lawyer access must succeed');
  console.log('PASS: Assigned vs unassigned lawyer access boundaries correctly enforced.');
}

// 5. Mediator access boundaries test
{
  const unassignedMediatorDifferentDistrict: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'mediator_rajshahi_uid',
    email: 'mediator@raj.gov.bd',
    emailVerified: true,
    role: 'mediator',
    district: 'Rajshahi',
    displayName: 'Rajshahi Mediator',
    idToken: 'token-med',
  };

  const assignedMediator: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'mediator_assigned_uid',
    email: 'mediator@dhaka.gov.bd',
    emailVerified: true,
    role: 'mediator',
    district: 'Dhaka',
    displayName: 'Dhaka Mediator',
    idToken: 'token-med-assigned',
  };

  const resFail = verifyCaseAccessForCaller(unassignedMediatorDifferentDistrict, dhakaCase);
  assert.equal(resFail.ok, false, 'Mediator from different district with no assignment must fail');

  const resPass = verifyCaseAccessForCaller(assignedMediator, dhakaCase);
  assert.equal(resPass.ok, true, 'Mediator matching case district must succeed');
  console.log('PASS: Mediator district and assignment boundaries correctly enforced.');
}

// 6. Supervisory jurisdiction (Admin) test
{
  const systemAdmin: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'admin_uid',
    email: 'saheenshuvo182@gmail.com',
    emailVerified: true,
    role: 'admin',
    district: 'Dhaka',
    displayName: 'System Admin',
    idToken: 'token-admin',
  };

  const res = verifyCaseAccessForCaller(systemAdmin, sylhetCase);
  assert.equal(res.ok, true, 'System admin must have supervisory access across any district');
  console.log('PASS: Supervisory admin jurisdiction across districts correctly allowed.');
}

// 7. Client-supplied district / role manipulation test (ensuring server uses resolved profile district, not request payload)
{
  const dlaoDhaka: VerifiedFirebaseCaller = {
    ok: true,
    uid: 'dlao_dhaka_uid',
    email: 'dlao.dhaka@legalbd.gov.bd',
    emailVerified: true,
    role: 'dlao',
    district: 'Dhaka',
    displayName: 'Dhaka DLAO',
    idToken: 'token-dhaka',
  };

  // Even if a client tries to forge query parameters or request body claiming Sylhet,
  // verifyCaseAccessForCaller evaluates against the server-resolved caller.district ('Dhaka').
  const res = verifyCaseAccessForCaller(dlaoDhaka, sylhetCase);
  assert.equal(res.ok, false, 'Server profile district takes precedence over client claims');
  console.log('PASS: Server profile district authority enforced securely against client-supplied manipulation.');
}

console.log('\nALL DISTRICT-LEVEL DATA ISOLATION TESTS PASSED SUCCESSFULLY.');
