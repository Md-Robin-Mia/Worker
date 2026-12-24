/**
 * Pure helpers for deduplicating identical video files across multiple
 * Facebook pages, running bounded parallel uploads, and formatting live
 * upload speed & ETA telemetry.
 */

export interface UploadFileDescriptor {
  field: string;
  key: string;
  size: number;
}

export interface UploadDedupGroup<T extends UploadFileDescriptor = UploadFileDescriptor> {
  key: string;
  items: T[];
  fields: string[];
  representative: T;
  size: number;
}

export interface UploadDedupSummary {
  totalAssignments: number;
  uniqueUploads: number;
  rawTotalBytes: number;
  uniqueTotalBytes: number;
  savedBytes: number;
}

export function getFileDedupKey(file: { name: string; size: number; lastModified: number }): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

export function groupUploadFilesForDedup<T extends UploadFileDescriptor>(
  files: T[],
): UploadDedupGroup<T>[] {
  const byKey = new Map<string, T[]>();
  for (const item of files) {
    const existing = byKey.get(item.key);
    if (existing) {
      existing.push(item);
    } else {
      byKey.set(item.key, [item]);
    }
  }

  return Array.from(byKey.entries()).map(([key, items]) => ({
    key,
    items,
    fields: items.map((i) => i.field),
    representative: items[0],
    size: items[0].size,
  }));
}

export function summarizeUploadDedup(files: UploadFileDescriptor[]): UploadDedupSummary {
  const groups = groupUploadFilesForDedup(files);
  const rawTotalBytes = files.reduce((sum, f) => sum + Math.max(0, f.size), 0);
  const uniqueTotalBytes = groups.reduce((sum, g) => sum + Math.max(0, g.size), 0);
  return {
    totalAssignments: files.length,
    uniqueUploads: groups.length,
    rawTotalBytes,
    uniqueTotalBytes,
    savedBytes: Math.max(0, rawTotalBytes - uniqueTotalBytes),
  };
}

export async function runAsyncPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function next(): Promise<void> {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}

