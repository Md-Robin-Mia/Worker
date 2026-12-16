import {
  aggregateTargetCompletion,
  calculateTargetCompletion,
  type IDailyWorkerPerformance,
} from '@newswork/shared';

export type DailyReportStatusFilter = 'all' | 'met' | 'in_progress' | 'no_target';
export type DailyReportSortKey = 'completion' | 'news' | 'videos' | 'name';

export interface EnrichedDailyReportWorker extends IDailyWorkerPerformance {
  hasTargets: boolean;
  targetMet: boolean;
  newsTargetMet: boolean;
  videoTargetMet: boolean;
  remainingNews: number;
  remainingVideos: number;
  newsCompletionPercentage: number;
  videoCompletionPercentage: number;
  completionPercentage: number;
}

export interface DailyReportSummary {
  totalWorkers: number;
  assignedWorkers: number;
  targetsMetCount: number;
  inProgressCount: number;
  noTargetCount: number;
  totalNews: number;
  totalNewsTarget: number;
  totalVideos: number;
  totalVideoTarget: number;
  overallCompletionPercentage: number;
}

export interface DailyReportFilterOptions {
  searchQuery?: string;
  statusFilter?: DailyReportStatusFilter;
  departmentFilter?: string;
  sortKey?: DailyReportSortKey;
}

export function enrichDailyReportWorkers(
  workers: IDailyWorkerPerformance[],
): EnrichedDailyReportWorker[] {
  return workers.map((worker) => {
    const progress = calculateTargetCompletion({
      newsCount: worker.newsCount,
      videoCount: worker.videoCount,
      newsTarget: worker.newsTarget,
      videoTarget: worker.videoTarget,
    });

    return {
      ...worker,
      hasTargets: progress.hasTarget,
      targetMet: progress.targetMet,
      newsTargetMet: progress.newsTargetMet,
      videoTargetMet: progress.videoTargetMet,
      remainingNews: progress.remainingNews,
      remainingVideos: progress.remainingVideos,
      newsCompletionPercentage: progress.newsCompletionPercentage,
      videoCompletionPercentage: progress.videoCompletionPercentage,
      completionPercentage: progress.completionPercentage,
    };
  });
}

export function computeDailyReportSummary(
  workers: EnrichedDailyReportWorker[],
): DailyReportSummary {
  let assignedWorkers = 0;
  let targetsMetCount = 0;
  let inProgressCount = 0;
  let noTargetCount = 0;
  let totalNews = 0;
  let totalNewsTarget = 0;
  let totalVideos = 0;
  let totalVideoTarget = 0;

  for (const worker of workers) {
    totalNews += worker.newsCount;
    totalNewsTarget += worker.newsTarget;
    totalVideos += worker.videoCount;
    totalVideoTarget += worker.videoTarget;

    if (!worker.hasTargets) {
      noTargetCount += 1;
    } else {
      assignedWorkers += 1;
      if (worker.targetMet) {
        targetsMetCount += 1;
      } else {
        inProgressCount += 1;
      }
    }
  }

  const aggregated = aggregateTargetCompletion(
    workers.map((worker) => ({
      newsCount: worker.newsCount,
      videoCount: worker.videoCount,
      newsTarget: worker.newsTarget,
      videoTarget: worker.videoTarget,
    })),
  );

  return {
    totalWorkers: workers.length,
    assignedWorkers,
    targetsMetCount,
    inProgressCount,
    noTargetCount,
    totalNews,
    totalNewsTarget,
    totalVideos,
    totalVideoTarget,
    overallCompletionPercentage: aggregated.completionPercentage,
  };
}

export function filterAndSortDailyReportRows(
  workers: EnrichedDailyReportWorker[],
  options: DailyReportFilterOptions = {},
): EnrichedDailyReportWorker[] {
  const normalizedSearch = (options.searchQuery ?? '').trim().toLowerCase();
  const statusFilter = options.statusFilter ?? 'all';
  const departmentFilter = options.departmentFilter ?? 'all';
  const sortKey = options.sortKey ?? 'completion';

  const filtered = workers.filter((worker) => {
    if (statusFilter === 'met' && !(worker.hasTargets && worker.targetMet)) {
      return false;
    }
    if (statusFilter === 'in_progress' && !(worker.hasTargets && !worker.targetMet)) {
      return false;
    }
    if (statusFilter === 'no_target' && worker.hasTargets) {
      return false;
    }

    if (departmentFilter !== 'all' && worker.departmentName !== departmentFilter) {
      return false;
    }

    if (normalizedSearch) {
      const haystack = `${worker.name} ${worker.email ?? ''} ${worker.departmentName ?? ''}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sortKey === 'news') {
      if (b.newsCount !== a.newsCount) return b.newsCount - a.newsCount;
      return a.name.localeCompare(b.name);
    }
    if (sortKey === 'videos') {
      if (b.videoCount !== a.videoCount) return b.videoCount - a.videoCount;
      return a.name.localeCompare(b.name);
    }
    if (sortKey === 'name') {
      return a.name.localeCompare(b.name);
    }

    // Default: 'completion' (assigned & met/highest % first, unassigned last)
    if (a.hasTargets !== b.hasTargets) {
      return a.hasTargets ? -1 : 1;
    }
    if (b.completionPercentage !== a.completionPercentage) {
      return b.completionPercentage - a.completionPercentage;
    }
    const totalDoneDiff = b.newsCount + b.videoCount - (a.newsCount + a.videoCount);
    if (totalDoneDiff !== 0) return totalDoneDiff;
    return a.name.localeCompare(b.name);
  });
}

export function shiftIsoDateString(dateStr: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day + deltaDays));
  if (Number.isNaN(utcDate.getTime())) return dateStr;

  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(value: string | number): string {
  const raw = String(value ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

export function buildDailyReportCsv(
  dateStr: string,
  workers: EnrichedDailyReportWorker[],
): string {
  const headers = [
    'Date',
    'Worker',
    'Email',
    'Department',
    'News Submitted',
    'News Target',
    'Videos Uploaded',
    'Video Target',
    'Completion (%)',
    'Status',
  ];

  const rows = workers.map((worker) => {
    const statusLabel = !worker.hasTargets
      ? 'No target assigned'
      : worker.targetMet
        ? 'Target met'
        : 'In progress';

    return [
      dateStr,
      worker.name,
      worker.email || '',
      worker.departmentName || 'General Desk',
      worker.newsCount,
      worker.newsTarget,
      worker.videoCount,
      worker.videoTarget,
      worker.hasTargets ? `${worker.completionPercentage}%` : '—',
      statusLabel,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}
