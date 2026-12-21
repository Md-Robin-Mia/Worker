import { z } from 'zod';
import { isBlockedInternalHostname } from './wordpress';

export const FACEBOOK_GRAPH_API_VERSION = 'v21.0';
export const MAX_FACEBOOK_VIDEO_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB direct upload cap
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
  creditWorkerId: z.string().optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const FacebookVideoBroadcastUpdateSchema = z.object({
  title: z.string().min(3, 'Video title must be at least 3 characters').max(250),
  description: z.string().max(5000).default(''),
  category: z.string().trim().min(1, 'Category is required'),
});
