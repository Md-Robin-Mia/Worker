import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeWordPressSiteUrl,
  formatPostContentToWordPressHtml,
  parseBulkWordPressSitesText,
  resolveWordPressCategoryMatch,
  maskSecretHint,
  buildWordPressBasicAuthHeader,
  resolveSafeWordPressRedirectUrl,
  extractWordPressBaseFromEndpointUrl,
  parseFeaturedImageDataUrl,
  MAX_FEATURED_IMAGE_BYTES,
  WordPressBroadcastSchema,
  extractWordPressCategoryNames,
  mergeUniqueWordPressCategories,
  NEWS_SUBMISSION_CATEGORIES,
  sanitizeWordPressArticleHtml,
  getCanonicalWordPressSiteKey,
  deduplicateWordPressSitesByUrl,
  normalizeWordPressPostTitle,
  parseWordPressGmtTimestamp,
  findRecentDuplicateWordPressPost,
  isLikelyWordPressWafBlock,
  formatWordPressHttpError,
  formatWordPressNetworkError,
  parseRetryAfterMs,
} from '@newswork/shared';
import {
  decryptWordPressSecret,
  encryptWordPressSecret,
  runWithConcurrency,
} from '../services/wordpress.service';

test('normalizeWordPressSiteUrl normalizes valid URLs and rejects private/internal hosts', () => {
  assert.equal(
    normalizeWordPressSiteUrl('https://AjkerDhaka.com/wp-admin/'),
    'https://ajkerdhaka.com'
  );
  assert.equal(
    normalizeWordPressSiteUrl('news.example.com/blog/wp-json/wp/v2'),
    'https://news.example.com/blog'
  );

  assert.throws(() => normalizeWordPressSiteUrl('http://localhost:8080'), /Private or internal/);
  assert.throws(() => normalizeWordPressSiteUrl('http://127.0.0.1/wp'), /Private or internal/);
  assert.throws(() => normalizeWordPressSiteUrl('http://192.168.1.5'), /Private or internal/);
  assert.throws(() => normalizeWordPressSiteUrl('http://169.254.169.254/latest'), /Private or internal/);
  assert.throws(() => normalizeWordPressSiteUrl('ftp://example.com'), /HTTP or HTTPS/);
});

test('formatPostContentToWordPressHtml escapes plain text into clean paragraphs and preserves safe rich HTML', () => {
  const htmlFromPlain = formatPostContentToWordPressHtml('First line\nSecond line\n\nSecond <paragraph>');
  assert.equal(
    htmlFromPlain,
    '<p>First line<br />\nSecond line</p>\n\n<p>Second &lt;paragraph&gt;</p>'
  );

  const existingHtml = '<h2>Headline</h2><p><strong>Bold</strong> <span style="color: #dc2626">Red</span></p>';
  assert.equal(formatPostContentToWordPressHtml(existingHtml), existingHtml);

  const inlineOnly = '<strong>Breaking:</strong> <span style="color: #2563eb">Dhaka report</span>';
  assert.equal(formatPostContentToWordPressHtml(inlineOnly), inlineOnly);
});

test('sanitizeWordPressArticleHtml preserves editorial styling while stripping scripts, handlers, and unsafe URLs', () => {
  const dirty =
    '<h2>Subheading</h2>' +
    '<script>alert(1)</script>' +
    '<p onclick="alert(2)">Body <font color="#dc2626">Alert</font> <a href="javascript:alert(3)">bad</a> <a href="https://example.com" target="_blank">good</a></p>' +
    '<span style="color: #059669; background-image: url(https://evil.com); font-weight: bold">Styled</span>';

  const clean = sanitizeWordPressArticleHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('background-image'), false);
  assert.ok(clean.includes('<h2>Subheading</h2>'));
  assert.ok(clean.includes('<span style="color: #dc2626">Alert</span>'));
  assert.ok(clean.includes('<a href="https://example.com" target="_blank" rel="noopener noreferrer">good</a>'));
  assert.ok(clean.includes('style="color: #059669; font-weight: bold"'));
});

