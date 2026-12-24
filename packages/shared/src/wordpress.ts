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

export function getCanonicalWordPressSiteKey(rawUrl: string): string {
  const normalized = normalizeWordPressSiteUrl(rawUrl);
  const parsed = new URL(normalized);
  const bareHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const cleanPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
  return `${bareHost}${cleanPath}`;
}

export function deduplicateWordPressSitesByUrl<T extends { siteUrl: string }>(
  sites: readonly T[],
): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];

  for (const site of sites) {
    let key: string;
    try {
      key = getCanonicalWordPressSiteKey(site.siteUrl);
    } catch {
      key = String(site.siteUrl || '').trim().toLowerCase();
    }
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(site);
  }

  return unique;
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

function isSafeCssStyleDeclaration(prop: string, val: string): boolean {
  const cleanProp = prop.trim().toLowerCase();
  const cleanVal = val.trim();
  if (!cleanProp || !cleanVal) return false;
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding/i.test(cleanVal)) {
    return false;
  }

  switch (cleanProp) {
    case 'color':
    case 'background-color':
      return /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)|transparent|inherit|[a-z]{3,20})$/i.test(
        cleanVal,
      );
    case 'text-align':
      return /^(?:left|right|center|justify|start|end)$/i.test(cleanVal);
    case 'font-weight':
      return /^(?:normal|bold|bolder|lighter|[1-9]00)$/i.test(cleanVal);
    case 'font-style':
      return /^(?:normal|italic|oblique)$/i.test(cleanVal);
    case 'text-decoration':
    case 'text-decoration-line':
      return /^(?:none|underline|line-through|overline)(?:\s+(?:underline|line-through|overline))*$/i.test(
        cleanVal,
      );
    default:
      return false;
  }
}

function sanitizeInlineStyleAttribute(rawStyle: string): string {
  const safeParts: string[] = [];
  for (const decl of rawStyle.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx);
    const val = decl.slice(colonIdx + 1);
    if (isSafeCssStyleDeclaration(prop, val)) {
      safeParts.push(`${prop.trim().toLowerCase()}: ${val.trim()}`);
    }
  }
  return safeParts.join('; ');
}

function isSafeLinkHref(rawHref: string): boolean {
  const trimmed = rawHref.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:'
    );
  } catch {
    return false;
  }
}

const ALLOWED_ARTICLE_TAGS = new Set([
  'p',
  'br',
  'hr',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'mark',
  'span',
  'font',
  'div',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'figure',
  'figcaption',
  'section',
  'article',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'pre',
  'code',
]);

