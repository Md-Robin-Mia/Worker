import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTeamDirectorySummary,
  filterAndSortTeamMembers,
  formatDhakaJoinDate,
  formatTeamRoleLabel,
  getMemberInitials,
  type TeamMemberRecord,
} from './team-directory-utils';

const sampleMembers: TeamMemberRecord[] = [
  {
    id: '1',
    name: 'Nasim Ahmed',
    email: 'nasim@newswork.com',
    role: 'WORKER',
    department: { id: 'd1', name: 'National Desk' },
    phone: '+8801711000111',
    active: true,
    createdAt: '2026-12-10T10:00:00.000Z',
  },
  {
    id: '2',
    name: 'Mishu Nusrat',
    email: 'mishu@newswork.com',
    role: 'MANAGER',
    department: { id: 'd2', name: 'Video Desk' },
    phone: '+8801711000222',
    active: true,
    createdAt: '2026-12-12T10:00:00.000Z',
  },
  {
    id: '3',
    name: 'Tariqul Islam',
    email: 'tariq@newswork.com',
    role: 'SUPER_ADMIN',
    department: null,
    phone: null,
    active: false,
    createdAt: '2026-12-01T10:00:00.000Z',
  },
];

test('computeTeamDirectorySummary totals roles, active status, and desks (Super Admin always active)', () => {
  const summary = computeTeamDirectorySummary(sampleMembers);
  assert.deepEqual(summary, {
    totalUsers: 3,
    activeUsers: 3,
    inactiveUsers: 0,
    workerCount: 1,
    managerCount: 1,
    adminCount: 1,
    departmentCount: 2,
  });
});

test('filterAndSortTeamMembers filters by search, role, department, and active status', () => {
  const searchMatch = filterAndSortTeamMembers(sampleMembers, {
    searchQuery: '01711000222',
  });
  assert.deepEqual(
    searchMatch.map((m) => m.id),
    ['2'],
  );

  const roleAndStatus = filterAndSortTeamMembers(sampleMembers, {
    roleFilter: 'WORKER',
    statusFilter: 'active',
  });
  assert.deepEqual(
    roleAndStatus.map((m) => m.id),
    ['1'],
  );

  const inactiveMembers = filterAndSortTeamMembers(sampleMembers, {
    statusFilter: 'inactive',
  });
  assert.deepEqual(inactiveMembers, []);

  const generalDesk = filterAndSortTeamMembers(sampleMembers, {
    departmentFilter: 'General Desk',
  });
  assert.deepEqual(
    generalDesk.map((m) => m.id),
    ['3'],
  );
});

test('filterAndSortTeamMembers sorts by newest, name, and role priority', () => {
  const byNewest = filterAndSortTeamMembers(sampleMembers, { sortKey: 'newest' });
  assert.deepEqual(
    byNewest.map((m) => m.id),
    ['2', '1', '3'],
  );

  const byName = filterAndSortTeamMembers(sampleMembers, { sortKey: 'name' });
  assert.deepEqual(
    byName.map((m) => m.id),
    ['2', '1', '3'],
  );

  const byRole = filterAndSortTeamMembers(sampleMembers, { sortKey: 'role' });
  assert.deepEqual(
    byRole.map((m) => m.id),
    ['3', '2', '1'],
  );
});

test('format helpers format roles, initials, and Asia/Dhaka join dates', () => {
  assert.equal(formatTeamRoleLabel('SUPER_ADMIN'), 'Super Admin');
  assert.equal(formatTeamRoleLabel('MANAGER'), 'Manager');
  assert.equal(formatTeamRoleLabel('WORKER'), 'Worker');
  assert.equal(getMemberInitials('Sarjia Jahan Sarah'), 'SJ');
  assert.equal(formatDhakaJoinDate('2026-12-16T20:00:00.000Z'), 'Dec 17, 2026');
  assert.equal(formatDhakaJoinDate(null), '—');
});
