import test from 'node:test';
import assert from 'node:assert/strict';
import type { IDailyWorkerPerformance } from '@newswork/shared';
import {
  buildDailyReportCsv,
  computeDailyReportSummary,
  enrichDailyReportWorkers,
  filterAndSortDailyReportRows,
  shiftIsoDateString,
} from './daily-report-utils';

const sampleWorkers: IDailyWorkerPerformance[] = [
  {
    workerId: 'w1',
    name: 'Mishu Nusrat',
    email: 'mishu@newswork.local',
    departmentName: 'National Desk',
    newsCount: 201,
    newsTarget: 200,
    videoCount: 2,
    videoTarget: 10,
    hasTargets: true,
    targetMet: true, // Even if upstream sent stale true, helper enforces strict rule
  },
  {
    workerId: 'w2',
    name: 'Sarjia Jahan Sarah',
    email: 'sarjia@newswork.local',
    departmentName: 'Broadcast',
    newsCount: 85,
    newsTarget: 85,
    videoCount: 12,
    videoTarget: 12,
    hasTargets: true,
    targetMet: true,
  },
  {
    workerId: 'w3',
    name: 'Nasim Ahmed',
    email: 'nasim@newswork.local',
    departmentName: 'National Desk',
    newsCount: 102,
    newsTarget: 102,
    videoCount: 24,
    videoTarget: 30,
    hasTargets: true,
    targetMet: false,
  },
  {
    workerId: 'w4',
    name: 'Moon Rahman',
    email: 'moon@newswork.local',
    departmentName: 'Feature Desk',
    newsCount: 14,
    newsTarget: 0,
    videoCount: 0,
    videoTarget: 0,
    hasTargets: false,
    targetMet: false,
  },
];

test('enrichDailyReportWorkers enforces strict dual-category target completion', () => {
  const enriched = enrichDailyReportWorkers(sampleWorkers);
  const mishu = enriched.find((w) => w.workerId === 'w1')!;
  const sarjia = enriched.find((w) => w.workerId === 'w2')!;
  const nasim = enriched.find((w) => w.workerId === 'w3')!;
  const moon = enriched.find((w) => w.workerId === 'w4')!;

  // Mishu has 201/200 news (capped to 200) + 2/10 videos => NOT met, 202/210 = 96%, 8 videos remaining
  assert.equal(mishu.newsTargetMet, true);
  assert.equal(mishu.videoTargetMet, false);
  assert.equal(mishu.targetMet, false);
  assert.equal(mishu.remainingNews, 0);
  assert.equal(mishu.remainingVideos, 8);
  assert.equal(mishu.completionPercentage, 96);

  // Sarjia completed both
  assert.equal(sarjia.targetMet, true);
  assert.equal(sarjia.completionPercentage, 100);

  // Nasim completed news but has 6 videos left: (102 + 24) / (102 + 30) = 126/132 = 95%
  assert.equal(nasim.targetMet, false);
  assert.equal(nasim.remainingVideos, 6);
  assert.equal(nasim.completionPercentage, 95);

  // Moon has no target assigned
  assert.equal(moon.hasTargets, false);
  assert.equal(moon.targetMet, false);
  assert.equal(moon.completionPercentage, 0);
});

test('computeDailyReportSummary computes aggregate counts and capped completion percentage', () => {
  const summary = computeDailyReportSummary(enrichDailyReportWorkers(sampleWorkers));
  assert.equal(summary.totalWorkers, 4);
  assert.equal(summary.assignedWorkers, 3);
  assert.equal(summary.targetsMetCount, 1);
  assert.equal(summary.inProgressCount, 2);
  assert.equal(summary.noTargetCount, 1);
  assert.equal(summary.totalNews, 402);
  assert.equal(summary.totalNewsTarget, 387);
  assert.equal(summary.totalVideos, 38);
  assert.equal(summary.totalVideoTarget, 52);
  // Capped completed = (200+2) + (85+12) + (102+24) = 425 / (210+97+132=439) => 97%
  assert.equal(summary.overallCompletionPercentage, 97);
});

test('filterAndSortDailyReportRows filters by status, department, search and sorts cleanly', () => {
  const enriched = enrichDailyReportWorkers(sampleWorkers);

  assert.deepEqual(
    filterAndSortDailyReportRows(enriched, { statusFilter: 'in_progress' }).map((w) => w.workerId),
    ['w1', 'w3'],
  );

  assert.deepEqual(
    filterAndSortDailyReportRows(enriched, { statusFilter: 'met' }).map((w) => w.workerId),
    ['w2'],
  );

  assert.deepEqual(
    filterAndSortDailyReportRows(enriched, { searchQuery: 'nasim' }).map((w) => w.workerId),
    ['w3'],
  );

  assert.deepEqual(
    filterAndSortDailyReportRows(enriched, { departmentFilter: 'National Desk', sortKey: 'videos' }).map(
      (w) => w.workerId,
    ),
    ['w3', 'w1'],
  );
});

test('shiftIsoDateString and buildDailyReportCsv handle dates and CSV escaping accurately', () => {
  assert.equal(shiftIsoDateString('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftIsoDateString('2026-12-31', 1), '2027-01-01');

  const csv = buildDailyReportCsv('2026-12-16', enrichDailyReportWorkers(sampleWorkers));
  const lines = csv.split('\n');
  assert.equal(lines.length, 5);
  assert.match(lines[0], /^Date,Worker,Email,Department/);
  assert.match(lines[1], /2026-12-16,Mishu Nusrat,mishu@newswork\.local,National Desk,201,200,2,10,96%,In progress/);
});
