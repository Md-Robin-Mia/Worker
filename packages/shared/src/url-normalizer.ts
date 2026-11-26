/**
 * URL Normalizer for strict duplicate detection.
 * Removes tracking parameters (utm_*, fbclid, ref, etc.), trailing slashes,
 * protocol differences (http/https), www subdomains, and normalizes Facebook URLs.
 */
export function normalizeUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';

  let trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = 'https://' + trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    let host = parsed.hostname.toLowerCase();
    if (host.startsWith('www.')) {
      host = host.slice(4);
    }
    if (host.startsWith('m.')) {
      host = host.slice(2);
    }
    if (host.startsWith('mobile.')) {
      host = host.slice(7);
    }

    // Filter tracking queries
    const paramsToKeep = new URLSearchParams();
    const trackingParams = new Set([
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'ref',
      'ref_src',
      'gclid',
      '_ga',
      'ncid',
      'cps',
      'feature',
    ]);

    parsed.searchParams.forEach((val, key) => {
      const lowerKey = key.toLowerCase();
      if (!trackingParams.has(lowerKey) && !lowerKey.startsWith('utm_')) {
        paramsToKeep.append(key, val);
      }
    });

    let pathname = parsed.pathname;
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }

    // Reconstruct normalized string without hash
    const search = paramsToKeep.toString() ? `?${paramsToKeep.toString()}` : '';
    return `${host}${pathname}${search}`.toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, '');
  }
}
