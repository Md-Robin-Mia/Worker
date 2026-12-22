import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  MAX_FACEBOOK_WATERMARK_VIDEO_BYTES,
  isAllowedFacebookVideoFile,
} from '@newswork/shared';

export const FB_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB (safely below Cloud Run 32 MiB proxy limit)
export const MAX_FB_UPLOAD_SESSION_FILES = 16;
export const MAX_FB_UPLOAD_SESSION_TOTAL_BYTES = MAX_FACEBOOK_WATERMARK_VIDEO_BYTES * 2;
const UPLOAD_SESSION_TTL_MS = 30 * 60 * 1000;

const UPLOAD_ROOT_DIR = path.join(os.tmpdir(), 'newswork-fb-uploads');
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const FIELD_REGEX = /^(master|page:[a-zA-Z0-9_-]{1,64})$/;

export interface ChunkUploadInitFileInput {
  field: string;
  name: string;
  mime: string;
  size: number;
}

export interface StoredChunkFileManifest {
  field: string;
  fileName: string;
  mimeType: string;
  expectedSize: number;
  receivedBytes: number;
  totalChunks: number;
  nextChunkIndex: number;
  storedFileName: string;
}

export interface UploadSessionManifest {
  uploadId: string;
  userId: string;
  createdAt: string;
  updatedAt: string;
  files: Record<string, StoredChunkFileManifest>;
}

export function isValidUploadSessionId(uploadId: string): boolean {
  return UUID_REGEX.test(uploadId.trim());
}

export function isValidUploadFieldKey(field: string): boolean {
  return FIELD_REGEX.test(field.trim());
}

function sanitizeOriginalFileName(name: string): string {
  const base = path.basename(name || 'video.mp4').replace(/[\x00-\x1f]/g, '');
  return (base || 'video.mp4').slice(0, 180);
}

function ensureConfinedPath(baseDir: string, relativeName: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativeName);
  if (!resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)) {
    throw new Error('Invalid upload path.');
  }
  return resolvedTarget;
}

function getSessionDir(uploadId: string): string {
  const cleanId = uploadId.trim();
  if (!isValidUploadSessionId(cleanId)) {
    throw new Error('Invalid upload session ID.');
  }
  return ensureConfinedPath(UPLOAD_ROOT_DIR, cleanId);
}

function toSafeStoredFileName(field: string): string {
  const clean = field.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `file_${clean}.bin`;
}

export async function pruneExpiredUploadSessions(): Promise<void> {
  try {
    const entries = await fs.readdir(UPLOAD_ROOT_DIR, { withFileTypes: true });
    const now = Date.now();
    await Promise.all(
      entries.map(async (entry) => {
        if (!entry.isDirectory()) return;
        const dirPath = ensureConfinedPath(UPLOAD_ROOT_DIR, entry.name);
        try {
          const stat = await fs.stat(dirPath);
          if (now - stat.mtimeMs > UPLOAD_SESSION_TTL_MS) {
            await fs.rm(dirPath, { recursive: true, force: true });
          }
        } catch {
          // Ignore single entry cleanup failures
        }
      }),
    );
  } catch {
    // Root directory may not exist yet
  }
}

export function validateChunkUploadInitFiles(
  files: unknown,
  chunkSizeBytes: number = FB_UPLOAD_CHUNK_BYTES,
): ChunkUploadInitFileInput[] {
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error('At least one video file descriptor is required to initialize upload.');
  }
  if (files.length > MAX_FB_UPLOAD_SESSION_FILES) {
    throw new Error(`Too many video files in a single broadcast (max ${MAX_FB_UPLOAD_SESSION_FILES}).`);
  }

  const seenFields = new Set<string>();
  const validated: ChunkUploadInitFileInput[] = [];
  let totalBytes = 0;

  for (const raw of files) {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Invalid file metadata entry.');
    }
    const item = raw as Record<string, unknown>;
    const field = String(item.field || '').trim();
    const name = sanitizeOriginalFileName(String(item.name || 'video.mp4'));
    const mime = String(item.mime || 'video/mp4').split(';')[0].trim().toLowerCase() || 'video/mp4';
    const size = Number(item.size);

    if (!isValidUploadFieldKey(field)) {
      throw new Error(`Invalid upload field identifier "${field}".`);
    }
    if (seenFields.has(field)) {
      throw new Error(`Duplicate upload field "${field}".`);
    }
    seenFields.add(field);

    if (!isAllowedFacebookVideoFile(mime, name)) {
      throw new Error(`Unsupported video format for "${name}". Upload MP4, MOV, WebM, AVI, or 3GP.`);
    }
    if (!Number.isFinite(size) || !Number.isInteger(size) || size <= 0) {
      throw new Error(`Invalid file size for "${name}".`);
    }
    if (size > MAX_FACEBOOK_WATERMARK_VIDEO_BYTES) {
      throw new Error(`"${name}" exceeds the 500 MB limit for automatic server watermarking. Turn off auto-watermarking to upload original files up to 10 GB directly to Facebook.`);
    }
    totalBytes += size;
    if (totalBytes > MAX_FB_UPLOAD_SESSION_TOTAL_BYTES) {
      throw new Error('Combined watermark upload size exceeds the session limit. Upload fewer files or disable server watermarking.');
    }
    const totalChunks = Math.ceil(size / chunkSizeBytes);
    if (totalChunks <= 0) {
      throw new Error(`Invalid chunk calculation for "${name}".`);
    }

    validated.push({ field, name, mime, size });
  }

  return validated;
}

