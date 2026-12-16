import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateTargetCompletion, aggregateTargetCompletion } from '@newswork/shared';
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

describe('calculateTargetCompletion', () => {
  it('never marks TARGET_MET or 100% when news target is exceeded (201/200) but video target is incomplete (2/10)', () => {
    const result = calculateTargetCompletion({
      newsCount: 201,
      newsTarget: 200,
      videoCount: 2,
      videoTarget: 10,
    });

    assert.equal(result.hasTarget, true);
    assert.equal(result.newsTargetMet, true);
    assert.equal(result.videoTargetMet, false);
    assert.equal(result.targetMet, false);
    assert.equal(result.status, 'IN_PROGRESS');
    assert.equal(result.cappedCompleted, 202);
    assert.equal(result.completionPercentage, 96);
    assert.equal(result.remainingNews, 0);
    assert.equal(result.remainingVideos, 8);
  });

  it('caps completion below 100% even if huge excess in news causes raw ratio >= 100% while videos remain', () => {
    const result = calculateTargetCompletion({
      newsCount: 250,
      newsTarget: 200,
      videoCount: 9,
      videoTarget: 10,
    });

    assert.equal(result.targetMet, false);
    assert.equal(result.status, 'IN_PROGRESS');
    assert.equal(result.cappedCompleted, 209);
    assert.equal(result.completionPercentage, 99);
  });

  it('marks TARGET_MET and 100% only when BOTH news and video targets are met', () => {
    const result = calculateTargetCompletion({
      newsCount: 201,
      newsTarget: 200,
      videoCount: 10,
      videoTarget: 10,
    });

    assert.equal(result.targetMet, true);
    assert.equal(result.status, 'TARGET_MET');
    assert.equal(result.completionPercentage, 100);
  });

  it('handles single-category targets properly when videoTarget is 0 or newsTarget is 0', () => {
    const newsOnlyMet = calculateTargetCompletion({
      newsCount: 50,
      newsTarget: 50,
      videoCount: 0,
      videoTarget: 0,
    });
    assert.equal(newsOnlyMet.targetMet, true);
    assert.equal(newsOnlyMet.status, 'TARGET_MET');
    assert.equal(newsOnlyMet.completionPercentage, 100);

    const videoOnlyPending = calculateTargetCompletion({
      newsCount: 100,
      newsTarget: 0,
      videoCount: 4,
      videoTarget: 10,
    });
    assert.equal(videoOnlyPending.targetMet, false);
    assert.equal(videoOnlyPending.status, 'IN_PROGRESS');
    assert.equal(videoOnlyPending.cappedCompleted, 4);
    assert.equal(videoOnlyPending.completionPercentage, 40);
  });

  it('returns IN_PROGRESS and 0% when no targets are assigned', () => {
    const noTarget = calculateTargetCompletion({
      newsCount: 15,
      newsTarget: 0,
      videoCount: 5,
      videoTarget: 0,
    });
    assert.equal(noTarget.hasTarget, false);
    assert.equal(noTarget.targetMet, false);
    assert.equal(noTarget.status, 'IN_PROGRESS');
    assert.equal(noTarget.completionPercentage, 0);
  });
});

describe('aggregateTargetCompletion', () => {
  it('caps each worker by category so one worker over-producing news does not hide missing videos', () => {
    const agg = aggregateTargetCompletion([
      { newsCount: 200, newsTarget: 200, videoCount: 10, videoTarget: 10 },
      { newsCount: 220, newsTarget: 200, videoCount: 2, videoTarget: 10 },
    ]);

    assert.equal(agg.hasTarget, true);
    assert.equal(agg.allTargetsMet, false);
    assert.equal(agg.totalTarget, 420);
    assert.equal(agg.cappedCompleted, 412);
    assert.equal(agg.completionPercentage, 98);
  });

  it('reports 100% and allTargetsMet only when all workers meet both news and video targets', () => {
    const agg = aggregateTargetCompletion([
      { newsCount: 205, newsTarget: 200, videoCount: 11, videoTarget: 10 },
      { newsCount: 100, newsTarget: 100, videoCount: 5, videoTarget: 5 },
    ]);

    assert.equal(agg.allTargetsMet, true);
    assert.equal(agg.completionPercentage, 100);
  });
});
