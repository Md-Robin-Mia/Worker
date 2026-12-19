import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyProfileOverridesToPayload,
  type ProfileOverrideMap,
} from './profile-override-utils';

const overrides: ProfileOverrideMap = {
  w1: {
    avatarUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
    name: 'Nasim Updated',
    updatedAt: '2026-12-17T00:00:00.000Z',
  },
};

test('patches /api/auth/me and /api/auth/login payloads', () => {
  const mePayload = {
    success: true,
    data: { id: 'w1', name: 'Nasim', avatarUrl: '' },
  };
  assert.equal(applyProfileOverridesToPayload('/api/auth/me', mePayload, overrides), true);
  assert.equal(mePayload.data.avatarUrl, overrides.w1.avatarUrl);
  assert.equal(mePayload.data.name, 'Nasim Updated');

  const loginPayload = {
    success: true,
    data: { token: 'abc', user: { id: 'w1', name: 'Nasim', avatarUrl: '' } },
  };
  assert.equal(applyProfileOverridesToPayload('/api/auth/login', loginPayload, overrides), true);
  assert.equal(loginPayload.data.user.avatarUrl, overrides.w1.avatarUrl);
});

test('patches dashboard, daily report, team directory, and submissions payloads', () => {
  const dashPayload = {
    success: true,
    data: {
      dailyWorkersProgress: [{ workerId: 'w1', name: 'Nasim', avatarUrl: '' }],
      topPerformers: [{ workerId: 'w1', name: 'Nasim', avatarUrl: '' }],
      targetMissOverview: { workers: [{ workerId: 'w1', name: 'Nasim', avatarUrl: '' }] },
    },
  };
  assert.equal(
    applyProfileOverridesToPayload('/api/dashboard/stats', dashPayload, overrides),
    true,
  );
  assert.equal(dashPayload.data.dailyWorkersProgress[0].avatarUrl, overrides.w1.avatarUrl);
  assert.equal(dashPayload.data.topPerformers[0].avatarUrl, overrides.w1.avatarUrl);
  assert.equal(dashPayload.data.targetMissOverview.workers[0].avatarUrl, overrides.w1.avatarUrl);

  const usersPayload = {
    success: true,
    data: [{ id: 'w1', name: 'Nasim', avatarUrl: 'https://old.png' }],
  };
  assert.equal(applyProfileOverridesToPayload('/api/users', usersPayload, overrides), true);
  assert.equal(usersPayload.data[0].avatarUrl, overrides.w1.avatarUrl);

  const subsPayload = {
    success: true,
    data: { items: [{ _id: 's1', workerId: { _id: 'w1', name: 'Nasim', avatarUrl: '' } }] },
  };
  assert.equal(
    applyProfileOverridesToPayload('/api/submissions/news', subsPayload, overrides),
    true,
  );
  assert.equal(subsPayload.data.items[0].workerId.avatarUrl, overrides.w1.avatarUrl);
});

test('ignores empty overrides or unrelated endpoints', () => {
  const payload = { success: true, data: { id: 'w2', name: 'Moon' } };
  assert.equal(applyProfileOverridesToPayload('/api/auth/me', payload, overrides), false);
  assert.equal(applyProfileOverridesToPayload('/api/settings', payload, overrides), false);
});
