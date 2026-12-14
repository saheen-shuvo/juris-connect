import assert from 'assert';
import { getNavItemsForRole } from './src/components/dashboard/dashboardConfig.ts';
import { canAccessTab, canViewStaffRoster, canManageUserRoles } from './src/lib/permissions.ts';

console.log('Starting JurisConnect Phase 2 Operational Dashboards & Role Tests...\n');

// 1. UDC Officer Navigation & Permissions
const udcNav = getNavItemsForRole('udc');
assert(udcNav.length >= 2, 'UDC should have navigation items');
assert.equal(canAccessTab('udc', 'citizen'), true, 'UDC can access citizen intake');
assert.equal(canAccessTab('udc', 'supervisory'), false, 'UDC cannot access supervisory console');
console.log('PASS: UDC dashboard navigation and permissions verified.');

// 2. Case Support Staff Navigation & Permissions
const supportNav = getNavItemsForRole('case_support');
assert(supportNav.length >= 3, 'Case Support should have navigation items');
assert.equal(canAccessTab('case_support', 'dlao'), true, 'Case support can access DLAO desk');
assert.equal(canAccessTab('case_support', 'supervisory'), true, 'Case support can access supervisory records');
assert.equal(canManageUserRoles('case_support'), false, 'Case support cannot manage user roles');
console.log('PASS: Case Support dashboard navigation and permissions verified.');

// 3. Panel Lawyer Navigation & Permissions
const lawyerNav = getNavItemsForRole('lawyer');
assert(lawyerNav.length >= 2, 'Lawyer should have navigation items');
assert.equal(canAccessTab('lawyer', 'dlao'), true, 'Lawyer can access briefs desk');
assert.equal(canAccessTab('lawyer', 'supervisory'), false, 'Lawyer cannot access supervisory console');
console.log('PASS: Panel Lawyer dashboard navigation and permissions verified.');

// 4. Chairman / Judge Navigation & Permissions
const chairmanNav = getNavItemsForRole('chairman');
assert(chairmanNav.length >= 3, 'Chairman should have navigation items');
assert.equal(canAccessTab('chairman', 'supervisory'), true, 'Chairman can access supervisory console');
assert.equal(canViewStaffRoster('chairman'), true, 'Chairman can view staff roster');
assert.equal(canManageUserRoles('chairman'), false, 'Chairman cannot manage user roles (admin only)');
console.log('PASS: Chairman dashboard navigation and permissions verified.');

console.log('\nALL PHASE 2 OPERATIONAL DASHBOARD TESTS PASSED SUCCESSFULLY.');
