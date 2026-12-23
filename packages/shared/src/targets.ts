export interface DailyTargetProgressInput {
  newsCount: number;
  videoCount: number;
  newsTarget: number;
  videoTarget: number;
}

export type DailyTargetStatus = 'TARGET_MET' | 'IN_PROGRESS';

export interface DailyTargetProgressResult {
  hasTarget: boolean;
  newsTargetMet: boolean;
  videoTargetMet: boolean;
  targetMet: boolean;
  status: DailyTargetStatus;
  totalTarget: number;
  totalDone: number;
  cappedNewsCount: number;
  cappedVideoCount: number;
  cappedCompleted: number;
  remainingNews: number;
  remainingVideos: number;
  newsCompletionPercentage: number;
  videoCompletionPercentage: number;
  completionPercentage: number;
}

function toNonNegativeNumber(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return num;
}

/**
 * Computes daily target completion strictly requiring BOTH news and video targets
 * to be fulfilled individually before reporting 100% or TARGET_MET.
 * Extra work in one category never compensates for missing work in the other.
 */
export function calculateTargetCompletion(
  input: DailyTargetProgressInput,
): DailyTargetProgressResult {
  const safeNewsCount = toNonNegativeNumber(input.newsCount);
  const safeVideoCount = toNonNegativeNumber(input.videoCount);
  const safeNewsTarget = toNonNegativeNumber(input.newsTarget);
  const safeVideoTarget = toNonNegativeNumber(input.videoTarget);

  const totalTarget = safeNewsTarget + safeVideoTarget;
  const totalDone = safeNewsCount + safeVideoCount;
  const hasTarget = totalTarget > 0;

  const newsTargetMet = safeNewsTarget === 0 || safeNewsCount >= safeNewsTarget;
  const videoTargetMet = safeVideoTarget === 0 || safeVideoCount >= safeVideoTarget;
  const targetMet = hasTarget && newsTargetMet && videoTargetMet;

  const cappedNewsCount =
    safeNewsTarget > 0 ? Math.min(safeNewsCount, safeNewsTarget) : 0;
  const cappedVideoCount =
    safeVideoTarget > 0 ? Math.min(safeVideoCount, safeVideoTarget) : 0;
  const cappedCompleted = cappedNewsCount + cappedVideoCount;

  const newsCompletionPercentage =
    safeNewsTarget > 0
      ? Math.min(100, Math.round((safeNewsCount / safeNewsTarget) * 100))
      : 100;
  const videoCompletionPercentage =
    safeVideoTarget > 0
      ? Math.min(100, Math.round((safeVideoCount / safeVideoTarget) * 100))
      : 100;

  let completionPercentage = 0;
  if (hasTarget) {
    if (targetMet) {
      completionPercentage = 100;
    } else {
      const rawPct = Math.round((cappedCompleted / totalTarget) * 100);
      completionPercentage = Math.min(99, rawPct);
    }
  }

  return {
    hasTarget,
    newsTargetMet,
    videoTargetMet,
    targetMet,
    status: targetMet ? 'TARGET_MET' : 'IN_PROGRESS',
    totalTarget,
    totalDone,
    cappedNewsCount,
    cappedVideoCount,
    cappedCompleted,
    remainingNews: Math.max(0, safeNewsTarget - safeNewsCount),
    remainingVideos: Math.max(0, safeVideoTarget - safeVideoCount),
    newsCompletionPercentage,
    videoCompletionPercentage,
    completionPercentage,
  };
}

export interface AggregateTargetCompletionResult {
  hasTarget: boolean;
  allTargetsMet: boolean;
  totalTarget: number;
  cappedCompleted: number;
  totalDone: number;
  completionPercentage: number;
}

/**
 * Aggregates target completion across multiple workers, capping each worker's
 * news and video counts against their own news/video targets.
 */
export function aggregateTargetCompletion(
  entries: DailyTargetProgressInput[],
): AggregateTargetCompletionResult {
  let totalTarget = 0;
  let cappedCompleted = 0;
  let totalDone = 0;
  let hasAnyAssignedTarget = false;
  let allAssignedTargetsMet = true;

  for (const entry of entries) {
    const progress = calculateTargetCompletion(entry);
    totalTarget += progress.totalTarget;
    cappedCompleted += progress.cappedCompleted;
    totalDone += progress.totalDone;
    if (progress.hasTarget) {
      hasAnyAssignedTarget = true;
      if (!progress.targetMet) {
        allAssignedTargetsMet = false;
      }
    }
  }

  const allTargetsMet = hasAnyAssignedTarget && allAssignedTargetsMet;
  let completionPercentage = 0;
  if (hasAnyAssignedTarget && totalTarget > 0) {
    if (allTargetsMet) {
      completionPercentage = 100;
    } else {
      completionPercentage = Math.min(
        99,
        Math.round((cappedCompleted / totalTarget) * 100),
      );
    }
  }

  return {
    hasTarget: hasAnyAssignedTarget,
    allTargetsMet,
    totalTarget,
    cappedCompleted,
    totalDone,
    completionPercentage,
  };
}

export type MissedTargetCategory = 'news' | 'video';

export interface DailyMissDayInput {
  date: string;
  newsCount: number;
  newsTarget: number;
  videoCount: number;
  videoTarget: number;
}

