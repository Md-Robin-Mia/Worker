export const APP_NAME = 'NewsWork Manager';
export const APP_TIMEZONE = 'Asia/Dhaka';

export const COLORS = {
  navyBlue: '#101F40',
  primaryBlue: '#1677FF',
  background: '#F5F7FC',
  white: '#FFFFFF',
  successGreen: '#16B981',
  warningOrange: '#F59E0B',
  dangerRed: '#EF4444',
  purple: '#8B5CF6',
} as const;

export const DEFAULT_PAGE_SIZE = 20;

export const CATEGORIES = [
  'National',
  'Politics',
  'Economy & Business',
  'International',
  'Sports',
  'Entertainment',
  'Technology',
  'Crime & Justice',
  'Lifestyle & Health',
  'Opinion & Editorial',
] as const;

export interface DefaultWorkerTargetPreset {
  key: string;
  displayName: string;
  newsTarget: number;
  videoTarget: number;
}

export const DEFAULT_WORKER_TARGETS: readonly DefaultWorkerTargetPreset[] = [
  { key: 'sarjia jahan sarah', displayName: 'Sarjia Jahan Sarah', newsTarget: 255, videoTarget: 12 },
  { key: 'nasim', displayName: 'Nasim', newsTarget: 306, videoTarget: 30 },
  { key: 'moon', displayName: 'Moon', newsTarget: 204, videoTarget: 30 },
  { key: 'mishu nusrat', displayName: 'Mishu Nusrat', newsTarget: 306, videoTarget: 30 },
] as const;

export function getDefaultTargetForWorkerName(
  name?: string | null,
): { newsTarget: number; videoTarget: number } | null {
  if (!name) return null;
  const normalized = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return null;

  if (
    normalized.includes('sarjia jahan') ||
    normalized.includes('sara jahan') ||
    (normalized.includes('sarjia') && normalized.includes('sarah'))
  ) {
    return { newsTarget: 255, videoTarget: 12 };
  }
  if (
    normalized.includes('mishu nusrat') ||
    (normalized.includes('mishu') && normalized.includes('nusrat'))
  ) {
    return { newsTarget: 306, videoTarget: 30 };
  }
  if (normalized === 'nasim' || /\bnasim\b/.test(normalized) || /\bnaseem\b/.test(normalized)) {
    return { newsTarget: 306, videoTarget: 30 };
  }
  if (normalized === 'moon' || /\bmoon\b/.test(normalized)) {
    return { newsTarget: 204, videoTarget: 30 };
  }

  return null;
}

/**
 * Detects whether a worker's stored daily target still reflects an earlier preset
 * (1x news, legacy Mishu 102/130, or 3x video) so it updates cleanly to 3x news + original video.
 */
export function isLegacyDefaultTargetForWorker(
  name?: string | null,
  newsTarget?: number | null,
  videoTarget?: number | null,
): boolean {
  if (!name) return false;
  const normalized = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return false;

  const news = Number(newsTarget) || 0;
  const video = Number(videoTarget) || 0;

  if (
    normalized.includes('sarjia jahan') ||
    normalized.includes('sara jahan') ||
    (normalized.includes('sarjia') && normalized.includes('sarah'))
  ) {
    return (news === 85 && video === 12) || (news === 255 && video === 36);
  }
  if (
    normalized.includes('mishu nusrat') ||
    (normalized.includes('mishu') && normalized.includes('nusrat'))
  ) {
    return (
      (news === 102 && video === 30) ||
      (news === 102 && video === 130) ||
      (news === 306 && video === 90)
    );
  }
  if (normalized === 'nasim' || /\bnasim\b/.test(normalized) || /\bnaseem\b/.test(normalized)) {
    return (news === 102 && video === 30) || (news === 306 && video === 90);
  }
  if (normalized === 'moon' || /\bmoon\b/.test(normalized)) {
    return (news === 68 && video === 30) || (news === 204 && video === 90);
  }

  return false;
}

