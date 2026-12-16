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