test('parseBulkWordPressSitesText parses 17 multi-site entries and reports line errors cleanly', () => {
  const lines = Array.from({ length: 17 }, (_, i) => {
    const n = i + 1;
    return `Portal ${n} | https://portal${n}.example.com/wp-admin | editor${n} | abcd efgh ijkl mnop`;
  }).join('\n');

  const parsed = parseBulkWordPressSitesText(`${lines}\n# comment line\nbad line`);
  assert.equal(parsed.sites.length, 17);
  assert.equal(parsed.sites[0].siteUrl, 'https://portal1.example.com');
  assert.equal(parsed.sites[16].name, 'Portal 17');
  assert.equal(parsed.errors.length, 1);
  assert.equal(parsed.errors[0].lineNumber, 19);
});

test('resolveWordPressCategoryMatch maps English and Bangla WordPress categories', () => {
  const wpCategories = [
    { id: 1, name: 'Uncategorized', slug: 'uncategorized' },
    { id: 7, name: 'খেলাধুলা', slug: 'khela' },
    { id: 12, name: 'জাতীয়', slug: 'national' },
    { id: 19, name: 'প্রযুক্তি', slug: 'tech' },
  ];

  assert.equal(resolveWordPressCategoryMatch('Sports', wpCategories), 7);
  assert.equal(resolveWordPressCategoryMatch('National', wpCategories), 12);
  assert.equal(resolveWordPressCategoryMatch('Technology', wpCategories), 19);
  assert.equal(resolveWordPressCategoryMatch('Entertainment', wpCategories), null);
});

test('buildWordPressBasicAuthHeader and maskSecretHint format credentials safely', () => {
  assert.equal(
    buildWordPressBasicAuthHeader('admin', 'secret'),
    `Basic ${Buffer.from('admin:secret', 'utf8').toString('base64')}`
  );
  assert.equal(maskSecretHint('abcd efgh ijkl 1234'), '••••1234');
  assert.equal(maskSecretHint('abc'), '••••');
});

test('encryptWordPressSecret and decryptWordPressSecret preserve credentials and reject tampering', () => {
  const secretKey = 'test-encryption-key-for-newswork-wordpress';
  const plaintext = 'xYz1 23Ab CdEf 9876';
  const encrypted = encryptWordPressSecret(plaintext, secretKey);

  assert.ok(encrypted.startsWith('v1:'));
  assert.equal(encrypted.includes(plaintext), false);
  assert.equal(decryptWordPressSecret(encrypted, secretKey), plaintext);

  const tampered = `${encrypted.slice(0, -4)}AAAA`;
  assert.throws(() => decryptWordPressSecret(tampered, secretKey));
});

test('runWithConcurrency bounds parallel tasks and preserves input ordering', async () => {
  const items = Array.from({ length: 17 }, (_, i) => i + 1);
  let active = 0;
  let maxActive = 0;

  const out = await runWithConcurrency(items, 5, async (item) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active -= 1;
    return item * 2;
  });

  assert.ok(maxActive <= 5);
  assert.deepEqual(out, items.map((n) => n * 2));
});

test('resolveSafeWordPressRedirectUrl allows same-site www/https redirects and blocks cross-domain/private redirects', () => {
  assert.equal(
    resolveSafeWordPressRedirectUrl('https://ajkerdhaka.com/wp-json/wp/v2/users/me', 'https://www.ajkerdhaka.com/wp-json/wp/v2/users/me'),
    'https://www.ajkerdhaka.com/wp-json/wp/v2/users/me',
  );
  assert.equal(
    resolveSafeWordPressRedirectUrl('http://ajkerdhaka.com/wp-json/', 'https://ajkerdhaka.com/wp-json/'),
    'https://ajkerdhaka.com/wp-json/',
  );
  assert.equal(
    resolveSafeWordPressRedirectUrl('https://ajkerdhaka.com/wp-json/', 'https://evil.com/steal-auth'),
    null,
  );
  assert.equal(
    resolveSafeWordPressRedirectUrl('https://ajkerdhaka.com/wp-json/', 'http://127.0.0.1/wp-json/'),
    null,
  );

  assert.equal(
    extractWordPressBaseFromEndpointUrl('https://www.ajkerdhaka.com/news/wp-json/wp/v2/users/me'),
    'https://www.ajkerdhaka.com/news',
  );
});