export async function createUploadSession(
  userId: string,
  rawFiles: unknown,
): Promise<{ uploadId: string; chunkSizeBytes: number; files: Array<{ field: string; totalChunks: number }> }> {
  const validated = validateChunkUploadInitFiles(rawFiles, FB_UPLOAD_CHUNK_BYTES);
  await pruneExpiredUploadSessions();

  const uploadId = crypto.randomUUID();
  const sessionDir = getSessionDir(uploadId);
  await fs.mkdir(sessionDir, { recursive: true, mode: 0o700 });

  const now = new Date().toISOString();
  const filesMap: Record<string, StoredChunkFileManifest> = {};
  const summary: Array<{ field: string; totalChunks: number }> = [];

  for (const file of validated) {
    const totalChunks = Math.ceil(file.size / FB_UPLOAD_CHUNK_BYTES);
    const storedFileName = toSafeStoredFileName(file.field);
    filesMap[file.field] = {
      field: file.field,
      fileName: file.name,
      mimeType: file.mime,
      expectedSize: file.size,
      receivedBytes: 0,
      totalChunks,
      nextChunkIndex: 0,
      storedFileName,
    };
    summary.push({ field: file.field, totalChunks });
    await fs.writeFile(ensureConfinedPath(sessionDir, storedFileName), Buffer.alloc(0), {
      mode: 0o600,
    });
  }

  const manifest: UploadSessionManifest = {
    uploadId,
    userId,
    createdAt: now,
    updatedAt: now,
    files: filesMap,
  };

  await fs.writeFile(
    ensureConfinedPath(sessionDir, 'manifest.json'),
    JSON.stringify(manifest),
    { encoding: 'utf8', mode: 0o600 },
  );

  return {
    uploadId,
    chunkSizeBytes: FB_UPLOAD_CHUNK_BYTES,
    files: summary,
  };
}

async function readManifest(uploadId: string, userId: string): Promise<{ sessionDir: string; manifest: UploadSessionManifest }> {
  const sessionDir = getSessionDir(uploadId);
  const manifestPath = ensureConfinedPath(sessionDir, 'manifest.json');
  let raw: string;
  try {
    raw = await fs.readFile(manifestPath, 'utf8');
  } catch {
    throw new Error('Upload session expired or not found. Please try uploading again.');
  }
  const manifest = JSON.parse(raw) as UploadSessionManifest;
  if (!manifest || manifest.userId !== userId || manifest.uploadId !== uploadId.trim()) {
    throw new Error('Upload session does not belong to your account.');
  }
  return { sessionDir, manifest };
}

