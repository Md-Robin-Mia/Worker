import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isWordPressPostAlreadyDeletedError,
  summarizeWordPressDeleteOutcome,
  canUserEditWordPressBroadcast,
} from '../../../../packages/shared/src/wordpress';

test('isWordPressPostAlreadyDeletedError identifies 404/410 and invalid post ID messages', () => {
  assert.equal(isWordPressPostAlreadyDeletedError(404, ''), true);
  assert.equal(isWordPressPostAlreadyDeletedError(410, ''), true);
  assert.equal(
    isWordPressPostAlreadyDeletedError(400, '{"code":"rest_post_invalid_id","message":"Invalid post ID."}'),
    true,
  );
  assert.equal(isWordPressPostAlreadyDeletedError(404, 'WP 404: Not Found'), true);
  assert.equal(isWordPressPostAlreadyDeletedError(401, 'You are not currently logged in'), false);
  assert.equal(isWordPressPostAlreadyDeletedError(500, 'Internal Server Error'), false);
});

test('summarizeWordPressDeleteOutcome accurately reports full, already-missing, partial, and failed deletes', () => {
  const full = summarizeWordPressDeleteOutcome({
    deletedCount: 17,
    alreadyMissingCount: 0,
    failedCount: 0,
  });
  assert.equal(full.removedBroadcast, true);
  assert.match(full.message, /17 WordPress site/);

  const withMissing = summarizeWordPressDeleteOutcome({
    deletedCount: 15,
    alreadyMissingCount: 2,
    failedCount: 0,
  });
  assert.equal(withMissing.removedBroadcast, true);
  assert.match(withMissing.message, /17 WordPress site/);

  const empty = summarizeWordPressDeleteOutcome({
    deletedCount: 0,
    alreadyMissingCount: 0,
    failedCount: 0,
  });
  assert.equal(empty.removedBroadcast, true);
  assert.match(empty.message, /removed from History/i);

  const partial = summarizeWordPressDeleteOutcome({
    deletedCount: 15,
    alreadyMissingCount: 1,
    failedCount: 1,
  });
  assert.equal(partial.removedBroadcast, false);
  assert.match(partial.message, /16 WordPress site/);
  assert.match(partial.message, /1 site/);

  const totalFail = summarizeWordPressDeleteOutcome({
    deletedCount: 0,
    alreadyMissingCount: 0,
    failedCount: 3,
  });
  assert.equal(totalFail.removedBroadcast, false);
  assert.match(totalFail.message, /kept in History/i);
});

test('delete authorization allows Super Admin, Manager, author, or credit worker only', () => {
  const broadcast = { authorId: 'user-1', creditWorkerId: 'user-2' };
  assert.equal(canUserEditWordPressBroadcast({ id: 'admin-1', role: 'SUPER_ADMIN' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast({ id: 'mgr-1', role: 'MANAGER' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast({ id: 'user-1', role: 'WORKER' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast({ id: 'user-2', role: 'WORKER' }, broadcast), true);
  assert.equal(canUserEditWordPressBroadcast({ id: 'user-3', role: 'WORKER' }, broadcast), false);
});
