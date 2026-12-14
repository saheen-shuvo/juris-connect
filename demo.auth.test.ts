import assert from 'node:assert/strict';
import * as demoConfig from './src/lib/demoConfig.ts';
import { resolveInitialProfileRole } from './src/lib/permissions.ts';
import { BOOTSTRAPPED_ADMIN_EMAIL } from './src/lib/firebase.ts';
import type { UserRole } from './src/types/legalbd.ts';

console.log('Starting JurisConnect Demo Authentication & Secure Profile Creation Tests...\n');

const { DEMO_ACCOUNT_PRESETS, IS_DEMO_MODE } = demoConfig;

// 1. Verify Demo Mode flag
console.log(`Demo Mode Active: ${IS_DEMO_MODE}`);
assert.equal(typeof IS_DEMO_MODE, 'boolean');

// 2. Verify DEMO_EMAIL_ROLE_MAP has been eliminated so email patterns never grant roles
assert.equal(
  'DEMO_EMAIL_ROLE_MAP' in demoConfig,
  false,
  'DEMO_EMAIL_ROLE_MAP must not exist in demoConfig.ts'
);
console.log('PASS: DEMO_EMAIL_ROLE_MAP eliminated from demoConfig.');

// 3. Verify all 8 roles have quick-fill presets when demo mode is active,
//    AND verify none of those emails auto-receive privileged roles on initial profile creation.
const expectedRoles: UserRole[] = [
  'citizen',
  'udc',
  'dlao',
  'lawyer',
  'chairman',
  'case_support',
  'mediator',
  'admin',
];

const sampleDemoEmails = [
  'citizen@gmail.com',
  'udc@gmail.com',
  'dlao@gmail.com',
  'lawyer@gmail.com',
  'chairman@gmail.com',
  'case@gmail.com',
  'mediator@gmail.com',
  'admin@gmail.com',
];

if (IS_DEMO_MODE) {
  assert.equal(DEMO_ACCOUNT_PRESETS.length, 8, 'All 8 demo quick-fill presets should be configured');

  for (const role of expectedRoles) {
    const preset = DEMO_ACCOUNT_PRESETS.find((p) => p.role === role);
    assert(preset, `Demo preset for role "${role}" must exist`);
    assert(preset.email, `Demo preset for role "${role}" must have an email`);

    const initialRole = resolveInitialProfileRole({
      email: preset.email,
      emailVerified: true,
      bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
    });
    assert.equal(
      initialRole,
      'citizen',
      `Initial profile creation for ${preset.email} must default strictly to 'citizen'`
    );
    console.log(
      `PASS: Demo preset for "${role}" (${preset.email}) quick-fills cleanly and creates 'citizen' profile only.`
    );
  }
} else {
  for (const email of sampleDemoEmails) {
    const initialRole = resolveInitialProfileRole({
      email,
      emailVerified: true,
      bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
    });
    assert.equal(initialRole, 'citizen', `${email} must receive 'citizen' initial role`);
  }
  console.log('PASS: Demo mode disabled; all sample emails default strictly to citizen.');
}

// 4. Verify bootstrapped admin email requires emailVerified === true
assert.equal(
  resolveInitialProfileRole({
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: false,
    bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
  }),
  'citizen'
);
assert.equal(
  resolveInitialProfileRole({
    email: BOOTSTRAPPED_ADMIN_EMAIL,
    emailVerified: true,
    bootstrappedAdminEmail: BOOTSTRAPPED_ADMIN_EMAIL,
  }),
  'admin'
);
console.log('PASS: Bootstrapped admin check requires emailVerified === true.');

console.log('\nALL DEMO AUTHENTICATION & SECURE PROFILE CREATION TESTS PASSED.');