export async function appendUploadChunk(params: {
  uploadId: string;
  userId: string;
  field: string;
  chunkIndex: number;
  totalChunks: number;
  chunkBytes: Uint8Array;
  initFileFallback?: {
    fileName: string;
    mimeType: string;
    expectedSize: number;
  };
}): Promise<{ field: string; chunkIndex: number; receivedBytes: number; complete: boolean }> {
  const cleanField = params.field.trim();
  if (!isValidUploadFieldKey(cleanField)) {
    throw new Error('Invalid upload field identifier.');
  }
  if (params.chunkBytes.byteLength <= 0 || params.chunkBytes.byteLength > FB_UPLOAD_CHUNK_BYTES) {
    throw new Error('Upload chunk size is out of allowed bounds.');
  }

  let sessionDir: string;
  let manifest: UploadSessionManifest;
  try {
    ({ sessionDir, manifest } = await readManifest(params.uploadId, params.userId));
  } catch (err: any) {
    if (
      params.chunkIndex === 0 &&
      params.initFileFallback &&
      isValidUploadSessionId(params.uploadId)
    ) {
      const [validated] = validateChunkUploadInitFiles(
        [
          {
            field: cleanField,
            name: params.initFileFallback.fileName,
            mime: params.initFileFallback.mimeType,
            size: params.initFileFallback.expectedSize,
          },
        ],
        FB_UPLOAD_CHUNK_BYTES,
      );
      sessionDir = getSessionDir(params.uploadId);
      await fs.mkdir(sessionDir, { recursive: true, mode: 0o700 });
      const now = new Date().toISOString();
      const totalChunks = Math.ceil(validated.size / FB_UPLOAD_CHUNK_BYTES);
      const storedFileName = toSafeStoredFileName(cleanField);
      await fs.writeFile(ensureConfinedPath(sessionDir, storedFileName), Buffer.alloc(0), {
        mode: 0o600,
      });
      manifest = {
        uploadId: params.uploadId.trim(),
        userId: params.userId,
        createdAt: now,
        updatedAt: now,
        files: {
          [cleanField]: {
            field: cleanField,
            fileName: validated.name,
            mimeType: validated.mime,
            expectedSize: validated.size,
            receivedBytes: 0,
            totalChunks,
            nextChunkIndex: 0,
            storedFileName,
          },
        },
      };
      await fs.writeFile(
        ensureConfinedPath(sessionDir, 'manifest.json'),
        JSON.stringify(manifest),
        { encoding: 'utf8', mode: 0o600 },
      );
    } else {
      throw err;
    }
  }

  let fileEntry = manifest.files[cleanField];
  if (!fileEntry && params.chunkIndex === 0 && params.initFileFallback) {
    const [validated] = validateChunkUploadInitFiles(
      [
        {
          field: cleanField,
          name: params.initFileFallback.fileName,
          mime: params.initFileFallback.mimeType,
          size: params.initFileFallback.expectedSize,
        },
      ],
      FB_UPLOAD_CHUNK_BYTES,
    );
    const storedFileName = toSafeStoredFileName(cleanField);
    await fs.writeFile(ensureConfinedPath(sessionDir, storedFileName), Buffer.alloc(0), {
      mode: 0o600,
    });
    fileEntry = {
      field: cleanField,
      fileName: validated.name,
      mimeType: validated.mime,
      expectedSize: validated.size,
      receivedBytes: 0,
      totalChunks: Math.ceil(validated.size / FB_UPLOAD_CHUNK_BYTES),
      nextChunkIndex: 0,
      storedFileName,
    };
    manifest.files[cleanField] = fileEntry;
  }
  if (!fileEntry) {
    throw new Error(`Unknown upload field "${cleanField}".`);
  }
  if (params.totalChunks !== fileEntry.totalChunks) {
    throw new Error('Chunk total count does not match initialized file metadata.');
  }
  if (params.chunkIndex !== fileEntry.nextChunkIndex) {
    throw new Error(
      `Unexpected chunk index ${params.chunkIndex} (expected ${fileEntry.nextChunkIndex}).`,
    );
  }
  const nextReceived = fileEntry.receivedBytes + params.chunkBytes.byteLength;
  if (nextReceived > fileEntry.expectedSize) {
    throw new Error('Uploaded chunk exceeds declared file size.');
  }

  const targetFilePath = ensureConfinedPath(sessionDir, fileEntry.storedFileName);
  await fs.appendFile(targetFilePath, params.chunkBytes);

  fileEntry.receivedBytes = nextReceived;
  fileEntry.nextChunkIndex += 1;
  manifest.updatedAt = new Date().toISOString();

  await fs.writeFile(
    ensureConfinedPath(sessionDir, 'manifest.json'),
    JSON.stringify(manifest),
    { encoding: 'utf8', mode: 0o600 },
  );

  return {
    field: cleanField,
    chunkIndex: params.chunkIndex,
    receivedBytes: nextReceived,
    complete:
      fileEntry.nextChunkIndex === fileEntry.totalChunks &&
      fileEntry.receivedBytes === fileEntry.expectedSize,
  };
}

export interface ResolvedSessionVideoFile {
  filePath: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export async function resolveUploadSessionFiles(
  uploadId: string,
  userId: string,
): Promise<{
  masterFile: ResolvedSessionVideoFile | null;
  pageFiles: Map<string, ResolvedSessionVideoFile>;
}> {
  const { sessionDir, manifest } = await readManifest(uploadId, userId);
  let masterFile: ResolvedSessionVideoFile | null = null;
  const pageFiles = new Map<string, ResolvedSessionVideoFile>();

  for (const entry of Object.values(manifest.files)) {
    if (
      entry.receivedBytes !== entry.expectedSize ||
      entry.nextChunkIndex !== entry.totalChunks
    ) {
      throw new Error(
        `Upload incomplete for "${entry.fileName}" (${entry.receivedBytes}/${entry.expectedSize} bytes). Please retry.`,
      );
    }

    const filePath = ensureConfinedPath(sessionDir, entry.storedFileName);
    const stat = await fs.stat(filePath);
    if (stat.size !== entry.expectedSize) {
      throw new Error(`Uploaded file size mismatch for "${entry.fileName}". Please retry.`);
    }

    const resolved: ResolvedSessionVideoFile = {
      filePath,
      fileName: entry.fileName,
      mimeType: entry.mimeType,
      size: entry.expectedSize,
    };

    if (entry.field === 'master') {
      masterFile = resolved;
    } else if (entry.field.startsWith('page:')) {
      const pageId = entry.field.slice('page:'.length);
      if (pageId) {
        pageFiles.set(pageId, resolved);
      }
    }
  }

  return { masterFile, pageFiles };
}

export async function cleanupUploadSession(uploadId: string): Promise<void> {
  try {
    if (!isValidUploadSessionId(uploadId)) return;
    const sessionDir = getSessionDir(uploadId);
    await fs.rm(sessionDir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}
