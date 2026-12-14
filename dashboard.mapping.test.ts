import assert from 'assert';
import { getNavItemsForRole } from './src/components/dashboard/dashboardConfig.ts';
import { canAccessTab } from './src/lib/permissions.ts';

console.log('Starting JurisConnect Dashboard Architecture & Role Mapping Tests...\n');

// Test 1: Role-to-navigation mapping for all 8 roles
const roles = ['citizen', 'udc', 'dlao', 'lawyer', 'chairman', 'case_support', 'mediator', 'admin'] as const;

for (const role of roles) {
  const items = getNavItemsForRole(role);
  assert(Array.isArray(items) && items.length > 0, `Role ${role} should have navigation items`);
  console.log(`PASS: Role "${role}" has ${items.length} navigation items mapped.`);
}

// Test 2: Unauthorized tab access assertions
assert.equal(canAccessTab('citizen', 'dlao'), false, 'Citizen cannot access DLAO tab');
assert.equal(canAccessTab('citizen', 'supervisory'), false, 'Citizen cannot access Supervisory tab');
assert.equal(canAccessTab('mediator', 'supervisory'), false, 'Mediator cannot access Supervisory tab');
assert.equal(canAccessTab('udc', 'supervisory'), false, 'UDC cannot access Supervisory tab');
assert.equal(canAccessTab('lawyer', 'supervisory'), false, 'Lawyer cannot access Supervisory tab');
console.log('PASS: Unauthorized tab access correctly denied for restricted roles.');

// Test 3: Authorized tab access assertions
assert.equal(canAccessTab('admin', 'supervisory'), true, 'Admin can access supervisory');
assert.equal(canAccessTab('dlao', 'dlao'), true, 'DLAO can access dlao');
assert.equal(canAccessTab('mediator', 'mediation'), true, 'Mediator can access mediation');
assert.equal(canAccessTab('chairman', 'supervisory'), true, 'Chairman can access supervisory');
console.log('PASS: Authorized tab access correctly allowed.');

console.log('\nALL DASHBOARD MAPPING & PERMISSION TESTS PASSED SUCCESSFULLY.');
