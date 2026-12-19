import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ProfileOverrideEntry, ProfileOverrideMap } from './profile-override-utils';

const STORE_PATH = path.join(os.tmpdir(), 'newswork-profile-overrides.json');

let memoryCache: ProfileOverrideMap | null = null;
let loadPromise: Promise<ProfileOverrideMap> | null = null;

async function readStoreFromDisk(): Promise<ProfileOverrideMap> {
  if (memoryCache) return memoryCache;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const raw = await fs.readFile(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        memoryCache = parsed as ProfileOverrideMap;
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

async function persistStoreToDisk(data: ProfileOverrideMap): Promise<void> {
  const tempPath = `${STORE_PATH}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data), 'utf8');
  await fs.rename(tempPath, STORE_PATH);
}

export async function getProfileOverrides(): Promise<ProfileOverrideMap> {
  return readStoreFromDisk();
}

export async function setProfileOverride(
  userId: string,
  entry: ProfileOverrideEntry,
): Promise<void> {
  const store = await readStoreFromDisk();
  const next: ProfileOverrideMap = {
    ...store,
    [userId]: entry,
  };
  memoryCache = next;
  await persistStoreToDisk(next).catch(() => {});
}

export async function deleteProfileOverride(userId: string): Promise<void> {
  const store = await readStoreFromDisk();
  if (!(userId in store)) return;
  const next = { ...store };
  delete next[userId];
  memoryCache = next;
  await persistStoreToDisk(next).catch(() => {});
}
