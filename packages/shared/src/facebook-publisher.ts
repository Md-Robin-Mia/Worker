import { z } from 'zod';
import type { FacebookWatermarkPosition } from './types';
import { isBlockedInternalHostname } from './wordpress';

export const FACEBOOK_GRAPH_API_VERSION = 'v21.0';
export const MAX_FACEBOOK_VIDEO_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB direct upload cap
export const MAX_FACEBOOK_WATERMARK_LOGO_BYTES = 512 * 1024; // 512 KB PNG/WebP/JPG logo
export const FACEBOOK_WATERMARK_POSITIONS: readonly FacebookWatermarkPosition[] = [
  'top-right',
  'top-left',
  'bottom-right',
  'bottom-left',
];
export const ALLOWED_FACEBOOK_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-msvideo',
  'video/mpeg',
  'video/3gpp',
]);

export function normalizeFacebookPageId(rawId: string): string {
  const trimmed = String(rawId || '').trim();
  if (!trimmed) {
    throw new Error('Facebook Page ID is required');
  }

  // Allow numeric ID directly
  if (/^\d{5,30}$/.test(trimmed)) {
    return trimmed;
  }

  // Attempt extracting numeric ID from profile.php?id=...
  const idParamMatch = /[?&]id=(\d{5,30})(?:&|$)/i.exec(trimmed);
  if (idParamMatch) {
    return idParamMatch[1];
  }

  throw new Error('Facebook Page ID must be a valid numeric Meta Page ID (5–30 digits)');
}

export function normalizeFacebookPageUrl(rawUrl: string, fallbackPageId?: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed && fallbackPageId && /^\d{5,30}$/.test(fallbackPageId.trim())) {
    return `https://www.facebook.com/${fallbackPageId.trim()}`;
  }
  if (!trimmed) {
    throw new Error('Facebook Page URL is required');
  }

  const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    throw new Error('Invalid Facebook Page URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Facebook Page URL must use HTTPS or HTTP');
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\.|^m\.|^web\./, '');
  if (host !== 'facebook.com' && host !== 'fb.com' && host !== 'fb.watch') {
    throw new Error('Page URL must be a valid facebook.com link');
  }

  parsed.protocol = 'https:';
  parsed.hash = '';
  return parsed.href.replace(/\/+$/, '');
}

export function assertSafeExternalVideoUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Video URL is required');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid video URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Video URL must use HTTP or HTTPS');
  }
  if (isBlockedInternalHostname(parsed.hostname)) {
    throw new Error('Private or internal video URLs are not permitted');
  }
  return parsed.href;
}

export function maskFacebookTokenHint(token: string): string {
  const clean = String(token || '').trim();
  if (!clean || clean.length <= 6) return '••••••';
  return `••••${clean.slice(-4)}`;
}

export function buildFacebookVideoUrl(
  fbPageId: string,
  fbVideoId: string,
  permalinkUrl?: string | null,
): string {
  if (permalinkUrl && typeof permalinkUrl === 'string') {
    const trimmed = permalinkUrl.trim();
    if (trimmed.startsWith('/')) {
      return `https://www.facebook.com${trimmed}`;
    }
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, '');
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        (host === 'facebook.com' || host === 'fb.watch' || host === 'fb.com')
      ) {
        parsed.protocol = 'https:';
        return parsed.href;
      }
    } catch {
      // Fallback below
    }
  }
  return `https://www.facebook.com/${encodeURIComponent(fbPageId)}/videos/${encodeURIComponent(fbVideoId)}`;
}

