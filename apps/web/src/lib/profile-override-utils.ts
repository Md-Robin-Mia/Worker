export interface ProfileOverrideEntry {
  avatarUrl: string;
  name?: string;
  updatedAt: string;
}

export type ProfileOverrideMap = Record<string, ProfileOverrideEntry>;

function applyOverrideToUserObj(obj: any, overrides: ProfileOverrideMap): boolean {
  if (!obj || typeof obj !== 'object') return false;
  const userId = obj.id || obj._id || obj.workerId;
  if (!userId || typeof userId !== 'string') return false;
  const override = overrides[userId];
  if (!override) return false;

  obj.avatarUrl = override.avatarUrl;
  if (override.name && typeof obj.name === 'string') {
    obj.name = override.name;
  }
  return true;
}

export function applyProfileOverridesToPayload(
  pathname: string,
  payload: any,
  overrides: ProfileOverrideMap,
): boolean {
  if (!payload || !payload.success || !payload.data) return false;
  if (Object.keys(overrides).length === 0) return false;

  let changed = false;

  if (pathname === '/api/auth/me') {
    if (applyOverrideToUserObj(payload.data, overrides)) changed = true;
    return changed;
  }

  if (pathname === '/api/auth/login' && payload.data.user) {
    if (applyOverrideToUserObj(payload.data.user, overrides)) changed = true;
    return changed;
  }

  if (pathname === '/api/users' && Array.isArray(payload.data)) {
    for (const member of payload.data) {
      if (applyOverrideToUserObj(member, overrides)) changed = true;
    }
    return changed;
  }

  if (/^\/api\/users\/[^/]+\/profile$/.test(pathname) && payload.data.worker) {
    if (applyOverrideToUserObj(payload.data.worker, overrides)) changed = true;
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
        if (applyOverrideToUserObj(worker, overrides)) changed = true;
      }
    }
    if (Array.isArray(payload.data.topPerformers)) {
      for (const performer of payload.data.topPerformers) {
        if (applyOverrideToUserObj(performer, overrides)) changed = true;
      }
    }
    if (Array.isArray(payload.data.targetMissOverview?.workers)) {
      for (const worker of payload.data.targetMissOverview.workers) {
        if (applyOverrideToUserObj(worker, overrides)) changed = true;
      }
    }
    return changed;
  }

  if (pathname === '/api/reports/daily-performance' && Array.isArray(payload.data.workers)) {
    for (const worker of payload.data.workers) {
      if (applyOverrideToUserObj(worker, overrides)) changed = true;
    }
    return changed;
  }

  if (
    pathname === '/api/targets/miss-alerts/summary' &&
    Array.isArray(payload.data.workers)
  ) {
    for (const worker of payload.data.workers) {
      if (applyOverrideToUserObj(worker, overrides)) changed = true;
    }
    return changed;
  }

  if (
    (pathname === '/api/submissions/news' || pathname === '/api/submissions/videos') &&
    Array.isArray(payload.data.items)
  ) {
    for (const item of payload.data.items) {
      if (item?.workerId && typeof item.workerId === 'object') {
        if (applyOverrideToUserObj(item.workerId, overrides)) changed = true;
      }
    }
    return changed;
  }

  return changed;
}
