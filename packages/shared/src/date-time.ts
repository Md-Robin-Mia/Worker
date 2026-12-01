export const BANGLADESH_TIME_ZONE = 'Asia/Dhaka';

type DateTimeParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
};

const bangladeshDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: BANGLADESH_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function getBangladeshParts(date: Date): DateTimeParts {
  const parts = bangladeshDateTimeFormatter.formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
    millisecond: date.getUTCMilliseconds(),
  };
}

export function formatDateInBangladesh(value: Date = new Date()): string {
  if (Number.isNaN(value.getTime())) {
    throw new RangeError('Invalid date');
  }

  const { year, month, day } = getBangladeshParts(value);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function toUtcMilliseconds(parts: DateTimeParts): number {
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, parts.second, parts.millisecond);
  return date.getTime();
}

function parseLocalDateTime(value: string): DateTimeParts | null {
  const normalized = value.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/.exec(normalized);
  if (!match) return null;

  const parts: DateTimeParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4] ?? 0),
    minute: Number(match[5] ?? 0),
    second: Number(match[6] ?? 0),
    millisecond: Number((match[7] ?? '').padEnd(3, '0') || 0),
  };

  const date = new Date(toUtcMilliseconds(parts));
  if (
    date.getUTCFullYear() !== parts.year ||
    date.getUTCMonth() + 1 !== parts.month ||
    date.getUTCDate() !== parts.day ||
    date.getUTCHours() !== parts.hour ||
    date.getUTCMinutes() !== parts.minute ||
    date.getUTCSeconds() !== parts.second ||
    date.getUTCMilliseconds() !== parts.millisecond
  ) {
    return null;
  }

  return parts;
}

function getBangladeshOffset(timestamp: number): number {
  return toUtcMilliseconds(getBangladeshParts(new Date(timestamp))) - timestamp;
}

export function parseDateTimeInBangladesh(value: string): Date | null {
  const input = value.trim();
  if (!input) return null;

  if (/(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC)$/i.test(input)) {
    const date = new Date(input);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const parts = parseLocalDateTime(input);
  if (!parts) return null;

  const localAsUtc = toUtcMilliseconds(parts);
  let timestamp = localAsUtc;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const nextTimestamp = localAsUtc - getBangladeshOffset(timestamp);
    if (nextTimestamp === timestamp) break;
    timestamp = nextTimestamp;
  }

  const date = new Date(timestamp);
  const actual = getBangladeshParts(date);
  if (
    actual.year !== parts.year ||
    actual.month !== parts.month ||
    actual.day !== parts.day ||
    actual.hour !== parts.hour ||
    actual.minute !== parts.minute ||
    actual.second !== parts.second ||
    actual.millisecond !== parts.millisecond
  ) {
    return null;
  }

  return date;
}

export function formatDateTimeLocalInBangladesh(value: Date | string): string {
  const date = value instanceof Date
    ? value
    : parseDateTimeInBangladesh(value);
  if (!date || Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid date and time');
  }

  const { year, month, day, hour, minute } = getBangladeshParts(date);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