export function normalizeFacebookPostTitle(rawTitle: string): string {
  return String(rawTitle || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isAllowedFacebookVideoFile(
  mimeType?: string | null,
  fileName?: string | null,
): boolean {
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (cleanMime && ALLOWED_FACEBOOK_VIDEO_MIME_TYPES.has(cleanMime)) {
    return true;
  }
  const cleanName = String(fileName || '').trim().toLowerCase();
  return /\.(mp4|mov|m4v|webm|avi|mpeg|mpg|3gp)$/i.test(cleanName);
}

export function canUserEditFacebookVideoBroadcast(
  user: { id: string; role: string } | null | undefined,
  broadcast: { authorId?: string | null; creditWorkerId?: string | null } | null | undefined,
): boolean {
  if (!user || !broadcast) return false;
  if (user.role === 'SUPER_ADMIN' || user.role === 'MANAGER') return true;
  if (!user.id) return false;
  return (
    String(broadcast.authorId || '') === String(user.id) ||
    String(broadcast.creditWorkerId || '') === String(user.id)
  );
}

export function matchFacebookPageRecord<
  T extends { _id: string; name: string; pageUrl: string },
>(
  fbPageId: string,
  pageUrl: string,
  pages: readonly T[],
  options?: { pageName?: string },
): T | null {
  if (!Array.isArray(pages) || pages.length === 0) return null;

  const cleanId = String(fbPageId || '').trim();
  const cleanUrl = String(pageUrl || '').trim().toLowerCase().replace(/\/+$/, '');
  const slugMatch = /facebook\.com\/([^/?#]+)/i.exec(cleanUrl);
  const targetSlug = slugMatch ? slugMatch[1].toLowerCase() : '';
  const targetName = String(options?.pageName || '').trim().toLowerCase();

  for (const page of pages) {
    const candidateUrl = String(page.pageUrl || '').trim().toLowerCase().replace(/\/+$/, '');
    if (cleanId && candidateUrl.includes(cleanId)) {
      return page;
    }
    if (cleanUrl && candidateUrl && (candidateUrl === cleanUrl || candidateUrl.includes(cleanUrl))) {
      return page;
    }
    if (targetSlug && targetSlug !== 'profile.php' && candidateUrl.endsWith(`/${targetSlug}`)) {
      return page;
    }
  }

  if (targetName) {
    const exactName = pages.find((p) => p.name.trim().toLowerCase() === targetName);
    if (exactName) return exactName;
  }

  return null;
}

export interface BulkFacebookPageInput {
  name: string;
  fbPageId: string;
  pageUrl: string;
  accessToken: string;
  category: string;
  defaultStatus: 'publish' | 'draft';
}

export interface BulkFacebookPageParseError {
  lineNumber: number;
  rawLine: string;
  error: string;
}

export interface BulkFacebookPageParseResult {
  pages: BulkFacebookPageInput[];
  errors: BulkFacebookPageParseError[];
}

/**
 * Parses multi-line Facebook Page entries in format:
 *   Page Name | Numeric Page ID | https://facebook.com/page-url | Page Access Token | Category (optional)
 * Also supports 3-column rows:
 *   Page Name | Numeric Page ID | Page Access Token
 */
export function parseBulkFacebookPagesText(
  rawText: string,
  defaultCategory = 'National',
): BulkFacebookPageParseResult {
  const lines = String(rawText || '').split(/\r?\n/);
  const pages: BulkFacebookPageInput[] = [];
  const errors: BulkFacebookPageParseError[] = [];

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const separator = trimmed.includes('|')
      ? '|'
      : trimmed.includes('\t')
        ? '\t'
        : ',';
    const parts = trimmed.split(separator).map((part) => part.trim());

    let name = '';
    let idPart = '';
    let urlPart = '';
    let tokenPart = '';
    let categoryPart = defaultCategory;
    let defaultStatus: 'publish' | 'draft' = 'publish';

    if (parts.length >= 4) {
      [name, idPart, urlPart, tokenPart] = parts;
      if (parts[4]?.trim()) {
        const fifth = parts[4].trim();
        if (fifth.toLowerCase() === 'draft' || fifth.toLowerCase() === 'publish') {
          defaultStatus = fifth.toLowerCase() as 'publish' | 'draft';
        } else {
          categoryPart = fifth;
        }
      }
      if (parts[5]?.trim().toLowerCase() === 'draft') {
        defaultStatus = 'draft';
      }
    } else if (parts.length === 3) {
      [name, idPart, tokenPart] = parts;
    } else {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: 'Expected format: Page Name | Page ID | https://facebook.com/page | Page Access Token',
      });
      return;
    }

    if (!name || name.length < 2) {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: 'Page name is required',
      });
      return;
    }

    if (!tokenPart || tokenPart.length < 10) {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: 'Valid Facebook Page Access Token is required',
      });
      return;
    }

    try {
      const fbPageId = normalizeFacebookPageId(idPart);
      const pageUrl = normalizeFacebookPageUrl(urlPart, fbPageId);
      pages.push({
        name,
        fbPageId,
        pageUrl,
        accessToken: tokenPart,
        category: categoryPart || defaultCategory,
        defaultStatus,
      });
    } catch (err: any) {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: err?.message || 'Invalid Facebook Page entry',
      });
    }
  });

  return { pages, errors };
}

