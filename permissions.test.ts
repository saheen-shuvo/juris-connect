import assert from 'assert';
import { canAccessTab, canViewStaffRoster, canManageUserRoles, canExecuteAiEval } from './src/lib/permissions.ts';

console.log('Starting JurisConnect P1 Security Fix 2 Permission & Access Control Tests...\n');

// 1. Citizen cannot access DLAO desk
assert.equal(canAccessTab('citizen', 'dlao'), false);
console.log('PASS: Citizen cannot access DLAO desk.');

// 2. Citizen cannot access supervisory console
assert.equal(canAccessTab('citizen', 'supervisory'), false);
console.log('PASS: Citizen cannot access supervisory console.');

// 3. Citizen cannot view staff roster
assert.equal(canViewStaffRoster('citizen'), false);
console.log('PASS: Citizen cannot view staff roster.');

// 4. UDC cannot access administrator controls
assert.equal(canManageUserRoles('udc'), false);
console.log('PASS: UDC cannot access administrator controls.');

// 5. Lawyer cannot access staff management / role changes
assert.equal(canManageUserRoles('lawyer'), false);
console.log('PASS: Lawyer cannot access staff role management.');

// 6. Mediator cannot access DLAO desk
assert.equal(canAccessTab('mediator', 'dlao'), false);
console.log('PASS: Mediator cannot access DLAO desk.');

// 7. Case support cannot manage user roles / promote to admin
assert.equal(canManageUserRoles('case_support'), false);
console.log('PASS: Case support cannot manage user roles.');

// 8. Chairman cannot manage user roles (admin only)
assert.equal(canManageUserRoles('chairman'), false);
console.log('PASS: Chairman cannot manage user roles.');

// 9. Admin can manage user roles and access all tabs
assert.equal(canManageUserRoles('admin'), true);
assert.equal(canAccessTab('admin', 'dlao'), true);
assert.equal(canAccessTab('admin', 'supervisory'), true);
console.log('PASS: Admin retains administrative privileges across all tabs and role management.');

// 10. Unknown / missing roles default to least privilege
assert.equal(canAccessTab(undefined, 'dlao'), false);
assert.equal(canViewStaffRoster(undefined), false);
assert.equal(canManageUserRoles(undefined), false);
console.log('PASS: Unknown or missing roles default to least privilege.');

// 11. AI evaluation console authorization
assert.equal(canExecuteAiEval('citizen'), false);
assert.equal(canExecuteAiEval('dlao'), true);
assert.equal(canExecuteAiEval('lawyer'), true);
console.log('PASS: AI evaluation console access correctly restricted.');

console.log('\nALL P1 SECURITY FIX 2 PERMISSION TESTS PASSED SUCCESSFULLY.');