test('parseFeaturedImageDataUrl validates allowed image types, rejects SVG/oversized, and decodes binary', () => {
  const samplePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const parsed = parseFeaturedImageDataUrl(`data:image/png;base64,${samplePngBase64}`);
  assert.equal(parsed.mimeType, 'image/png');
  assert.equal(parsed.ext, 'png');
  assert.ok(parsed.bytes.byteLength > 0);

  const jpgAlias = parseFeaturedImageDataUrl(`data:image/jpg;base64,${samplePngBase64}`);
  assert.equal(jpgAlias.mimeType, 'image/jpeg');
  assert.equal(jpgAlias.ext, 'jpg');

  assert.throws(
    () => parseFeaturedImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='),
    /Unsupported image format/,
  );
  assert.throws(
    () => parseFeaturedImageDataUrl('https://example.com/image.jpg'),
    /valid JPEG, PNG, WebP, or GIF/,
  );

  const oversizedBase64 = 'A'.repeat(Math.ceil(((MAX_FEATURED_IMAGE_BYTES + 1024) * 4) / 3));
  assert.throws(
    () => parseFeaturedImageDataUrl(`data:image/jpeg;base64,${oversizedBase64}`),
    /3 MB or smaller/,
  );

  const validBroadcast = WordPressBroadcastSchema.safeParse({
    title: 'Breaking Dhaka News Update',
    content: '<p>Full news story content goes here cleanly.</p>',
    category: 'National',
    featuredImageData: `data:image/png;base64,${samplePngBase64}`,
    featuredImageName: 'cover.png',
    status: 'publish',
    siteIds: ['site-1'],
    autoSubmit: true,
  });
  assert.equal(validBroadcast.success, true);

  const invalidBroadcast = WordPressBroadcastSchema.safeParse({
    title: 'Breaking Dhaka News Update',
    content: '<p>Full news story content goes here cleanly.</p>',
    category: 'National',
    featuredImageData: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    status: 'publish',
    siteIds: ['site-1'],
  });
  assert.equal(invalidBroadcast.success, false);
});

test('extractWordPressCategoryNames decodes entities and mergeUniqueWordPressCategories deduplicates across sites', () => {
  const site1Cats = extractWordPressCategoryNames([
    { id: 1, name: 'National', slug: 'national' },
    { id: 2, name: 'Crime &amp; Investigation', slug: 'crime' },
    { id: 3, name: 'জাতীয়', slug: 'jatio' },
    { id: 4, name: '  Crime & Investigation ', slug: 'crime-2' },
  ]);
  assert.deepEqual(site1Cats, ['National', 'Crime & Investigation', 'জাতীয়']);

  const site2Cats = extractWordPressCategoryNames([
    { id: 10, name: 'national', slug: 'national' },
    { id: 11, name: 'crime & investigation', slug: 'crime' },
    { id: 12, name: 'Education', slug: 'education' },
    { id: 13, name: 'খেলাধুলা', slug: 'khela' },
  ]);

  const merged = mergeUniqueWordPressCategories(NEWS_SUBMISSION_CATEGORIES, [site1Cats, site2Cats]);

  // Defaults must not be duplicated when WP site has 'National' / 'national'
  assert.equal(merged.filter((c) => c.toLowerCase() === 'national').length, 1);
  // Site 2 duplicates of Site 1 categories must not be added twice
  assert.equal(merged.filter((c) => c.toLowerCase() === 'crime & investigation').length, 1);
  assert.ok(merged.includes('জাতীয়'));
  assert.ok(merged.includes('Education'));
  assert.ok(merged.includes('খেলাধুলা'));

  // Site-only mode (baseCategories = []) excludes old defaults unless returned by a connected site
  const siteOnlyMerged = mergeUniqueWordPressCategories([], [
    ['জাতীয়', 'সারাদেশ', 'Crime &amp; Investigation'],
    ['জাতীয়', 'আন্তর্জাতিক', 'খেলাধুলা'],
    ['Saradesh', 'Entertainment'],
  ]);
  assert.equal(siteOnlyMerged.includes('National'), false);
  assert.equal(siteOnlyMerged.includes('Politics'), false);
  assert.equal(siteOnlyMerged.includes('Economy & Business'), false);
  assert.equal(siteOnlyMerged.includes('Technology'), false);
  assert.equal(siteOnlyMerged.includes('জাতীয়'), true);
  assert.equal(siteOnlyMerged.filter((c) => c === 'জাতীয়').length, 1);
  assert.equal(siteOnlyMerged.includes('Crime & Investigation'), true);
  assert.equal(siteOnlyMerged.includes('Entertainment'), true);

  // Bidirectional synonym matching works even when user selects a Bangla category synced from Site 1
  const wpSiteCategories = [
    { id: 7, name: 'Sports', slug: 'sports' },
    { id: 9, name: 'Crime &amp; Investigation', slug: 'crime-investigation' },
  ];
  assert.equal(resolveWordPressCategoryMatch('খেলাধুলা', wpSiteCategories), 7);
  assert.equal(resolveWordPressCategoryMatch('Crime & Investigation', wpSiteCategories), 9);
});

