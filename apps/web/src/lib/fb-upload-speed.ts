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
