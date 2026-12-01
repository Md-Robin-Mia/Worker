import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  formatDateInBangladesh,
  formatDateTimeLocalInBangladesh,
  parseDateTimeInBangladesh,
} from '@newswork/shared';

describe('Bangladesh date and time conversion', () => {
  test('formats calendar dates in Bangladesh across the UTC date boundary', () => {
    assert.equal(formatDateInBangladesh(new Date('2026-12-01T17:59:59.999Z')), '2026-12-01');
    assert.equal(formatDateInBangladesh(new Date('2026-12-01T18:00:00.000Z')), '2026-12-02');
  });

  test('formats UTC timestamps as Bangladesh local input, including a date rollover', () => {
    assert.equal(
      formatDateTimeLocalInBangladesh('2026-12-01T18:09:00.000Z'),
      '2026-12-02T00:09',
    );
  });

  test('converts datetime-local input from Bangladesh time to UTC', () => {
    assert.equal(
      parseDateTimeInBangladesh('2026-12-02T00:09')?.toISOString(),
      '2026-12-01T18:09:00.000Z',
    );
  });

  test('interprets metadata timestamps without an offset as Bangladesh local time', () => {
    assert.equal(
      parseDateTimeInBangladesh('2026-12-02T00:09:00')?.toISOString(),
      '2026-12-01T18:09:00.000Z',
    );
  });

  test('preserves fractional seconds in timezone-less metadata', () => {
    assert.equal(
      parseDateTimeInBangladesh('2026-12-02T00:09:00.125')?.toISOString(),
      '2026-12-01T18:09:00.125Z',
    );
  });

  test('preserves explicit timezone offsets from metadata', () => {
    assert.equal(
      parseDateTimeInBangladesh('2026-12-02T00:09:00+06:00')?.toISOString(),
      '2026-12-01T18:09:00.000Z',
    );
  });

  test('rejects invalid local date-time values', () => {
    assert.equal(parseDateTimeInBangladesh('2026-02-30T10:30'), null);
  });
});
