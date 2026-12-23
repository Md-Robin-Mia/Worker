import { formatDateInBangladesh, isValidDateKey, normalizeOffDays } from '@newswork/shared';

export interface CalendarCell {
  dateKey: string;
  day: number;
  inCurrentMonth: boolean;
  isWeekendFriday: boolean;
}

export interface YearMonth {
  year: number;
  month: number; // 0-indexed (0 = Jan, 11 = Dec)
}

export function getDhakaTodayKey(now: Date = new Date()): string {
  return formatDateInBangladesh(now);
}

export function parseYearMonthFromDateKey(dateKey: string): YearMonth {
  if (isValidDateKey(dateKey)) {
    const [y, m] = dateKey.split('-').map(Number);
    return { year: y, month: m - 1 };
  }
  const today = getDhakaTodayKey();
  const [y, m] = today.split('-').map(Number);
  return { year: y, month: m - 1 };
}

export function shiftYearMonth(current: YearMonth, deltaMonths: number): YearMonth {
  const utc = new Date(Date.UTC(current.year, current.month + deltaMonths, 1));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth(),
  };
}

export function toDateKey(year: number, monthIndex: number, day: number): string {
  const utc = new Date(Date.UTC(year, monthIndex, day));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthPrefix(ym: YearMonth): string {
  return `${ym.year}-${String(ym.month + 1).padStart(2, '0')}`;
}

export function formatMonthYearTitle(ym: YearMonth, locale: string = 'en-US'): string {
  const utc = new Date(Date.UTC(ym.year, ym.month, 1));
  return utc.toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatShortOffDayLabel(dateKey: string, locale: string = 'en-US'): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return utc.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

/**
 * Builds a complete Sunday-to-Saturday calendar grid (35 or 42 cells) for the given month.
 */
export function buildMonthCalendarGrid(ym: YearMonth): CalendarCell[] {
  const firstDayUtc = new Date(Date.UTC(ym.year, ym.month, 1));
  const startWeekday = firstDayUtc.getUTCDay(); // 0 = Sun ... 6 = Sat
  const daysInMonth = new Date(Date.UTC(ym.year, ym.month + 1, 0)).getUTCDate();
  const totalCells = startWeekday + daysInMonth > 35 ? 42 : 35;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const dayOffset = i - startWeekday + 1;
    const utc = new Date(Date.UTC(ym.year, ym.month, dayOffset));
    const dateKey = toDateKey(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    cells.push({
      dateKey,
      day: utc.getUTCDate(),
      inCurrentMonth: utc.getUTCFullYear() === ym.year && utc.getUTCMonth() === ym.month,
      isWeekendFriday: utc.getUTCDay() === 5,
    });
  }
  return cells;
}

export function toggleOffDayDate(currentDates: readonly string[], dateKey: string): string[] {
  if (!isValidDateKey(dateKey)) return normalizeOffDays(currentDates);
  const next = new Set(normalizeOffDays(currentDates));
  if (next.has(dateKey)) {
    next.delete(dateKey);
  } else {
    next.add(dateKey);
  }
  return Array.from(next).sort((a, b) => a.localeCompare(b));
}

export function removeMonthOffDays(currentDates: readonly string[], ym: YearMonth): string[] {
  const prefix = `${getMonthPrefix(ym)}-`;
  return normalizeOffDays(currentDates).filter((d) => !d.startsWith(prefix));
}

export function getMonthOffDays(currentDates: readonly string[], ym: YearMonth): string[] {
  const prefix = `${getMonthPrefix(ym)}-`;
  return normalizeOffDays(currentDates).filter((d) => d.startsWith(prefix));
}
