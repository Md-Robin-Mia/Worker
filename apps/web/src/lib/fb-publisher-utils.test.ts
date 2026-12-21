import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  assertSafeExternalVideoUrl,
  buildFacebookVideoUrl,
  canUserEditFacebookVideoBroadcast,
  isAllowedFacebookVideoFile,
  maskFacebookTokenHint,
  matchFacebookPageRecord,
  normalizeFacebookPageId,
  normalizeFacebookPageUrl,
  parseBulkFacebookPagesText,
} from '@newswork/shared';

describe('Facebook Multi-Page Video Auto-Post helpers', () => {
  it('normalizes numeric Facebook Page IDs and extracts from profile.php URLs', () => {
    assert.equal(normalizeFacebookPageId('102938475612345'), '102938475612345');
    assert.equal(
      normalizeFacebookPageId('https://www.facebook.com/profile.php?id=998877665544'),
      '998877665544',
    );
    assert.throws(() => normalizeFacebookPageId(''), /required/i);
    assert.throws(() => normalizeFacebookPageId('my-page-slug'), /numeric/i);
  });

  it('normalizes Facebook Page URLs and rejects non-Facebook domains', () => {
    assert.equal(
      normalizeFacebookPageUrl('facebook.com/DailyBanglaTV/'),
      'https://facebook.com/DailyBanglaTV',
    );
    assert.equal(
      normalizeFacebookPageUrl('', '102938475612345'),
      'https://www.facebook.com/102938475612345',
    );
    assert.throws(() => normalizeFacebookPageUrl('https://evil.example.com/page'), /facebook\.com/i);
  });

  it('validates external video URLs and blocks internal/private hosts (SSRF guard)', () => {
    assert.equal(
      assertSafeExternalVideoUrl('https://cdn.example.com/videos/report.mp4'),
      'https://cdn.example.com/videos/report.mp4',
    );
    assert.throws(() => assertSafeExternalVideoUrl('http://127.0.0.1/video.mp4'), /private|internal/i);
    assert.throws(() => assertSafeExternalVideoUrl('http://192.168.1.5/video.mp4'), /private|internal/i);
    assert.throws(() => assertSafeExternalVideoUrl('ftp://cdn.example.com/video.mp4'), /HTTP|HTTPS/i);
  });

  it('masks Meta Page Access Tokens safely', () => {
    assert.equal(maskFacebookTokenHint('EAABsbCS1iHgBO123456789WXYZ'), '••••WXYZ');
    assert.equal(maskFacebookTokenHint('short'), '••••••');
  });

  it('builds canonical Facebook video URLs from permalink or fallback ID', () => {
    assert.equal(
      buildFacebookVideoUrl('1029384756', '77665544', '/DailyNewsBD/videos/77665544/'),
      'https://www.facebook.com/DailyNewsBD/videos/77665544/',
    );
    assert.equal(
      buildFacebookVideoUrl('1029384756', '77665544', 'https://evil.com/phish'),
      'https://www.facebook.com/1029384756/videos/77665544',
    );
  });

  it('accepts supported video MIME types and extensions only', () => {
    assert.equal(isAllowedFacebookVideoFile('video/mp4', 'clip.mp4'), true);
    assert.equal(isAllowedFacebookVideoFile('application/octet-stream', 'clip.MOV'), true);
    assert.equal(isAllowedFacebookVideoFile('text/html', 'script.html'), false);
    assert.equal(isAllowedFacebookVideoFile('image/png', 'photo.png'), false);
  });

  it('parses bulk 6-page import rows and reports malformed lines accurately', () => {
    const bulkText = [
      '# Comment line should be ignored',
      'Page One | 100000000000001 | https://facebook.com/pageone | EAABtoken000000001 | National',
      'Page Two | 100000000000002 | https://facebook.com/pagetwo | EAABtoken000000002 | Sports',
      'Page Three | 100000000000003 | https://facebook.com/pagethree | EAABtoken000000003',
      'Page Four | 100000000000004 | EAABtoken000000004',
      'Page Five | 100000000000005 | https://facebook.com/pagefive | EAABtoken000000005 | draft',
      'Page Six | 100000000000006 | https://facebook.com/pagesix | EAABtoken000000006 | Entertainment',
      'Broken Row Only Two Parts | 123',
    ].join('\n');

    const result = parseBulkFacebookPagesText(bulkText, 'National');
    assert.equal(result.pages.length, 6);
    assert.equal(result.errors.length, 1);
    assert.equal(result.errors[0].lineNumber, 8);
    assert.equal(result.pages[3].pageUrl, 'https://www.facebook.com/100000000000004');
    assert.equal(result.pages[4].defaultStatus, 'draft');
    assert.equal(result.pages[5].category, 'Entertainment');
  });

  it('matches NewsWork Facebook Page records by ID, slug, or exact name', () => {
    const records = [
      { _id: 'p1', name: 'Daily News BD', pageUrl: 'https://www.facebook.com/dailynewsbd' },
      { _id: 'p2', name: 'Metro Live', pageUrl: 'https://www.facebook.com/profile.php?id=5555566666' },
    ];
    assert.equal(
      matchFacebookPageRecord('123456', 'https://facebook.com/dailynewsbd', records)?._id,
      'p1',
    );
    assert.equal(
      matchFacebookPageRecord('5555566666', '', records)?._id,
      'p2',
    );
    assert.equal(
      matchFacebookPageRecord('999999', '', records, { pageName: 'daily news bd' })?._id,
      'p1',
    );
  });

  it('enforces edit permissions for FB Video broadcasts', () => {
    const broadcast = { authorId: 'u-worker-1', creditWorkerId: 'u-worker-2' };
    assert.equal(canUserEditFacebookVideoBroadcast({ id: 'u-admin', role: 'SUPER_ADMIN' }, broadcast), true);
    assert.equal(canUserEditFacebookVideoBroadcast({ id: 'u-mgr', role: 'MANAGER' }, broadcast), true);
    assert.equal(canUserEditFacebookVideoBroadcast({ id: 'u-worker-1', role: 'WORKER' }, broadcast), true);
    assert.equal(canUserEditFacebookVideoBroadcast({ id: 'u-worker-2', role: 'WORKER' }, broadcast), true);
    assert.equal(canUserEditFacebookVideoBroadcast({ id: 'u-other', role: 'WORKER' }, broadcast), false);
    assert.equal(canUserEditFacebookVideoBroadcast(null, broadcast), false);
  });

  it('sets direct Facebook video upload limit to 200 MB', () => {
    assert.equal(MAX_FACEBOOK_VIDEO_UPLOAD_BYTES, 200 * 1024 * 1024);
  });
});
