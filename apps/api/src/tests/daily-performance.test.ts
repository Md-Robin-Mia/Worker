import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getDailyTargetStatus } from '../services/target.service';

describe('daily worker target status', () => {
  it('requires both news and video targets to be met', () => {
    assert.deepEqual(getDailyTargetStatus(1, 2, 5, 4), {
      hasTargets: true,
      targetMet: false,
    });
  });

  it('marks a worker complete when each assigned target is met', () => {
    assert.deepEqual(getDailyTargetStatus(2, 2, 4, 4), {
      hasTargets: true,
      targetMet: true,
    });
  });

  it('does not count missing targets as completed work', () => {
    assert.deepEqual(getDailyTargetStatus(0, 0, 0, 0), {
      hasTargets: false,
      targetMet: false,
    });
  });
});
