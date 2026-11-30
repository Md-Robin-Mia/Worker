import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { extractPageTitle, isFacebookVideoUrl } from '../utils/url-metadata';

describe('URL metadata extraction', () => {
  test('reads the Open Graph title regardless of attribute order and decodes entities', () => {
    const html = '<meta content="শিরোনাম &amp; আপডেট" property="og:title">';

    assert.equal(extractPageTitle(html, 'www.prothomalo.com'), 'শিরোনাম & আপডেট');
  });

  test('skips generic Facebook titles and uses the video title from page metadata', () => {
    const html = [
      '<meta property="og:title" content="Videos | Facebook">',
      '<script type="application/ld+json">{"@type":"VideoObject","name":"Real video caption"}</script>',
    ].join('');

    assert.equal(extractPageTitle(html, 'www.facebook.com'), 'Real video caption');
  });

  test('extracts Facebook video_title data when the Open Graph title is generic', () => {
    const html = '<meta property="og:title" content="Watch | Facebook"><script>{"video_title":"Actual video caption"}</script>';

    assert.equal(extractPageTitle(html, 'www.facebook.com'), 'Actual video caption');
  });

  test('does not present a generic Facebook page title as the video title', () => {
    assert.equal(
      extractPageTitle('<title>Log in to Facebook</title>', 'www.facebook.com'),
      null,
    );
  });

  test('recognizes Facebook and fb.watch video links only', () => {
    assert.equal(isFacebookVideoUrl(new URL('https://www.facebook.com/watch/?v=123')), true);
    assert.equal(isFacebookVideoUrl(new URL('https://fb.watch/abc123')), true);
    assert.equal(isFacebookVideoUrl(new URL('https://example.com/facebook.com/video')), false);
  });
});