export function formatUploadSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '';
  const mb = bytesPerSec / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB/s`;
  const kb = bytesPerSec / 1024;
  return `${Math.max(1, Math.round(kb))} KB/s`;
}

export function formatUploadEta(remainingBytes: number, bytesPerSec: number): string {
  if (!Number.isFinite(remainingBytes) || remainingBytes <= 0) return '';
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '';
  const seconds = Math.ceil(remainingBytes / bytesPerSec);
  if (seconds <= 1) return '~1s left';
  if (seconds < 60) return `~${seconds}s left`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `~${mins}m ${secs}s left` : `~${mins}m left`;
}

export interface MetaResumableOffsetTarget {
  field: string;
  pageConfigId: string;
  fbPageId: string;
  uploadSessionId: string;
  videoId: string;
  fileSize: number;
  startOffset: number;
  endOffset: number;
  pageName?: string;
  pageUrl?: string;
  linkedFacebookPageId?: string | null;
  fileName?: string;
}

export function isMetaResumableTargetComplete(
  target: Pick<MetaResumableOffsetTarget, 'startOffset' | 'endOffset'>,
  fileSize: number,
): boolean {
  const start = Number(target.startOffset);
  const end = Number(target.endOffset);
  if (!Number.isFinite(start) || start < 0) return false;
  if (fileSize > 0 && start >= fileSize) return true;
  if (Number.isFinite(end) && end > 0 && start >= end) return true;
  return false;
}

export function computeNextMetaResumableStep<T extends MetaResumableOffsetTarget>(
  targets: T[],
  fileSize: number,
  maxChunkBytes: number,
  options?: { ignoreMetaWindowCap?: boolean },
): {
  done: boolean;
  offset: number;
  stepSize: number;
  completedTargets: T[];
  incompleteTargets: T[];
} {
  const completedTargets: T[] = [];
  const incompleteTargets: T[] = [];

  for (const target of targets) {
    if (isMetaResumableTargetComplete(target, fileSize)) {
      completedTargets.push(target);
    } else {
      incompleteTargets.push(target);
    }
  }

  if (incompleteTargets.length === 0) {
    return {
      done: true,
      offset: fileSize,
      stepSize: 0,
      completedTargets,
      incompleteTargets: [],
    };
  }

  const normalizedStarts = incompleteTargets.map((t) => {
    const start = Number(t.startOffset);
    return Number.isFinite(start) && start > 0 ? Math.min(fileSize, Math.floor(start)) : 0;
  });
  const offset = Math.min(...normalizedStarts);

  const safeMaxChunk = Math.max(262144, Math.floor(maxChunkBytes));
  if (options?.ignoreMetaWindowCap) {
    const stepSize = Math.max(1, Math.min(safeMaxChunk, fileSize - offset));
    return {
      done: false,
      offset,
      stepSize,
      completedTargets,
      incompleteTargets,
    };
  }

  const atOffset = incompleteTargets.filter((t, i) => normalizedStarts[i] === offset);
  const windowCandidates = atOffset.map((t) => {
    const end = Number(t.endOffset);
    if (Number.isFinite(end) && end > offset) {
      return Math.min(fileSize, Math.floor(end)) - offset;
    }
    return fileSize - offset;
  });
  const minWindow = Math.max(1, Math.min(...windowCandidates));
  const stepSize = Math.max(1, Math.min(safeMaxChunk, minWindow, fileSize - offset));

  return {
    done: false,
    offset,
    stepSize,
    completedTargets,
    incompleteTargets,
  };
}

/**
 * Strips non-essential UTF-8 strings (Bangla filenames, page names, URLs)
 * before encoding into x-meta-targets header so multi-page uploads never hit
 * HTTP 431 Request Header Fields Too Large.
 */
export function buildCompactMetaTargetHeaderPayload(
  targets: MetaResumableOffsetTarget[],
): Array<{
  field: string;
  pageConfigId: string;
  fbPageId: string;
  uploadSessionId: string;
  videoId: string;
  fileSize: number;
  startOffset: number;
  endOffset: number;
}> {
  return targets.map((t) => ({
    field: t.field,
    pageConfigId: t.pageConfigId,
    fbPageId: t.fbPageId,
    uploadSessionId: t.uploadSessionId,
    videoId: t.videoId,
    fileSize: t.fileSize,
    startOffset: t.startOffset,
    endOffset: t.endOffset,
  }));
}

const MIN_ADAPTIVE_CHUNK_BYTES = 2 * 1024 * 1024;
const MID_ADAPTIVE_CHUNK_BYTES = 4 * 1024 * 1024;

/**
 * Dynamically tunes browser upload chunk size:
 * - On stall/timeout/error: halves down toward 2 MB for stability.
 * - On fast links (>= 2.5 MB/s): ramps up to maxChunkBytes (e.g., 8 MB on Render).
 * - On slow links (< 1 MB/s): keeps chunks around 2–4 MB so progress ticks steadily.
 */
export function computeAdaptiveChunkBytes(
  currentChunkBytes: number,
  maxChunkBytes: number,
  measuredSpeedBytesPerSec: number,
  hadError: boolean,
): number {
  const safeMax = Math.max(262144, Math.floor(maxChunkBytes));
  const safeMin = Math.min(safeMax, MIN_ADAPTIVE_CHUNK_BYTES);
  const current = Math.max(safeMin, Math.min(safeMax, Math.floor(currentChunkBytes || safeMin)));

  if (hadError) {
    return Math.max(safeMin, Math.floor(current / 2));
  }
  if (!Number.isFinite(measuredSpeedBytesPerSec) || measuredSpeedBytesPerSec <= 0) {
    return current;
  }
  const mbPerSec = measuredSpeedBytesPerSec / (1024 * 1024);
  if (mbPerSec >= 2.5) {
    return safeMax;
  }
  if (mbPerSec >= 1.0) {
    return Math.min(safeMax, Math.max(current, MID_ADAPTIVE_CHUNK_BYTES));
  }
  return Math.min(safeMax, Math.max(safeMin, 3 * 1024 * 1024));
}

/**
 * Returns true when a server-side Meta sub-chunk loop has exceeded its wall-clock
 * budget after completing at least one sub-chunk, so the HTTP response returns
 * promptly with updated offsets instead of hanging past the browser timeout.
 */
export function shouldYieldMetaSubChunkLoop(
  startedAtMs: number,
  nowMs: number,
  budgetMs: number,
  completedSubChunks: number,
): boolean {
  if (completedSubChunks < 1) return false;
  return nowMs - startedAtMs >= budgetMs;
}


