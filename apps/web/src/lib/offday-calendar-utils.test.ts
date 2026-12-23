import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidDateKey,
  normalizeOffDays,
  isWorkerOffDay,
  diffOffDays,
  UpdateUserOffDaysSchema,
} from '@newswork/shared';
import {
  buildMonthCalendarGrid,
  shiftYearMonth,
  toggleOffDayDate,
  removeMonthOffDays,
  getMonthOffDays,
} from './offday-calendar-utils';
import { applyOffDayOverridesToPayload } from './offday-override-utils';

describe('Worker offday helpers & calendar utilities', () => {
  it('validates real YYYY-MM-DD calendar dates and rejects invalid ones', () => {
    assert.equal(isValidDateKey('2026-12-22'), true);
    assert.equal(isValidDateKey('2024-02-29'), true); // leap year
    assert.equal(isValidDateKey('2026-02-29'), false); // non-leap year
    assert.equal(isValidDateKey('2026-13-01'), false);
    assert.equal(isValidDateKey('22-12-2026'), false);
    assert.equal(isValidDateKey('2026-04-31'), false);
    assert.equal(isValidDateKey(null), false);
  });

  it('normalizes, deduplicates, and sorts offday lists', () => {
    const result = normalizeOffDays([
      '2026-12-25',
      '2026-12-18',
      '2026-12-25',
      'invalid-date',
      '2026-02-30',
      '2026-12-04',
    ]);
    assert.deepEqual(result, ['2026-12-04', '2026-12-18', '2026-12-25']);
  });

  it('detects whether a specific date is an offday and diffs changes cleanly', () => {
    const offDays = ['2026-12-04', '2026-12-11', '2026-12-18'];
    assert.equal(isWorkerOffDay(offDays, '2026-12-11'), true);
    assert.equal(isWorkerOffDay(offDays, '2026-12-12'), false);
    assert.equal(isWorkerOffDay([], '2026-12-11'), false);
    assert.equal(isWorkerOffDay(undefined, '2026-12-11'), false);

    const diff = diffOffDays(['2026-12-04', '2026-12-11'], ['2026-12-11', '2026-12-25']);
    assert.deepEqual(diff, {
      added: ['2026-12-25'],
      removed: ['2026-12-04'],
    });
  });

  it('validates UpdateUserOffDaysSchema strictly', () => {
    const valid = UpdateUserOffDaysSchema.safeParse({
      offDays: ['2026-12-25', '2026-12-26'],
    });
    assert.equal(valid.success, true);

    const invalid = UpdateUserOffDaysSchema.safeParse({
      offDays: ['2026-02-30'],
    });
    assert.equal(invalid.success, false);
  });

  it('builds complete month calendar grids and handles navigation and Friday detection', () => {
    const dec2026 = buildMonthCalendarGrid({ year: 2026, month: 11 });
    assert.equal(dec2026.length, 35);
    const inMonth = dec2026.filter((c) => c.inCurrentMonth);
    assert.equal(inMonth.length, 31);
    assert.equal(inMonth[0].dateKey, '2026-12-01');
    assert.equal(inMonth[30].dateKey, '2026-12-31');

    // Dec 4, 2026 is a Friday
    const dec4 = inMonth.find((c) => c.dateKey === '2026-12-04');
    assert.equal(dec4?.isWeekendFriday, true);

    const nextMonth = shiftYearMonth({ year: 2026, month: 11 }, 1);
    assert.deepEqual(nextMonth, { year: 2027, month: 0 });
    const prevMonth = shiftYearMonth({ year: 2027, month: 0 }, -1);
    assert.deepEqual(prevMonth, { year: 2026, month: 11 });
  });

  it('toggles, filters, and clears offdays for a specific month without affecting other months', () => {
    let dates = ['2026-11-27', '2026-12-04'];
    dates = toggleOffDayDate(dates, '2026-12-18');
    assert.deepEqual(dates, ['2026-11-27', '2026-12-04', '2026-12-18']);

    dates = toggleOffDayDate(dates, '2026-12-04');
    assert.deepEqual(dates, ['2026-11-27', '2026-12-18']);

    assert.deepEqual(getMonthOffDays(dates, { year: 2026, month: 11 }), ['2026-12-18']);
    assert.deepEqual(removeMonthOffDays(dates, { year: 2026, month: 11 }), ['2026-11-27']);
  });

  it('merges offday overrides onto user, dashboard, and report payloads without clobbering native upstream offDays', () => {
    const overrides = {
      w1: ['2026-12-23', '2026-12-25'],
      w2: ['2026-12-30'],
    };

    const usersPayload = {
      success: true,
      data: [
        { id: 'w1', name: 'Mishu Nusrat' },
        { id: 'w2', name: 'Moon', offDays: ['2026-12-04'] },
      ],
    };
    const usersChanged = applyOffDayOverridesToPayload('/api/users', usersPayload, overrides, '2026-12-23');
    assert.equal(usersChanged, true);
    assert.deepEqual(usersPayload.data[0].offDays, ['2026-12-23', '2026-12-25']);
    // Respects native upstream offDays when already present
    assert.deepEqual(usersPayload.data[1].offDays, ['2026-12-04']);

    const dashboardPayload = {
      success: true,
      data: {
        dailyWorkersProgress: [
          { workerId: 'w1', todayNewsTarget: 306, todayVideoTarget: 30, targetCompletionPercentage: 50, targetMet: false, status: 'IN_PROGRESS' },
          { workerId: 'w2', todayNewsTarget: 204, todayVideoTarget: 30, targetCompletionPercentage: 50, targetMet: false, status: 'IN_PROGRESS' },
        ],
      },
    };
    const dashChanged = applyOffDayOverridesToPayload('/api/dashboard/admin', dashboardPayload, overrides, '2026-12-23');
    assert.equal(dashChanged, true);
    assert.equal(dashboardPayload.data.dailyWorkersProgress[0].todayNewsTarget, 0);
    assert.equal(dashboardPayload.data.dailyWorkersProgress[0].todayVideoTarget, 0);
    assert.equal((dashboardPayload.data.dailyWorkersProgress[0] as any).isOffDay, true);
    assert.equal(dashboardPayload.data.dailyWorkersProgress[1].todayNewsTarget, 204);

    const reportPayload = {
      success: true,
      data: {
        date: '2026-12-25',
        workers: [
          { workerId: 'w1', newsTarget: 306, videoTarget: 30, hasTargets: true, targetMet: false },
        ],
      },
    };
    const reportChanged = applyOffDayOverridesToPayload('/api/reports/daily-performance', reportPayload, overrides, '2026-12-23');
    assert.equal(reportChanged, true);
    assert.equal(reportPayload.data.workers[0].newsTarget, 0);
    assert.equal(reportPayload.data.workers[0].hasTargets, false);
    assert.equal((reportPayload.data.workers[0] as any).isOffDay, true);
  });
});