test('getCanonicalWordPressSiteKey and deduplicateWordPressSitesByUrl collapse www and protocol duplicates', () => {
  assert.equal(
    getCanonicalWordPressSiteKey('http://www.AjkerDhaka.com/news/wp-admin/'),
    'ajkerdhaka.com/news',
  );
  assert.equal(
    getCanonicalWordPressSiteKey('https://ajkerdhaka.com/news'),
    'ajkerdhaka.com/news',
  );

  const unique = deduplicateWordPressSitesByUrl([
    { _id: '1', siteUrl: 'https://portal1.example.com' },
    { _id: '2', siteUrl: 'http://www.portal1.example.com/' },
    { _id: '3', siteUrl: 'https://portal2.example.com' },
  ]);
  assert.deepEqual(
    unique.map((s) => s._id),
    ['1', '3'],
  );
});

test('findRecentDuplicateWordPressPost detects recent matching WordPress posts and ignores old or trashed ones', () => {
  const nowMs = Date.parse('2026-12-16T10:00:00Z');
  assert.equal(parseWordPressGmtTimestamp('2026-12-16T09:50:00'), Date.parse('2026-12-16T09:50:00Z'));
  assert.equal(
    normalizeWordPressPostTitle('<b>Dhaka &amp; Chattogram   Update</b>'),
    'dhaka & chattogram update',
  );

  const match = findRecentDuplicateWordPressPost(
    [
      {
        id: 101,
        title: { rendered: 'Dhaka &amp; Chattogram Update' },
        link: 'https://portal1.example.com/dhaka-update/',
        status: 'publish',
        date_gmt: '2026-12-16T09:50:00',
      },
    ],
    'Dhaka & Chattogram Update',
    { nowMs, windowMs: 30 * 60 * 1000 },
  );
  assert.deepEqual(match, {
    id: 101,
    link: 'https://portal1.example.com/dhaka-update/',
    status: 'publish',
  });

  // Stale post older than 30 minutes should allow publishing again
  const stale = findRecentDuplicateWordPressPost(
    [
      {
        id: 99,
        title: { rendered: 'Dhaka &amp; Chattogram Update' },
        link: 'https://portal1.example.com/old-dhaka-update/',
        status: 'publish',
        date_gmt: '2026-12-16T08:00:00',
      },
    ],
    'Dhaka & Chattogram Update',
    { nowMs, windowMs: 30 * 60 * 1000 },
  );
  assert.equal(stale, null);

  // Trashed post should not block publishing
  const trashed = findRecentDuplicateWordPressPost(
    [
      {
        id: 102,
        title: { rendered: 'Dhaka &amp; Chattogram Update' },
        link: 'https://portal1.example.com/trashed/',
        status: 'trash',
        date_gmt: '2026-12-16T09:55:00',
      },
    ],
    'Dhaka & Chattogram Update',
    { nowMs, windowMs: 30 * 60 * 1000 },
  );
  assert.equal(trashed, null);

  const schemaWithIdem = WordPressBroadcastSchema.safeParse({
    title: 'Dhaka & Chattogram Update',
    content: '<p>Full news story content goes here cleanly.</p>',
    category: 'National',
    status: 'publish',
    siteIds: ['site-1'],
    idempotencyKey: 'a1b2c3d4-e5f6-4789-abcd-1234567890ab',
  });
  assert.equal(schemaWithIdem.success, true);
});