export const CreateFacebookPublisherPageSchema = z.object({
  name: z.string().min(2, 'Page name is required').max(120),
  fbPageId: z.string().min(5, 'Numeric Facebook Page ID is required').max(120),
  pageUrl: z.string().optional().or(z.literal('')),
  accessToken: z.string().min(10, 'Page Access Token is required').max(2048),
  category: z.string().min(1, 'Category is required').max(80).default('National'),
  defaultStatus: z.enum(['publish', 'draft']).default('publish'),
  linkedFacebookPageId: z.string().optional().nullable(),
  watermarkLogoDataUrl: z.string().max(900_000).optional().nullable(),
  watermarkPosition: z
    .enum(['top-right', 'top-left', 'bottom-right', 'bottom-left'])
    .default('top-right'),
  watermarkScalePct: z.coerce.number().int().min(6).max(35).default(14),
  watermarkOpacity: z.coerce.number().int().min(30).max(100).default(92),
  active: z.boolean().default(true),
});

export const UpdateFacebookPublisherPageSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  fbPageId: z.string().min(5).max(120).optional(),
  pageUrl: z.string().optional(),
  accessToken: z.string().min(10).max(2048).optional(),
  category: z.string().min(1).max(80).optional(),
  defaultStatus: z.enum(['publish', 'draft']).optional(),
  linkedFacebookPageId: z.string().optional().nullable(),
  watermarkLogoDataUrl: z.string().max(900_000).optional().nullable(),
  watermarkPosition: z.enum(['top-right', 'top-left', 'bottom-right', 'bottom-left']).optional(),
  watermarkScalePct: z.coerce.number().int().min(6).max(35).optional(),
  watermarkOpacity: z.coerce.number().int().min(30).max(100).optional(),
  active: z.boolean().optional(),
});