export interface DailyMissDaySnapshot {
  date: string;
  newsCount: number;
  newsTarget: number;
  videoCount: number;
  videoTarget: number;
  missedCategories: MissedTargetCategory[];
}

export interface ThreeDayMissEvaluation {
  eligible: boolean;
  missedDays: DailyMissDaySnapshot[];
  missedCategories: MissedTargetCategory[];
  missedNewsDays: number;
  missedVideoDays: number;
  totalNewsShortfall: number;
  totalVideoShortfall: number;
}

/**
 * Evaluates whether a worker missed their assigned daily target on EVERY day
 * in `expectedDates` (typically the 3 consecutive days preceding today in Asia/Dhaka).
 * Requires an assigned target on each day; off-days with 0/0 target break the streak.
 */
export function evaluateConsecutiveTargetMiss(
  entries: DailyMissDayInput[],
  expectedDates: string[],
): ThreeDayMissEvaluation {
  if (expectedDates.length === 0) {
    return {
      eligible: false,
      missedDays: [],
      missedCategories: [],
      missedNewsDays: 0,
      missedVideoDays: 0,
      totalNewsShortfall: 0,
      totalVideoShortfall: 0,
    };
  }

  const byDate = new Map<string, DailyMissDayInput>();
  for (const entry of entries) {
    byDate.set(entry.date, entry);
  }

  const missedDays: DailyMissDaySnapshot[] = [];
  let missedNewsDays = 0;
  let missedVideoDays = 0;
  let totalNewsShortfall = 0;
  let totalVideoShortfall = 0;

  for (const date of expectedDates) {
    const day = byDate.get(date);
    if (!day) {
      return {
        eligible: false,
        missedDays: [],
        missedCategories: [],
        missedNewsDays: 0,
        missedVideoDays: 0,
        totalNewsShortfall: 0,
        totalVideoShortfall: 0,
      };
    }

    const newsCount = toNonNegativeNumber(day.newsCount);
    const videoCount = toNonNegativeNumber(day.videoCount);
    const newsTarget = toNonNegativeNumber(day.newsTarget);
    const videoTarget = toNonNegativeNumber(day.videoTarget);

    const progress = calculateTargetCompletion({
      newsCount,
      newsTarget,
      videoCount,
      videoTarget,
    });

    // Must have had a target assigned AND failed to complete it
    if (!progress.hasTarget || progress.targetMet) {
      return {
        eligible: false,
        missedDays: [],
        missedCategories: [],
        missedNewsDays: 0,
        missedVideoDays: 0,
        totalNewsShortfall: 0,
        totalVideoShortfall: 0,
      };
    }

    const missedCategories: MissedTargetCategory[] = [];
    if (newsTarget > 0 && !progress.newsTargetMet) {
      missedCategories.push('news');
      missedNewsDays += 1;
      totalNewsShortfall += progress.remainingNews;
    }
    if (videoTarget > 0 && !progress.videoTargetMet) {
      missedCategories.push('video');
      missedVideoDays += 1;
      totalVideoShortfall += progress.remainingVideos;
    }

    missedDays.push({
      date,
      newsCount,
      newsTarget,
      videoCount,
      videoTarget,
      missedCategories,
    });
  }

  const categorySet = new Set<MissedTargetCategory>();
  for (const day of missedDays) {
    for (const cat of day.missedCategories) {
      categorySet.add(cat);
    }
  }

  const missedCategories: MissedTargetCategory[] = [];
  if (categorySet.has('news')) missedCategories.push('news');
  if (categorySet.has('video')) missedCategories.push('video');

  return {
    eligible: true,
    missedDays,
    missedCategories,
    missedNewsDays,
    missedVideoDays,
    totalNewsShortfall,
    totalVideoShortfall,
  };
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Verifies that a string is a strict YYYY-MM-DD real calendar date.
 */
export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const match = DATE_KEY_PATTERN.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/**
 * Filters valid YYYY-MM-DD offday keys, deduplicates them, and sorts ascending.
 */
export function normalizeOffDays(dates: readonly unknown[] | null | undefined): string[] {
  if (!Array.isArray(dates)) return [];
  const unique = new Set<string>();
  for (const raw of dates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (isValidDateKey(trimmed)) {
      unique.add(trimmed);
    }
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b));
}

/**
 * Returns true if the given YYYY-MM-DD date is marked as an offday for the worker.
 */
export function isWorkerOffDay(
  offDays: readonly string[] | null | undefined,
  dateKey: string,
): boolean {
  if (!Array.isArray(offDays) || offDays.length === 0 || !isValidDateKey(dateKey)) {
    return false;
  }
  return offDays.includes(dateKey.trim());
}

/**
 * Computes added and removed offday keys between previous and next normalized lists.
 */
export function diffOffDays(
  previousDates: readonly string[] | null | undefined,
  nextDates: readonly string[] | null | undefined,
): { added: string[]; removed: string[] } {
  const prevSet = new Set(normalizeOffDays(previousDates));
  const nextSet = new Set(normalizeOffDays(nextDates));
  const added: string[] = [];
  const removed: string[] = [];
  for (const d of nextSet) {
    if (!prevSet.has(d)) added.push(d);
  }
  for (const d of prevSet) {
    if (!nextSet.has(d)) removed.push(d);
  }
  added.sort((a, b) => a.localeCompare(b));
  removed.sort((a, b) => a.localeCompare(b));
  return { added, removed };
}