export function sanitizeWordPressArticleHtml(rawHtml: string): string {
  if (!rawHtml) return '';

  // Remove dangerous elements along with their body content
  let cleaned = rawHtml
    .replace(
      /<\s*(script|style|iframe|object|embed|svg|math|form|noscript|template)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    )
    .replace(/<\s*(script|style|iframe|object|embed|svg|math|form|meta|link|base|input|textarea|button)\b[^>]*\/?>/gi, '');

  // Filter all remaining HTML tags against allowlist & safe attributes
  cleaned = cleaned.replace(/<\/?([a-z][a-z0-9-]*)\b([^>]*)>/gi, (fullMatch, rawTag, rawAttrs) => {
    const tag = String(rawTag).toLowerCase();
    if (!ALLOWED_ARTICLE_TAGS.has(tag)) {
      return '';
    }

    const mappedTag = tag === 'font' ? 'span' : tag;
    const isClosing = fullMatch.startsWith('</');
    if (isClosing) {
      return `</${mappedTag}>`;
    }

    const selfClosing = mappedTag === 'br' || mappedTag === 'hr';
    const attrsOut: string[] = [];

    if (rawAttrs) {
      const attrRegex = /([a-z0-9:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
      let match: RegExpExecArray | null;
      while ((match = attrRegex.exec(rawAttrs)) !== null) {
        const attrName = match[1].toLowerCase();
        const attrVal = match[2] ?? match[3] ?? match[4] ?? '';

        if (attrName.startsWith('on')) continue;

        if (attrName === 'style') {
          const safeStyle = sanitizeInlineStyleAttribute(attrVal);
          if (safeStyle) {
            attrsOut.push(`style="${escapeHtml(safeStyle)}"`);
          }
          continue;
        }

        if (tag === 'font' && attrName === 'color') {
          if (isSafeCssStyleDeclaration('color', attrVal)) {
            attrsOut.push(`style="color: ${escapeHtml(attrVal.trim())}"`);
          }
          continue;
        }

        if (tag === 'a' && attrName === 'href') {
          if (isSafeLinkHref(attrVal)) {
            attrsOut.push(`href="${escapeHtml(attrVal.trim())}"`);
          }
          continue;
        }

        if (tag === 'a' && attrName === 'target' && attrVal === '_blank') {
          attrsOut.push('target="_blank" rel="noopener noreferrer"');
          continue;
        }

        if (attrName === 'align' && /^(?:left|right|center|justify)$/i.test(attrVal.trim())) {
          attrsOut.push(`style="text-align: ${attrVal.trim().toLowerCase()}"`);
        }
      }
    }

    const attrStr = attrsOut.length > 0 ? ` ${attrsOut.join(' ')}` : '';
    return selfClosing ? `<${mappedTag}${attrStr} />` : `<${mappedTag}${attrStr}>`;
  });

  return cleaned.trim();
}

export function formatPostContentToWordPressHtml(rawContent: string): string {
  const trimmed = rawContent.trim();
  if (!trimmed) return '';

  // Preserve & sanitize intentional HTML article markup from rich editor or pasted HTML
  if (
    /<(?:p|h[1-6]|div|ul|ol|li|blockquote|figure|section|article|table|strong|b|em|i|u|s|mark|span|a|hr|br)\b[^>]*>/i.test(
      trimmed,
    )
  ) {
    return sanitizeWordPressArticleHtml(trimmed);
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

function decodeBasicHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&#x0*27;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

export function normalizeWordPressCategoryKey(value: string): string {
  return decodeBasicHtmlEntities(value)
    .trim()
    .toLowerCase()
    .replace(/\s*&\s*/g, ' & ')
    .replace(/\s+/g, ' ');
}

const BANGLA_CHAR_REGEX = /[\u0980-\u09FF]/;
const LATIN_LETTER_REGEX = /[A-Za-z]/;

export function isBanglaWordPressCategory(value: string): boolean {
  const clean = decodeBasicHtmlEntities(String(value || '')).trim();
  if (!clean) return false;
  return BANGLA_CHAR_REGEX.test(clean) && !LATIN_LETTER_REGEX.test(clean);
}

export function filterBanglaWordPressCategories(
  categories: ReadonlyArray<string> | undefined | null,
): string[] {
  if (!Array.isArray(categories) || categories.length === 0) return [];
  return categories.filter((cat) => isBanglaWordPressCategory(cat));
}

export function extractWordPressCategoryNames(
  wpCategories: ReadonlyArray<{ id?: number; name?: string; slug?: string }>,
): string[] {
  if (!Array.isArray(wpCategories) || wpCategories.length === 0) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const cat of wpCategories) {
    const cleanName = decodeBasicHtmlEntities(String(cat?.name || ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanName) continue;

    const dedupeKey = normalizeWordPressCategoryKey(cleanName);
    if (!dedupeKey || seen.has(dedupeKey)) continue;

    seen.add(dedupeKey);
    result.push(cleanName);
  }

  return result;
}

export function mergeUniqueWordPressCategories(
  baseCategories: readonly string[],
  siteCategoryLists: ReadonlyArray<readonly string[] | undefined | null>,
): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  const appendUnique = (rawName: string) => {
    const cleanName = decodeBasicHtmlEntities(String(rawName || ''))
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanName) return;
    const key = normalizeWordPressCategoryKey(cleanName);
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push(cleanName);
  };

  for (const base of baseCategories) {
    appendUnique(base);
  }
  for (const list of siteCategoryLists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      appendUnique(item);
    }
  }

  return merged;
}

export function normalizeWordPressPostTitle(rawTitle: string): string {
  const withoutTags = String(rawTitle || '').replace(/<[^>]*>/g, ' ');
  return decodeBasicHtmlEntities(withoutTags)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function parseWordPressGmtTimestamp(
  dateGmt?: string | null,
  dateFallback?: string | null,
): number | null {
  const rawGmt = typeof dateGmt === 'string' ? dateGmt.trim() : '';
  if (rawGmt) {
    const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(rawGmt);
    const ms = Date.parse(hasTz ? rawGmt : `${rawGmt}Z`);
    if (Number.isFinite(ms)) return ms;
  }

  const rawDate = typeof dateFallback === 'string' ? dateFallback.trim() : '';
  if (rawDate) {
    const ms = Date.parse(rawDate);
    if (Number.isFinite(ms)) return ms;
  }

  return null;
}

export interface WordPressExistingPostLike {
  id?: number;
  link?: string;
  guid?: { rendered?: string };
  status?: string;
  title?: { rendered?: string } | string;
  date_gmt?: string;
  date?: string;
}

export function findRecentDuplicateWordPressPost(
  posts: ReadonlyArray<WordPressExistingPostLike>,
  targetTitle: string,
  options?: {
    nowMs?: number;
    windowMs?: number;
  },
): { id: number; link: string; status: string } | null {
  if (!Array.isArray(posts) || posts.length === 0) return null;

  const targetKey = normalizeWordPressPostTitle(targetTitle);
  if (!targetKey) return null;

  const nowMs = options?.nowMs ?? Date.now();
  const windowMs = options?.windowMs ?? 30 * 60 * 1000;

  for (const post of posts) {
    const rawPostTitle =
      typeof post?.title === 'string' ? post.title : post?.title?.rendered || '';
    const postKey = normalizeWordPressPostTitle(rawPostTitle);
    if (!postKey || postKey !== targetKey) continue;

    const status = String(post?.status || 'publish').toLowerCase();
    if (status === 'trash' || status === 'auto-draft') continue;

    const createdMs = parseWordPressGmtTimestamp(post?.date_gmt, post?.date);
    if (createdMs !== null && nowMs - createdMs > windowMs) {
      continue;
    }

    const link = String(post?.link || post?.guid?.rendered || '').trim();
    if (typeof post?.id === 'number' && link) {
      return {
        id: post.id,
        link,
        status: post?.status || 'publish',
      };
    }
  }

  return null;
}

const CATEGORY_SYNONYMS: Record<string, string[]> = {
  national: ['national', 'bangladesh', 'jatio', 'desh', 'saradesh', 'জাতীয়', 'বাংলাদেশ', 'সারাদেশ'],
  politics: ['politics', 'political', 'rajniti', 'election', 'রাজনীতি', 'নির্বাচন'],
  'economy & business': ['economy & business', 'economy', 'business', 'finance', 'trade', 'orthoniti', 'banijjo', 'অর্থনীতি', 'বাণিজ্য', 'ব্যবসা'],
  international: ['international', 'world', 'global', 'antarjatik', 'bissho', 'আন্তর্জাতিক', 'বিশ্ব'],
  sports: ['sports', 'sport', 'khela', 'cricket', 'football', 'খেলা', 'খেলাধুলা', 'ক্রিকেট', 'ফুটবল'],
  entertainment: ['entertainment', 'showbiz', 'binodon', 'cinema', 'culture', 'বিনোদন', 'সিনেমা', 'সংস্কৃতি'],
  technology: ['technology', 'tech', 'science', 'ict', 'prozukti', 'প্রযুক্তি', 'তথ্যপ্রযুক্তি', 'বিজ্ঞান'],
};

function normalizeCategoryToken(value: string): string {
  return decodeBasicHtmlEntities(value).trim().toLowerCase().replace(/&/g, ' ').replace(/\s+/g, ' ');
}

function getCategoryCandidateTokens(newsCategory: string): string[] {
  const key = normalizeCategoryToken(newsCategory);
  if (CATEGORY_SYNONYMS[key]) {
    return CATEGORY_SYNONYMS[key];
  }

  for (const [groupKey, groupTokens] of Object.entries(CATEGORY_SYNONYMS)) {
    const normalizedGroupKey = normalizeCategoryToken(groupKey);
    if (
      key === normalizedGroupKey ||
      groupTokens.some((token) => normalizeCategoryToken(token) === key)
    ) {
      return Array.from(new Set([key, normalizedGroupKey, ...groupTokens.map(normalizeCategoryToken)]));
    }
  }

  return [key];
}

export function resolveWordPressCategoryMatch(
  newsCategory: string,
  wpCategories: WordPressCategoryLike[],
): number | null {
  if (!newsCategory || !Array.isArray(wpCategories) || wpCategories.length === 0) {
    return null;
  }

  const candidates = getCategoryCandidateTokens(newsCategory);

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
  category: z.string().trim().min(1, 'Category is required'),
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
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export const WordPressBroadcastUpdateSchema = z.object({
  title: z.string().min(5, 'Post title must be at least 5 characters').max(300),
  content: z.string().min(10, 'Post content must be at least 10 characters'),
  category: z.string().trim().min(1, 'Category is required'),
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
  removeFeaturedImage: z.boolean().optional(),
  status: z.enum(['publish', 'draft']).default('publish'),
});

export function normalizePositiveWpPostId(rawId: unknown): number | null {
  if (typeof rawId === 'number' && Number.isInteger(rawId) && rawId > 0) {
    return rawId;
  }
  if (typeof rawId === 'string' && /^\d+$/.test(rawId.trim())) {
    const parsed = Number(rawId.trim());
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

export function extractWpPostSlugFromUrl(postUrl: string | null | undefined): string | null {
  if (!postUrl || typeof postUrl !== 'string') return null;
  try {
    const parsed = new URL(postUrl);
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) return null;
    const last = decodeURIComponent(segments[segments.length - 1]);
    if (!last || /^\d+$/.test(last)) return null;
    return last;
  } catch {
    return null;
  }
}

export function canUserEditWordPressBroadcast(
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

export function isWordPressPostAlreadyDeletedError(
  status?: number | null,
  message?: string | null,
): boolean {
  if (status === 404 || status === 410) return true;
  const text = String(message || '').toLowerCase();
  if (!text) return false;
  return (
    text.includes('rest_post_invalid_id') ||
    text.includes('invalid post id') ||
    text.includes('wp 404') ||
    text.includes('wp 410') ||
    text.includes('already been deleted')
  );
}

export interface WordPressDeleteOutcomeSummary {
  deletedCount: number;
  alreadyMissingCount: number;
  failedCount: number;
  removedBroadcast: boolean;
  message: string;
}

export function summarizeWordPressDeleteOutcome(counts: {
  deletedCount: number;
  alreadyMissingCount: number;
  failedCount: number;
}): WordPressDeleteOutcomeSummary {
  const totalRemoved = counts.deletedCount + counts.alreadyMissingCount;
  const removedBroadcast = counts.failedCount === 0;

  let message: string;
  if (counts.failedCount === 0 && totalRemoved > 0) {
    message = `Deleted post from ${totalRemoved} WordPress site(s) and removed from History.`;
  } else if (counts.failedCount === 0 && totalRemoved === 0) {
    message = 'Broadcast removed from History.';
  } else if (totalRemoved > 0) {
    message = `Deleted from ${totalRemoved} WordPress site(s), but ${counts.failedCount} site(s) could not be deleted. Retry Delete to remove the remaining site(s).`;
  } else {
    message = `Could not delete post from ${counts.failedCount} WordPress site(s). Broadcast was kept in History so you can retry.`;
  }

  return {
    deletedCount: counts.deletedCount,
    alreadyMissingCount: counts.alreadyMissingCount,
    failedCount: counts.failedCount,
    removedBroadcast,
    message,
  };
}

export interface WordPressResponseMeta {
  server?: string | null;
  contentType?: string | null;
  cfMitigated?: string | null;
}

export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  fallbackMs = 1500,
  maxMs = 5000,
): number {
  if (!headerValue) return Math.min(fallbackMs, maxMs);
  const trimmed = String(headerValue).trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(maxMs, Math.max(250, Math.round(seconds * 1000)));
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) {
      return Math.min(maxMs, Math.max(250, delta));
    }
  }
  return Math.min(fallbackMs, maxMs);
}

export function isLikelyWordPressWafBlock(
  status: number,
  bodyText: string,
  meta: WordPressResponseMeta = {},
): boolean {
  // 429 is rate limiting — handle with backoff, never immediate WAF retry storms
  if (status === 429) return false;
  if (status !== 403 && status !== 503) return false;

  const trimmed = String(bodyText || '').trim();
  const contentType = String(meta.contentType || '').toLowerCase();
  const server = String(meta.server || '').toLowerCase();
  const cfMitigated = String(meta.cfMitigated || '').toLowerCase();

  // Real WordPress REST API auth errors are JSON objects with a `code` field.
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && ('code' in parsed || 'message' in parsed)) {
        return false;
      }
    } catch {
      // Fall through to HTML/header checks
    }
  }

  if (cfMitigated.includes('challenge')) return true;

  const looksHtml =
    contentType.includes('text/html') ||
    /<!doctype html|<html[\s>]|<head[\s>]|<body[\s>]/i.test(trimmed);

  const hasWafSignature =
    /cloudflare|attention required|just a moment|cf-browser-verification|imunify360|mod_?security|modsecurity|wordfence|sucuri|bitninja|hostinger|hcdn|litespeed|access denied|forbidden|bot protection|security check|captcha|ddos-guard/i.test(
      `${server} ${trimmed.slice(0, 2500)}`,
    );

  if (looksHtml && (hasWafSignature || status === 403)) {
    return true;
  }

  if (
    /hcdn|cloudflare|litespeed|imunify/i.test(server) &&
    status === 403 &&
    !contentType.includes('application/json')
  ) {
    return true;
  }

  return false;
}

