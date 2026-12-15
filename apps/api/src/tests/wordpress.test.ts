import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeWordPressSiteUrl,
  formatPostContentToWordPressHtml,
  parseBulkWordPressSitesText,
  resolveWordPressCategoryMatch,
  maskSecretHint,
  buildWordPressBasicAuthHeader,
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

test('formatPostContentToWordPressHtml escapes plain text into clean paragraphs and preserves HTML', () => {
  const htmlFromPlain = formatPostContentToWordPressHtml('First line\nSecond line\n\nSecond <paragraph>');
  assert.equal(
    htmlFromPlain,
    '<p>First line<br />\nSecond line</p>\n\n<p>Second &lt;paragraph&gt;</p>'
  );

  const existingHtml = '<h2>Headline</h2><p>Body text</p>';
  assert.equal(formatPostContentToWordPressHtml(existingHtml), existingHtml);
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
