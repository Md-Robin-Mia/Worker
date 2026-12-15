import { z } from 'zod';

const PRIVATE_IPV4_RANGES = [
  /^127\./,
  /^10\./,
  /^0\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
];

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
]);

export function isBlockedInternalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return true;
  }
  if (host === '::1' || host === '::' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  if (PRIVATE_IPV4_RANGES.some((pattern) => pattern.test(host))) {
    return true;
  }
  if (!host.includes('.')) {
    return true;
  }
  return false;
}

export function normalizeWordPressSiteUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('WordPress site URL is required');
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) || /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  const withProto = hasScheme ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProto);
  } catch {
    throw new Error('Invalid WordPress site URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('WordPress site URL must use HTTP or HTTPS');
  }

  if (isBlockedInternalHostname(parsed.hostname)) {
    throw new Error('Private or internal WordPress URLs are not permitted');
  }

  // Strip common WordPress admin/api suffixes if the user pasted an admin or API URL
  let cleanPath = parsed.pathname.replace(/\/+$/, '');
  cleanPath = cleanPath
    .replace(/\/wp-json(?:\/.*)?$/i, '')
    .replace(/\/wp-admin(?:\/.*)?$/i, '')
    .replace(/\/wp-login\.php$/i, '')
    .replace(/\/+$/, '');

  return `${parsed.origin}${cleanPath}`;
}

export function assertSafeExternalImageUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Featured image URL is empty');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid featured image URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Featured image URL must use HTTP or HTTPS');
  }
  if (isBlockedInternalHostname(parsed.hostname)) {
    throw new Error('Private or internal image URLs are not permitted');
  }
  return parsed.href;
}

export const MAX_FEATURED_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB binary (~4 MB base64)

const ALLOWED_IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export interface ParsedFeaturedImageData {
  mimeType: string;
  ext: string;
  bytes: Uint8Array;
}

export function parseFeaturedImageDataUrl(rawDataUrl: string): ParsedFeaturedImageData {
  const trimmed = rawDataUrl.trim();
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) {
    throw new Error('Uploaded image must be a valid JPEG, PNG, WebP, or GIF image');
  }

  const rawMime = match[1].toLowerCase();
  const ext = ALLOWED_IMAGE_MIME_EXTENSIONS[rawMime];
  if (!ext) {
    throw new Error('Unsupported image format. Please upload JPEG, PNG, WebP, or GIF');
  }
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

  const base64Clean = match[2].replace(/\s+/g, '');
  if (!base64Clean || base64Clean.length % 4 === 1) {
    throw new Error('Uploaded image data is corrupted');
  }

  const padding = base64Clean.endsWith('==') ? 2 : base64Clean.endsWith('=') ? 1 : 0;
  const estimatedBytes = Math.floor((base64Clean.length * 3) / 4) - padding;
  if (estimatedBytes <= 0) {
    throw new Error('Uploaded image file is empty');
  }
  if (estimatedBytes > MAX_FEATURED_IMAGE_BYTES) {
    throw new Error('Uploaded image must be 3 MB or smaller');
  }

  let binary: string;
  try {
    binary = atob(base64Clean);
  } catch {
    throw new Error('Uploaded image data could not be decoded');
  }

  if (binary.length === 0 || binary.length > MAX_FEATURED_IMAGE_BYTES) {
    throw new Error('Uploaded image must be 3 MB or smaller');
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  return { mimeType, ext, bytes };
}

export function resolveSafeWordPressRedirectUrl(
  currentUrl: string,
  locationHeader: string,
): string | null {
  try {
    const current = new URL(currentUrl);
    const target = new URL(locationHeader, current);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return null;
    }
    if (isBlockedInternalHostname(target.hostname)) {
      return null;
    }
    const currentBareHost = current.hostname.toLowerCase().replace(/^www\./, '');
    const targetBareHost = target.hostname.toLowerCase().replace(/^www\./, '');
    if (currentBareHost !== targetBareHost) {
      return null;
    }
    return target.href;
  } catch {
    return null;
  }
}