export const FacebookVideoBroadcastSchema = z.object({
  title: z.string().min(3, 'Video title must be at least 3 characters').max(250),
  description: z.string().max(5000).default(''),
  category: z.string().trim().min(1, 'Category is required'),
  videoUrl: z.string().url('Enter a valid HTTPS video URL').optional().or(z.literal('')),
  thumbnailUrl: z.string().url('Invalid thumbnail URL').optional().or(z.literal('')),
  status: z.enum(['publish', 'draft']).default('publish'),
  pageConfigIds: z.array(z.string().min(1)).min(1, 'Select at least one Facebook page'),
  autoSubmit: z.boolean().default(true),
  applyPageWatermarks: z.boolean().default(true),
  pageVideoUrls: z.record(z.string(), z.string()).optional(),
  creditWorkerId: z.string().optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const FacebookVideoBroadcastUpdateSchema = z.object({
  title: z.string().min(3, 'Video title must be at least 3 characters').max(250),
  description: z.string().max(5000).default(''),
  category: z.string().trim().min(1, 'Category is required'),
});

export function formatVideoDuration(rawSeconds?: number | null): string {
  if (typeof rawSeconds !== 'number' || !Number.isFinite(rawSeconds) || rawSeconds < 0) {
    return '0:00';
  }
  const total = Math.round(rawSeconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function classifyVideoOrientation(
  width?: number | null,
  height?: number | null,
): { kind: 'landscape' | 'portrait' | 'square'; label: string } {
  if (!width || !height || width <= 0 || height <= 0) {
    return { kind: 'landscape', label: '16:9 Landscape' };
  }
  const ratio = width / height;
  if (ratio >= 1.2) {
    return { kind: 'landscape', label: '16:9 Landscape' };
  }
  if (ratio <= 0.85) {
    return { kind: 'portrait', label: '9:16 Vertical / Reels' };
  }
  return { kind: 'square', label: '1:1 Square' };
}

export function suggestTitleFromFilename(rawName: string): string {
  const clean = String(rawName || '')
    .trim()
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function isFacebookVideoAlreadyDeletedError(
  status?: number | null,
  message?: string | null,
): boolean {
  if (status === 404 || status === 410) return true;
  const text = String(message || '').toLowerCase();
  if (!text) return false;
  return (
    text.includes('code 100') ||
    text.includes('unsupported delete request') ||
    text.includes('does not exist') ||
    text.includes('already been deleted') ||
    text.includes('cannot be loaded due to missing permissions')
  );
}

export interface FacebookVideoDeleteOutcomeSummary {
  deletedCount: number;
  alreadyMissingCount: number;
  failedCount: number;
  removedBroadcast: boolean;
  message: string;
}

export function summarizeFacebookVideoDeleteOutcome(counts: {
  deletedCount: number;
  alreadyMissingCount: number;
  failedCount: number;
}): FacebookVideoDeleteOutcomeSummary {
  const totalRemoved = counts.deletedCount + counts.alreadyMissingCount;
  const removedBroadcast = counts.failedCount === 0;

  let message: string;
  if (counts.failedCount === 0 && totalRemoved > 0) {
    message = `Deleted video from ${totalRemoved} Facebook page(s) and removed from History.`;
  } else if (counts.failedCount === 0 && totalRemoved === 0) {
    message = 'Video broadcast removed from History.';
  } else if (totalRemoved > 0) {
    message = `Deleted from ${totalRemoved} Facebook page(s), but ${counts.failedCount} page(s) could not be removed. Retry Delete for remaining pages.`;
  } else {
    message = `Could not delete video from ${counts.failedCount} Facebook page(s). Broadcast was kept in History so you can retry.`;
  }

  return {
    deletedCount: counts.deletedCount,
    alreadyMissingCount: counts.alreadyMissingCount,
    failedCount: counts.failedCount,
    removedBroadcast,
    message,
  };
}

export interface ParsedWatermarkLogo {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  extension: 'png' | 'jpg' | 'webp';
  bytes: Uint8Array;
  normalizedDataUrl: string;
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Validates and decodes an uploaded PNG/JPEG/WebP page watermark logo data URL.
 * Checks MIME allowlist, base64 structure, decoded size <= 512 KB, and file magic headers.
 */
export function parseWatermarkLogoDataUrl(rawValue: string): ParsedWatermarkLogo {
  const trimmed = String(rawValue || '').trim();
  const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) {
    throw new Error('Watermark logo must be a PNG, JPG, or WebP image.');
  }

  const rawMime = match[1].toLowerCase();
  const mimeType: ParsedWatermarkLogo['mimeType'] =
    rawMime === 'image/jpg' ? 'image/jpeg' : (rawMime as ParsedWatermarkLogo['mimeType']);
  const extension: ParsedWatermarkLogo['extension'] =
    mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';

  const base64Clean = match[2].replace(/\s+/g, '');
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64ToBytes(base64Clean);
  } catch {
    throw new Error('Watermark logo contains invalid base64 data.');
  }
  if (bytes.length < 16) {
    throw new Error('Watermark logo image appears empty or corrupted.');
  }
  if (bytes.length > MAX_FACEBOOK_WATERMARK_LOGO_BYTES) {
    throw new Error('Watermark logo must be 512 KB or smaller.');
  }

  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;

  if (
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/webp' && !isWebp)
  ) {
    throw new Error('Watermark logo file signature does not match its image type.');
  }

  return {
    mimeType,
    extension,
    bytes,
    normalizedDataUrl: `data:${mimeType};base64,${base64Clean}`,
  };
}

export function buildFfmpegWatermarkFilterComplex(options?: {
  position?: FacebookWatermarkPosition;
  scalePct?: number;
  opacity?: number;
  marginPx?: number;
}): string {
  const position: FacebookWatermarkPosition = FACEBOOK_WATERMARK_POSITIONS.includes(
    options?.position as FacebookWatermarkPosition,
  )
    ? (options!.position as FacebookWatermarkPosition)
    : 'top-right';

  const rawScale = typeof options?.scalePct === 'number' && Number.isFinite(options.scalePct)
    ? options.scalePct
    : 14;
  const clampedScale = Math.min(35, Math.max(6, Math.round(rawScale)));
  const scaleFactor = (clampedScale / 100).toFixed(2);

  const rawOpacity = typeof options?.opacity === 'number' && Number.isFinite(options.opacity)
    ? options.opacity
    : 92;
  const clampedOpacity = Math.min(100, Math.max(30, Math.round(rawOpacity)));
  const alphaValue = (clampedOpacity / 100).toFixed(2);

  const margin =
    typeof options?.marginPx === 'number' && Number.isFinite(options.marginPx)
      ? Math.min(120, Math.max(4, Math.round(options.marginPx)))
      : 24;

  let coords = `x=W-w-${margin}:y=${margin}`;
  if (position === 'top-left') {
    coords = `x=${margin}:y=${margin}`;
  } else if (position === 'bottom-right') {
    coords = `x=W-w-${margin}:y=H-h-${margin}`;
  } else if (position === 'bottom-left') {
    coords = `x=${margin}:y=H-h-${margin}`;
  }

  return `[1:v][0:v]scale2ref=w=trunc(iw*${scaleFactor}):h=trunc(ow/mdar/2)*2[wm][base];[wm]setsar=1,format=rgba,colorchannelmixer=aa=${alphaValue}[wm_a];[base][wm_a]overlay=${coords}:repeatlast=1:format=auto`;
}

export interface LocalTokenSyncSummary {
  totalActive: number;
  syncedCount: number;
  unsyncedCount: number;
  unsyncedPages: Array<{ _id: string; name: string; fbPageId: string }>;
}

/**
 * Summarizes which active/selected Facebook pages already have their encrypted
 * Page Access Token synced locally for direct MP4 upload & per-page FFmpeg watermarking.
 */
export function summarizeLocalTokenSyncReadiness(
  pages: ReadonlyArray<{
    _id: string;
    name: string;
    fbPageId: string;
    active?: boolean;
    localUploadSynced?: boolean;
  }>,
): LocalTokenSyncSummary {
  const active = pages.filter((p) => p.active !== false);
  const unsyncedPages = active
    .filter((p) => p.localUploadSynced === false)
    .map((p) => ({ _id: p._id, name: p.name, fbPageId: p.fbPageId }));
  const totalActive = active.length;
  const unsyncedCount = unsyncedPages.length;
  const syncedCount = Math.max(0, totalActive - unsyncedCount);
  return {
    totalActive,
    syncedCount,
    unsyncedCount,
    unsyncedPages,
  };
}

export interface TokenSyncMatchResult<TItem> {
  matchedExisting: Array<{
    pageId: string;
    fbPageId: string;
    pageName: string;
    item: TItem;
  }>;
  unmatched: TItem[];
}

/**
 * Matches submitted page token updates (by _id or normalized numeric fbPageId)
 * against existing connected Facebook pages.
 */
export function matchSubmittedItemsToExistingPages<
  TItem extends { pageId?: string; fbPageId?: string },
>(
  submittedItems: readonly TItem[],
  existingPages: ReadonlyArray<{ _id: string; fbPageId: string; name: string }>,
): TokenSyncMatchResult<TItem> {
  const byId = new Map(existingPages.map((p) => [String(p._id), p]));
  const byFbId = new Map(existingPages.map((p) => [String(p.fbPageId).trim(), p]));

  const matchedExisting: TokenSyncMatchResult<TItem>['matchedExisting'] = [];
  const unmatched: TItem[] = [];

  for (const item of submittedItems) {
    const rawId = item.pageId ? String(item.pageId).trim() : '';
    let cleanFbId = item.fbPageId ? String(item.fbPageId).trim() : '';
    if (cleanFbId) {
      try {
        cleanFbId = normalizeFacebookPageId(cleanFbId);
      } catch {
        // leave unnormalized to check unmatched
      }
    }
    const found =
      (rawId ? byId.get(rawId) : undefined) ||
      (cleanFbId ? byFbId.get(cleanFbId) : undefined);

    if (found) {
      matchedExisting.push({
        pageId: String(found._id),
        fbPageId: String(found.fbPageId),
        pageName: found.name,
        item,
      });
    } else {
      unmatched.push(item);
    }
  }

  return { matchedExisting, unmatched };
}



