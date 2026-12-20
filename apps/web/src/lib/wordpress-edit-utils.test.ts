import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WordPressBroadcastUpdateSchema,
  canUserEditWordPressBroadcast,
  extractWpPostSlugFromUrl,
  normalizePositiveWpPostId,
} from '../../../../packages/shared/src/wordpress';

test('normalizePositiveWpPostId only accepts positive integers', () => {
  assert.equal(normalizePositiveWpPostId(123), 123);
  assert.equal(normalizePositiveWpPostId('456'), 456);
  assert.equal(normalizePositiveWpPostId(' 789 '), 789);
  assert.equal(normalizePositiveWpPostId(0), null);
  assert.equal(normalizePositiveWpPostId(-5), null);
  assert.equal(normalizePositiveWpPostId(12.5), null);
  assert.equal(normalizePositiveWpPostId('12/../../admin'), null);
  assert.equal(normalizePositiveWpPostId(null), null);
  assert.equal(normalizePositiveWpPostId(undefined), null);
});

test('extractWpPostSlugFromUrl extracts clean decoded slug from WordPress permalink', () => {
  assert.equal(
    extractWpPostSlugFromUrl('https://news.example.com/2026/12/breaking-story-title/'),
    'breaking-story-title',
  );
  assert.equal(
    extractWpPostSlugFromUrl('https://news.example.com/category/sports/match-update'),
    'match-update',
  );
  assert.equal(extractWpPostSlugFromUrl('https://news.example.com/'), null);
  assert.equal(extractWpPostSlugFromUrl('https://news.example.com/12345'), null);
  assert.equal(extractWpPostSlugFromUrl('not-a-url'), null);
});

test('canUserEditWordPressBroadcast enforces strict ownership and admin/manager roles', () => {
  const broadcast = { authorId: 'user-a', creditWorkerId: 'user-b' };

  assert.equal(canUserEditWordPressBroadcast({ id: 'user-a', role: 'WORKER' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast({ id: 'user-b', role: 'WORKER' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast({ id: 'user-c', role: 'WORKER' }, broadcast), false);
  assert.equal(canUserEditWordPressBroadcast({ id: 'admin-1', role: 'SUPER_ADMIN' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast({ id: 'mgr-1', role: 'MANAGER' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast(null, broadcast), false);
  assert.equal(canUserEditWordPressBroadcast({ id: '', role: 'WORKER' }, broadcast), false);
});

test('WordPressBroadcastUpdateSchema validates update payload and rejects unsafe image data', () => {
  const valid = WordPressBroadcastUpdateSchema.safeParse({
    title: 'Updated Breaking Headline',
    content: '<p>Updated full article content with more than 10 characters.</p>',
    category: 'National',
    tags: ['Dhaka', 'Update'],
    featuredImageUrl: '',
    removeFeaturedImage: false,
    status: 'publish',
  });
  assert.equal(valid.success, true);

  const svgRejected = WordPressBroadcastUpdateSchema.safeParse({
    title: 'Updated Breaking Headline',
    content: '<p>Updated full article content with more than 10 characters.</p>',
    category: 'National',
    featuredImageData: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    status: 'publish',
  });
  assert.equal(svgRejected.success, false);
});
