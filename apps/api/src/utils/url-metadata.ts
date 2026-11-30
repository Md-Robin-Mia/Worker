const htmlEntities: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  quot: '"',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};
const genericFacebookTitles = new Set([
  'facebook',
  'facebook video',
  'facebook watch',
  'facebook - log in or sign up',
  'log in',
  'log in to facebook',
  'log in to facebook to start sharing and connecting with your friends',
  'video',
  'videos',
  'watch',
]);
const genericPageTitles = new Set([
  'access denied',
  '403 forbidden',
  '404 not found',
  'just a moment...',
]);

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, code: string) => {
    if (code[0] !== '#') {
      return htmlEntities[code.toLowerCase()] ?? entity;
    }

    const numeric = code[1]?.toLowerCase() === 'x'
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10);

    if (
      !Number.isInteger(numeric) ||
      numeric <= 0 ||
      numeric > 0x10ffff ||
      (numeric >= 0xd800 && numeric <= 0xdfff)
    ) {
      return entity;
    }

    return String.fromCodePoint(numeric);
  });
}

function normalizeText(value: string): string {
  return decodeHtmlEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function isFacebookHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  return host === 'facebook.com' || host.endsWith('.facebook.com') ||
    host === 'fb.watch' || host.endsWith('.fb.watch') ||
    host === 'fb.com' || host.endsWith('.fb.com');
}

function isGenericFacebookTitle(title: string): boolean {
  const normalized = title.toLowerCase().replace(/\s+/g, ' ').trim();
  const withoutBrand = normalized.replace(/\s*[|:–—-]\s*facebook$/, '').trim();

  return genericFacebookTitles.has(normalized) ||
    genericFacebookTitles.has(withoutBrand) ||
    /^(?:log in|sign up).{0,80}facebook$/.test(normalized);
}

function readAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const source = tag.replace(/^<meta\b/i, '');
  const attributePattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let match: RegExpExecArray | null;

  while ((match = attributePattern.exec(source)) !== null) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? '';
  }

  return attributes;
}

function collectStructuredHeadlines(value: unknown, headlines: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectStructuredHeadlines(item, headlines));
    return;
  }

  if (!value || typeof value !== 'object') return;

  const record = value as Record<string, unknown>;
  if (typeof record.headline === 'string') {
    headlines.push(record.headline);
  }

  const types = Array.isArray(record['@type'])
    ? record['@type']
    : [record['@type']];
  if (
    types.includes('VideoObject') &&
    typeof record.name === 'string'
  ) {
    headlines.push(record.name);
  }

  Object.values(record).forEach((item) => collectStructuredHeadlines(item, headlines));
}

function decodeJsonString(value: string): string {
  try {
    return JSON.parse(`"${value}"`) as string;
  } catch {
    return value;
  }
}

export function extractPageTitle(html: string, hostname = ''): string | null {
  const isFacebook = isFacebookHost(hostname);
  const candidates: string[] = [];
  const structuredHeadlines: string[] = [];
  const socialTitles: string[] = [];
  const facebookDescriptions: string[] = [];

  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attributes = readAttributes(match[0]);
    const key = (attributes.property || attributes.name || attributes.itemprop || '').toLowerCase();
    const content = attributes.content;
    if (!content) continue;

    if (key === 'og:title') {
      candidates.push(content);
    } else if (key === 'twitter:title') {
      socialTitles.push(content);
    } else if (key === 'headline' || key === 'title') {
      structuredHeadlines.push(content);
    } else if (
      isFacebook &&
      ['og:description', 'twitter:description', 'description'].includes(key)
    ) {
      facebookDescriptions.push(content);
    }
  }

  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      collectStructuredHeadlines(JSON.parse(match[1]), structuredHeadlines);
    } catch {
      continue;
    }
  }

  if (isFacebook) {
    for (const match of html.matchAll(/"video_title"\s*:\s*"((?:\\.|[^"\\])*)"/gi)) {
      socialTitles.push(decodeJsonString(match[1]));
    }
  }

  const heading = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const documentTitle = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const orderedCandidates = [
    ...candidates,
    ...socialTitles,
    ...structuredHeadlines,
    ...(heading ? [heading[1]] : []),
    ...(documentTitle ? [documentTitle[1]] : []),
    ...facebookDescriptions,
  ];

  for (const candidate of orderedCandidates) {
    const title = normalizeText(candidate);
    if (
      !title ||
      genericPageTitles.has(title.toLowerCase()) ||
      (isFacebook && isGenericFacebookTitle(title))
    ) continue;
    return title;
  }

  return null;
}

export function isFacebookVideoUrl(url: URL): boolean {
  return isFacebookHost(url.hostname);
}