export function formatWordPressHttpError(
  status: number,
  bodyText: string,
  meta: WordPressResponseMeta = {},
): string {
  try {
    const parsed = JSON.parse(bodyText);
    if (
      parsed?.code === 'rest_not_logged_in' ||
      /you are not currently logged in/i.test(String(parsed?.message || ''))
    ) {
      return 'WP 401: You are not currently logged in. WordPress did not accept or receive the login header — verify your WordPress Username + Application Password, ensure security plugins allow REST API Application Passwords, or add CGIPassAuth On / HTTP_AUTHORIZATION rule in .htaccess.';
    }
    if (parsed?.message) {
      return `WP ${status}: ${String(parsed.message)}`;
    }
  } catch {
    // Non-JSON error body
  }

  if (status === 429) {
    const rawServer = String(meta.server || '').trim();
    const serverLabel = rawServer ? ` (${rawServer})` : '';
    return `Rate limited (HTTP 429${serverLabel}) — too many requests sent at once. Wait a few seconds and retry.`;
  }

  if (isLikelyWordPressWafBlock(status, bodyText, meta)) {
    const rawServer = String(meta.server || '').trim();
    const serverLabel = rawServer ? ` (${rawServer})` : '';
    return `Blocked by hosting firewall/CDN (HTTP ${status}${serverLabel}). Allow /wp-json/ or whitelist the server IP in Hostinger, LiteSpeed, or your security plugin.`;
  }

  if (status === 401 || status === 403) {
    return `Authentication failed (HTTP ${status}). Verify WordPress username and Application Password.`;
  }
  if (status === 404) {
    return 'WordPress REST API (/wp-json/wp/v2) was not found. Enable permalinks and REST API.';
  }
  return `WordPress returned HTTP ${status}`;
}

