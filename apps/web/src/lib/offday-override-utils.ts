import { isWorkerOffDay, normalizeOffDays } from '@newswork/shared';

export type OffDayOverrideMap = Record<string, string[]>;

function applyOffDaysToUserRecord(obj: any, overrides: OffDayOverrideMap): boolean {
  if (!obj || typeof obj !== 'object') return false;
  // If the upstream backend already returned offDays natively, do not override it
  if (Array.isArray(obj.offDays)) return false;
  const userId = obj.id || obj._id;
  if (!userId || typeof userId !== 'string') return false;
  if (!(userId in overrides)) return false;
  obj.offDays = normalizeOffDays(overrides[userId]);
  return true;
}

export function applyOffDayOverridesToPayload(
  pathname: string,
  payload: any,
  overrides: OffDayOverrideMap,
  activeDate: string,
): boolean {
  if (!payload || !payload.success || !payload.data) return false;
  if (Object.keys(overrides).length === 0) return false;

  let changed = false;

  if (pathname === '/api/users' && Array.isArray(payload.data)) {
    for (const member of payload.data) {
      if (applyOffDaysToUserRecord(member, overrides)) changed = true;
    }
    return changed;
  }

  if (/^\/api\/users\/[^/]+\/profile$/.test(pathname) && payload.data.worker) {
    if (applyOffDaysToUserRecord(payload.data.worker, overrides)) changed = true;
    const workerId = payload.data.worker.id || payload.data.worker._id;
    const workerOffDays = workerId ? overrides[String(workerId)] : undefined;
    if (
      payload.data.stats?.today &&
      !payload.data.stats.today.isOffDay &&
      isWorkerOffDay(workerOffDays, payload.data.stats.today.date || activeDate)
    ) {
      payload.data.stats.today.isOffDay = true;
      payload.data.stats.today.newsTarget = 0;
      payload.data.stats.today.videoTarget = 0;
      payload.data.stats.today.remainingNews = 0;
      payload.data.stats.today.remainingVideos = 0;
      payload.data.stats.today.targetCompletionPercentage = 0;
      payload.data.stats.today.completionPercentage = 0;
      payload.data.stats.today.targetMet = false;
      payload.data.stats.today.status = 'IN_PROGRESS';
      changed = true;
    }
    return changed;
  }

  if (
    pathname === '/api/dashboard/stats' ||
    pathname === '/api/dashboard/admin' ||
    pathname === '/api/dashboard/manager' ||
    pathname === '/api/dashboard/worker'
  ) {
    if (Array.isArray(payload.data.dailyWorkersProgress)) {
      for (const worker of payload.data.dailyWorkersProgress) {
        const wId = worker?.workerId || worker?.id || worker?._id;
        if (!wId || typeof wId !== 'string') continue;
        if (isWorkerOffDay(overrides[wId], activeDate)) {
          if (
            !worker.isOffDay ||
            Number(worker.todayNewsTarget) !== 0 ||
            Number(worker.todayVideoTarget) !== 0
          ) {
            worker.isOffDay = true;
            worker.todayNewsTarget = 0;
            worker.todayVideoTarget = 0;
            worker.targetCompletionPercentage = 0;
            worker.targetMet = false;
            worker.status = 'IN_PROGRESS';
            changed = true;
          }
        }
      }
    }
    return changed;
  }

  if (pathname === '/api/reports/daily-performance' && Array.isArray(payload.data.workers)) {
    const reportDate = typeof payload.data.date === 'string' && payload.data.date
      ? payload.data.date
      : activeDate;
    for (const worker of payload.data.workers) {
      const wId = worker?.workerId || worker?.id || worker?._id;
      if (!wId || typeof wId !== 'string') continue;
      if (isWorkerOffDay(overrides[wId], reportDate)) {
        if (
          !worker.isOffDay ||
          Number(worker.newsTarget) !== 0 ||
          Number(worker.videoTarget) !== 0
        ) {
          worker.isOffDay = true;
          worker.newsTarget = 0;
          worker.videoTarget = 0;
          worker.hasTargets = false;
          worker.targetMet = false;
          changed = true;
        }
      }
    }
    return changed;
  }

  return changed;
}
