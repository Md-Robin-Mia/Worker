import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { normalizeOffDays } from '@newswork/shared';
import type { OffDayOverrideMap } from './offday-override-utils';

const STORE_PATH = path.join(os.tmpdir(), 'newswork-worker-offdays.json');

let memoryCache: OffDayOverrideMap | null = null;
let loadPromise: Promise<OffDayOverrideMap> | null = null;

async function readStoreFromDisk(): Promise<OffDayOverrideMap> {
  if (memoryCache) return memoryCache;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const raw = await fs.readFile(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        memoryCache = parsed as OffDayOverrideMap;
        return memoryCache;
      }
    } catch {
      // File may not exist yet on first write
    }
    memoryCache = {};
    return memoryCache;
  })().finally(() => {
    loadPromise = null;
  });

  return loadPromise;
}

async function persistStoreToDisk(data: OffDayOverrideMap): Promise<void> {
  const tempPath = `${STORE_PATH}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data), 'utf8');
  await fs.rename(tempPath, STORE_PATH);
}

export async function getOffDayOverrides(): Promise<OffDayOverrideMap> {
  return readStoreFromDisk();
}

export async function getWorkerOffDayOverride(workerId: string): Promise<string[] | undefined> {
  const store = await readStoreFromDisk();
  return workerId in store ? normalizeOffDays(store[workerId]) : undefined;
}

export async function setWorkerOffDayOverride(
  workerId: string,
  offDays: string[],
): Promise<string[]> {
  const normalized = normalizeOffDays(offDays);
  const store = await readStoreFromDisk();
  const next: OffDayOverrideMap = {
    ...store,
    [workerId]: normalized,
  };
  memoryCache = next;
  await persistStoreToDisk(next).catch(() => {});
  return normalized;
}

export async function deleteWorkerOffDayOverride(workerId: string): Promise<void> {
  const store = await readStoreFromDisk();
  if (!(workerId in store)) return;
  const next = { ...store };
  delete next[workerId];
  memoryCache = next;
  await persistStoreToDisk(next).catch(() => {});
}
