import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTargetCompletion,
  aggregateTargetCompletion,
  DEFAULT_WORKER_TARGETS,
  getDefaultTargetForWorkerName,
  isLegacyDefaultTargetForWorker,
  evaluateConsecutiveTargetMiss,
} from '@newswork/shared';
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

describe('3x news targets with unchanged video targets', () => {
  it('sets 3x daily news targets and preserves original video targets for every preset worker', () => {
    assert.deepEqual(getDefaultTargetForWorkerName('Sarjia Jahan Sarah'), {
      newsTarget: 255,
      videoTarget: 12,
    });
    assert.deepEqual(getDefaultTargetForWorkerName('Nasim'), {
      newsTarget: 306,
      videoTarget: 30,
    });
    assert.deepEqual(getDefaultTargetForWorkerName('Moon'), {
      newsTarget: 204,
      videoTarget: 30,
    });
    assert.deepEqual(getDefaultTargetForWorkerName('Mishu Nusrat'), {
      newsTarget: 306,
      videoTarget: 30,
    });
    assert.equal(DEFAULT_WORKER_TARGETS.length, 4);
  });

  it('detects both 1x presets and temporary 3x-video presets without flagging final targets', () => {
    assert.equal(isLegacyDefaultTargetForWorker('Sarjia Jahan Sarah', 85, 12), true);
    assert.equal(isLegacyDefaultTargetForWorker('Sarjia Jahan Sarah', 255, 36), true);
    assert.equal(isLegacyDefaultTargetForWorker('Nasim', 102, 30), true);
    assert.equal(isLegacyDefaultTargetForWorker('Nasim', 306, 90), true);
    assert.equal(isLegacyDefaultTargetForWorker('Moon', 68, 30), true);
    assert.equal(isLegacyDefaultTargetForWorker('Moon', 204, 90), true);
    assert.equal(isLegacyDefaultTargetForWorker('Mishu Nusrat', 102, 30), true);
    assert.equal(isLegacyDefaultTargetForWorker('Mishu Nusrat', 102, 130), true);
    assert.equal(isLegacyDefaultTargetForWorker('Mishu Nusrat', 306, 90), true);

    assert.equal(isLegacyDefaultTargetForWorker('Sarjia Jahan Sarah', 255, 12), false);
    assert.equal(isLegacyDefaultTargetForWorker('Nasim', 306, 30), false);
    assert.equal(isLegacyDefaultTargetForWorker('Moon', 204, 30), false);
    assert.equal(isLegacyDefaultTargetForWorker('Mishu Nusrat', 306, 30), false);
    assert.equal(isLegacyDefaultTargetForWorker('Mishu Nusrat', 500, 50), false);
  });
});

describe('evaluateConsecutiveTargetMiss', () => {
  const expectedDates = ['2026-12-14', '2026-12-15', '2026-12-16'];

  it('flags eligibility when all 3 preceding days missed targets and aggregates category shortfalls', () => {
    const result = evaluateConsecutiveTargetMiss(
      [
        { date: '2026-12-14', newsCount: 180, newsTarget: 200, videoCount: 10, videoTarget: 10 },
        { date: '2026-12-15', newsCount: 205, newsTarget: 200, videoCount: 7, videoTarget: 10 },
        { date: '2026-12-16', newsCount: 190, newsTarget: 200, videoCount: 8, videoTarget: 10 },
      ],
      expectedDates,
    );

    assert.equal(result.eligible, true);
    assert.deepEqual(result.missedCategories, ['news', 'video']);
    assert.equal(result.missedNewsDays, 2);
    assert.equal(result.missedVideoDays, 2);
    assert.equal(result.totalNewsShortfall, 30);
    assert.equal(result.totalVideoShortfall, 5);
    assert.deepEqual(result.missedDays[0]?.missedCategories, ['news']);
    assert.deepEqual(result.missedDays[1]?.missedCategories, ['video']);
    assert.deepEqual(result.missedDays[2]?.missedCategories, ['news', 'video']);
  });

  it('detects news-only or video-only consecutive misses accurately', () => {
    const videoOnly = evaluateConsecutiveTargetMiss(
      [
        { date: '2026-12-14', newsCount: 204, newsTarget: 204, videoCount: 25, videoTarget: 30 },
        { date: '2026-12-15', newsCount: 210, newsTarget: 204, videoCount: 28, videoTarget: 30 },
        { date: '2026-12-16', newsCount: 204, newsTarget: 204, videoCount: 29, videoTarget: 30 },
      ],
      expectedDates,
    );

    assert.equal(videoOnly.eligible, true);
    assert.deepEqual(videoOnly.missedCategories, ['video']);
    assert.equal(videoOnly.missedNewsDays, 0);
    assert.equal(videoOnly.missedVideoDays, 3);
    assert.equal(videoOnly.totalNewsShortfall, 0);
    assert.equal(videoOnly.totalVideoShortfall, 8);

    const newsOnly = evaluateConsecutiveTargetMiss(
      [
        { date: '2026-12-14', newsCount: 250, newsTarget: 306, videoCount: 30, videoTarget: 30 },
        { date: '2026-12-15', newsCount: 300, newsTarget: 306, videoCount: 32, videoTarget: 30 },
        { date: '2026-12-16', newsCount: 290, newsTarget: 306, videoCount: 30, videoTarget: 30 },
      ],
      expectedDates,
    );

    assert.equal(newsOnly.eligible, true);
    assert.deepEqual(newsOnly.missedCategories, ['news']);
    assert.equal(newsOnly.missedNewsDays, 3);
    assert.equal(newsOnly.missedVideoDays, 0);
    assert.equal(newsOnly.totalNewsShortfall, 78);
    assert.equal(newsOnly.totalVideoShortfall, 0);
  });

  it('breaks the streak when any day meets both targets', () => {
    const result = evaluateConsecutiveTargetMiss(
      [
        { date: '2026-12-14', newsCount: 150, newsTarget: 200, videoCount: 5, videoTarget: 10 },
        { date: '2026-12-15', newsCount: 200, newsTarget: 200, videoCount: 10, videoTarget: 10 },
        { date: '2026-12-16', newsCount: 150, newsTarget: 200, videoCount: 5, videoTarget: 10 },
      ],
      expectedDates,
    );

    assert.equal(result.eligible, false);
    assert.deepEqual(result.missedDays, []);
    assert.deepEqual(result.missedCategories, []);
  });

  it('breaks the streak when an assigned day has 0/0 target or is missing', () => {
    const offDay = evaluateConsecutiveTargetMiss(
      [
        { date: '2026-12-14', newsCount: 150, newsTarget: 200, videoCount: 5, videoTarget: 10 },
        { date: '2026-12-15', newsCount: 0, newsTarget: 0, videoCount: 0, videoTarget: 0 },
        { date: '2026-12-16', newsCount: 150, newsTarget: 200, videoCount: 5, videoTarget: 10 },
      ],
      expectedDates,
    );
    assert.equal(offDay.eligible, false);

    const missingDay = evaluateConsecutiveTargetMiss(
      [
        { date: '2026-12-14', newsCount: 150, newsTarget: 200, videoCount: 5, videoTarget: 10 },
        { date: '2026-12-16', newsCount: 150, newsTarget: 200, videoCount: 5, videoTarget: 10 },
      ],
      expectedDates,
    );
    assert.equal(missingDay.eligible, false);
  });
});