export function extractWordPressBaseFromEndpointUrl(endpointUrl: string): string | null {
  try {
    const parsed = new URL(endpointUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isBlockedInternalHostname(parsed.hostname)) return null;
    const cleanPath = parsed.pathname
      .replace(/\/wp-json(?:\/.*)?$/i, '')
      .replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function buildWordPressBasicAuthHeader(username: string, appPassword: string): string {
  const cleanUser = username.trim();
  const cleanPass = appPassword.trim();
  const raw = `${cleanUser}:${cleanPass}`;
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `Basic ${btoa(binary)}`;
}

export function maskSecretHint(secret: string): string {
  const compact = secret.replace(/\s+/g, '');
  if (!compact) return '••••';
  if (compact.length <= 4) return '••••';
  return `••••${compact.slice(-4)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatPostContentToWordPressHtml(rawContent: string): string {
  const trimmed = rawContent.trim();
  if (!trimmed) return '';

  // Preserve intentional HTML article markup if the user pasted formatted HTML
  if (/<(?:p|h[1-6]|div|ul|ol|li|blockquote|figure|section|article|table)\b[^>]*>/i.test(trimmed)) {
    return trimmed;
  }

  const blocks = trimmed
    .split(/\r?\n\s*\r?\n+/)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks
    .map((block) => `<p>${escapeHtml(block).replace(/\r?\n/g, '<br />\n')}</p>`)
    .join('\n\n');
}

export interface WordPressCategoryLike {
  id: number;
  name: string;
  slug: string;
}

const CATEGORY_SYNONYMS: Record<string, string[]> = {
  national: ['national', 'bangladesh', 'jatio', 'desh', 'saradesh', 'জাতীয়', 'বাংলাদেশ', 'সারাদেশ'],
  politics: ['politics', 'political', 'rajniti', 'election', 'রাজনীতি', 'নির্বাচন'],
  'economy & business': ['economy', 'business', 'finance', 'trade', 'orthoniti', 'banijjo', 'অর্থনীতি', 'বাণিজ্য', 'ব্যবসা'],
  international: ['international', 'world', 'global', 'antarjatik', 'bissho', 'আন্তর্জাতিক', 'বিশ্ব'],
  sports: ['sports', 'sport', 'khela', 'cricket', 'football', 'খেলা', 'খেলাধুলা', 'ক্রিকেট', 'ফুটবল'],
  entertainment: ['entertainment', 'showbiz', 'binodon', 'cinema', 'culture', 'বিনোদন', 'সিনেমা', 'সংস্কৃতি'],
  technology: ['technology', 'tech', 'science', 'ict', 'prozukti', 'প্রযুক্তি', 'তথ্যপ্রযুক্তি', 'বিজ্ঞান'],
};

function normalizeCategoryToken(value: string): string {
  return value.trim().toLowerCase().replace(/&/g, ' ').replace(/\s+/g, ' ');
}

export function resolveWordPressCategoryMatch(
  newsCategory: string,
  wpCategories: WordPressCategoryLike[],
): number | null {
  if (!newsCategory || !Array.isArray(wpCategories) || wpCategories.length === 0) {
    return null;
  }

  const key = normalizeCategoryToken(newsCategory);
  const candidates = CATEGORY_SYNONYMS[key] || [key];

  for (const cat of wpCategories) {
    const nameNorm = normalizeCategoryToken(cat.name || '');
    const slugNorm = normalizeCategoryToken(cat.slug || '');
    if (candidates.some((token) => nameNorm === token || slugNorm === token)) {
      return cat.id;
    }
  }

  for (const cat of wpCategories) {
    const nameNorm = normalizeCategoryToken(cat.name || '');
    const slugNorm = normalizeCategoryToken(cat.slug || '');
    if (candidates.some((token) => nameNorm.includes(token) || slugNorm.includes(token))) {
      return cat.id;
    }
  }

  return null;
}

export interface BulkWordPressSiteInput {
  name: string;
  siteUrl: string;
  username: string;
  appPassword: string;
  defaultStatus: 'publish' | 'draft';
}

export interface BulkWordPressParseError {
  lineNumber: number;
  rawLine: string;
  error: string;
}

export interface BulkWordPressParseResult {
  sites: BulkWordPressSiteInput[];
  errors: BulkWordPressParseError[];
}

/**
 * Parses multi-line WordPress site configurations in format:
 *   Site Name | https://example.com | wp_username | xxxx xxxx xxxx xxxx
 * Also supports comma-separated or tab-separated 4-column rows, or 3-column rows
 * (deriving Site Name from the domain hostname when omitted).
 */
export function parseBulkWordPressSitesText(rawText: string): BulkWordPressParseResult {
  const lines = rawText.split(/\r?\n/);
  const sites: BulkWordPressSiteInput[] = [];
  const errors: BulkWordPressParseError[] = [];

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
    let urlPart = '';
    let username = '';
    let appPassword = '';
    let defaultStatus: 'publish' | 'draft' = 'publish';

    if (parts.length >= 4) {
      [name, urlPart, username, appPassword] = parts;
      if (parts[4]?.toLowerCase() === 'draft') {
        defaultStatus = 'draft';
      }
    } else if (parts.length === 3) {
      [urlPart, username, appPassword] = parts;
    } else {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: 'Expected format: Site Name | https://site.com | username | application-password',
      });
      return;
    }

    if (!username) {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: 'Missing WordPress username',
      });
      return;
    }

    if (!appPassword || appPassword.length < 4) {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: 'Missing WordPress application password',
      });
      return;
    }

    try {
      const normalizedUrl = normalizeWordPressSiteUrl(urlPart);
      if (!name) {
        name = new URL(normalizedUrl).hostname.replace(/^www\./i, '');
      }
      sites.push({
        name,
        siteUrl: normalizedUrl,
        username,
        appPassword,
        defaultStatus,
      });
    } catch (err: any) {
      errors.push({
        lineNumber: index + 1,
        rawLine: trimmed,
        error: err?.message || 'Invalid WordPress site URL',
      });
    }
  });

  return { sites, errors };
}

export const CreateWordPressSiteSchema = z.object({
  name: z.string().min(2, 'Site name is required').max(120),
  siteUrl: z.string().min(4, 'WordPress site URL is required'),
  username: z.string().min(1, 'WordPress username is required').max(120),
  appPassword: z.string().min(4, 'Application password is required').max(256),
  defaultStatus: z.enum(['publish', 'draft']).default('publish'),
  linkedNewspaperId: z.string().optional().nullable(),
  active: z.boolean().default(true),
});

export const UpdateWordPressSiteSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  siteUrl: z.string().min(4).optional(),
  username: z.string().min(1).max(120).optional(),
  appPassword: z.string().min(4).max(256).optional(),
  defaultStatus: z.enum(['publish', 'draft']).optional(),
  linkedNewspaperId: z.string().optional().nullable(),
  active: z.boolean().optional(),
});

export const WordPressBroadcastSchema = z.object({
  title: z.string().min(5, 'Post title must be at least 5 characters').max(300),
  content: z.string().min(10, 'Post content must be at least 10 characters'),
  category: z.string().min(2, 'Category is required'),
  tags: z.array(z.string().trim().min(1)).max(25).optional(),
  featuredImageUrl: z.string().url('Invalid featured image URL').optional().or(z.literal('')),
  featuredImageData: z
    .string()
    .optional()
    .or(z.literal(''))
    .superRefine((val, ctx) => {
      if (!val || !val.trim()) return;
      try {
        parseFeaturedImageDataUrl(val);
      } catch (err: any) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: err?.message || 'Invalid uploaded featured image',
        });
      }
    }),
  featuredImageName: z.string().max(160).optional().or(z.literal('')),
  status: z.enum(['publish', 'draft']).default('publish'),
  siteIds: z.array(z.string().min(1)).min(1, 'Select at least one WordPress site'),
  autoSubmit: z.boolean().default(true),
  creditWorkerId: z.string().optional().nullable(),
});