export function formatWordPressNetworkError(err: unknown): string {
  const errorObj = err as {
    name?: string;
    message?: string;
    cause?: { code?: string; message?: string; name?: string };
  } | null;

  const baseMsg = String(errorObj?.message || 'Network request failed').trim();
  const causeCode = String(errorObj?.cause?.code || '').trim();
  const causeMsg = String(errorObj?.cause?.message || '').trim();

  if (errorObj?.name === 'TimeoutError' || errorObj?.name === 'AbortError' || /timed out/i.test(baseMsg)) {
    return 'Connection timed out — hosting firewall may be dropping requests or the site is slow.';
  }

  if (!/fetch failed/i.test(baseMsg)) {
    return baseMsg;
  }

  if (causeCode === 'ECONNRESET' || causeCode === 'UND_ERR_SOCKET') {
    return `Connection reset by server (${causeCode}) — hosting firewall/LiteSpeed likely closed the connection.`;
  }
  if (causeCode === 'ETIMEDOUT' || causeCode === 'UND_ERR_CONNECT_TIMEOUT') {
    return `Connection timed out (${causeCode}) — hosting firewall may be blocking the server IP.`;
  }
  if (causeCode === 'ECONNREFUSED') {
    return 'Connection refused (ECONNREFUSED) — server rejected the connection.';
  }
  if (causeCode === 'ENOTFOUND' || causeCode === 'EAI_AGAIN') {
    return `DNS lookup failed (${causeCode}) — domain could not be resolved from the server.`;
  }
  if (/CERT_|SSL|TLS|ERR_TLS/i.test(`${causeCode} ${causeMsg}`)) {
    return `SSL/TLS error (${causeCode || causeMsg}) — check the site HTTPS certificate.`;
  }

  if (causeCode || causeMsg) {
    return `Network error (${causeCode || causeMsg}) — hosting firewall or server may be blocking this connection.`;
  }

  return 'Connection failed (fetch failed) — hosting firewall/LiteSpeed may be dropping requests from this server IP.';
}