test('isLikelyWordPressWafBlock and formatWordPressHttpError distinguish WAF/CDN blocks from WordPress auth errors', () => {
  // Real WordPress JSON auth error is NOT treated as a WAF block
  const wp401 = JSON.stringify({ code: 'rest_not_logged_in', message: 'You are not currently logged in.' });
  assert.equal(isLikelyWordPressWafBlock(401, wp401, { server: 'hcdn', contentType: 'application/json' }), false);
  assert.match(formatWordPressHttpError(401, wp401, { server: 'hcdn', contentType: 'application/json' }), /CGIPassAuth/i);

  const wp403Json = JSON.stringify({ code: 'rest_cannot_edit', message: 'Sorry, you are not allowed to do that.' });
  assert.equal(isLikelyWordPressWafBlock(403, wp403Json, { server: 'hcdn', contentType: 'application/json' }), false);
  assert.equal(
    formatWordPressHttpError(403, wp403Json, { server: 'hcdn', contentType: 'application/json' }),
    'WP 403: Sorry, you are not allowed to do that.',
  );

  // Hostinger hcdn / Cloudflare HTML 403 IS classified as firewall/CDN block
  const htmlBlock = '<!DOCTYPE html><html><head><title>403 Forbidden</title></head><body>Access Denied</body></html>';
  assert.equal(isLikelyWordPressWafBlock(403, htmlBlock, { server: 'hcdn', contentType: 'text/html' }), true);
  assert.match(
    formatWordPressHttpError(403, htmlBlock, { server: 'hcdn', contentType: 'text/html' }),
    /Blocked by hosting firewall\/CDN \(HTTP 403 \(hcdn\)\)/,
  );
  assert.equal(isLikelyWordPressWafBlock(403, '', { server: 'hcdn', contentType: 'text/plain' }), true);
});

test('formatWordPressNetworkError exposes fetch failed root causes clearly', () => {
  const resetErr = Object.assign(new TypeError('fetch failed'), {
    cause: { code: 'ECONNRESET', message: 'socket hang up' },
  });
  assert.match(formatWordPressNetworkError(resetErr), /ECONNRESET/);

  const timeoutErr = Object.assign(new TypeError('fetch failed'), {
    cause: { code: 'UND_ERR_CONNECT_TIMEOUT' },
  });
  assert.match(formatWordPressNetworkError(timeoutErr), /timed out/i);

  const sslErr = Object.assign(new TypeError('fetch failed'), {
    cause: { code: 'CERT_HAS_EXPIRED' },
  });
  assert.match(formatWordPressNetworkError(sslErr), /SSL\/TLS error/i);

  const genericFetchErr = new TypeError('fetch failed');
  assert.match(formatWordPressNetworkError(genericFetchErr), /hosting firewall\/LiteSpeed/i);
});

test('HTTP 429 is treated as rate limiting with Retry-After parsing instead of WAF retry storm', () => {
  assert.equal(isLikelyWordPressWafBlock(429, 'Too Many Requests', { server: 'hcdn', contentType: 'text/plain' }), false);
  assert.match(
    formatWordPressHttpError(429, 'Too Many Requests', { server: 'hcdn', contentType: 'text/plain' }),
    /Rate limited \(HTTP 429 \(hcdn\)\)/,
  );
  assert.equal(parseRetryAfterMs('3', 1500, 5000), 3000);
  assert.equal(parseRetryAfterMs('99', 1500, 5000), 5000);
  assert.equal(parseRetryAfterMs(null, 1500, 5000), 1500);
  assert.equal(parseRetryAfterMs('0', 1500, 5000), 250);
});

