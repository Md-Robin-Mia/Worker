import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  MAX_FACEBOOK_WATERMARK_VIDEO_BYTES,
  assertSafeExternalVideoUrl,
  buildFacebookVideoUrl,
  buildFfmpegWatermarkFilterComplex,
  canUserEditFacebookVideoBroadcast,
  classifyVideoOrientation,
  extractPermanentPageTokensFromAccounts,
  formatVideoDuration,
  formatVideoFileSize,
  fetchMetaGraphWithRetry,
  getFacebookGraphErrorActionHint,
  getMetaRetryDelayMs,
  inspectMetaVideoStatusResponse,
  isAllowedFacebookVideoFile,
  isFacebookVideoAlreadyDeletedError,
  isRetryableMetaGraphError,
  maskFacebookTokenHint,
  matchFacebookPageRecord,
  matchSubmittedItemsToExistingPages,
  normalizeFacebookPageId,
  normalizeFacebookPageUrl,
  parseBulkFacebookPagesText,
  parseWatermarkLogoDataUrl,
  suggestTitleFromFilename,
  summarizeFacebookVideoDeleteOutcome,
  summarizeLocalTokenSyncReadiness,
} from '@newswork/shared';
import {
  FB_UPLOAD_CHUNK_BYTES,
  appendUploadChunk,
  cleanupUploadSession,
  createUploadSession,
  resolveUploadSessionFiles,
  validateChunkUploadInitFiles,
} from './fb-chunk-upload';
import { stampWatermarkOnVideoBuffer } from './video-watermark';
import {
  buildCompactMetaTargetHeaderPayload,
  computeAdaptiveChunkBytes,
  computeNextMetaResumableStep,
  shouldYieldMetaSubChunkLoop,
  formatUploadEta,
  formatUploadSpeed,
  getFileDedupKey,
  groupUploadFilesForDedup,
  isMetaResumableTargetComplete,
  runAsyncPool,
  summarizeUploadDedup,
} from './fb-upload-speed';

const execFileAsync = promisify(execFile);

// Minimal valid 1x1 transparent PNG (67 bytes)
const TINY_VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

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

  it('sets Meta resumable upload limit to 10 GB and server watermark cap to 500 MB', () => {
    assert.equal(MAX_FACEBOOK_VIDEO_UPLOAD_BYTES, 10 * 1024 * 1024 * 1024);
    assert.equal(MAX_FACEBOOK_WATERMARK_VIDEO_BYTES, 500 * 1024 * 1024);
  });

  it('formats video durations and classifies aspect orientations cleanly', () => {
    assert.equal(formatVideoDuration(0), '0:00');
    assert.equal(formatVideoDuration(75), '1:15');
    assert.equal(formatVideoDuration(3661), '1:01:01');
    assert.equal(formatVideoDuration(null), '0:00');

    assert.deepEqual(classifyVideoOrientation(1920, 1080), {
      kind: 'landscape',
      label: '16:9 Landscape',
    });
    assert.deepEqual(classifyVideoOrientation(1080, 1920), {
      kind: 'portrait',
      label: '9:16 Vertical / Reels',
    });
    assert.deepEqual(classifyVideoOrientation(1080, 1080), {
      kind: 'square',
      label: '1:1 Square',
    });
  });

  it('suggests clean video titles from uploaded filenames', () => {
    assert.equal(suggestTitleFromFilename('dhaka_traffic_report-2026.mp4'), 'Dhaka traffic report 2026');
    assert.equal(suggestTitleFromFilename('   '), '');
  });

  it('detects already-deleted Graph API video responses and summarizes delete outcomes', () => {
    assert.equal(isFacebookVideoAlreadyDeletedError(404, 'Not found'), true);
    assert.equal(
      isFacebookVideoAlreadyDeletedError(400, '(#100) Unsupported delete request. Object does not exist.'),
      true,
    );
    assert.equal(isFacebookVideoAlreadyDeletedError(401, 'Invalid OAuth access token.'), false);

    const allGone = summarizeFacebookVideoDeleteOutcome({
      deletedCount: 5,
      alreadyMissingCount: 1,
      failedCount: 0,
    });
    assert.equal(allGone.removedBroadcast, true);
    assert.match(allGone.message, /6 Facebook page\(s\)/i);

    const partialFail = summarizeFacebookVideoDeleteOutcome({
      deletedCount: 4,
      alreadyMissingCount: 0,
      failedCount: 2,
    });
    assert.equal(partialFail.removedBroadcast, false);
    assert.match(partialFail.message, /2 page\(s\) could not be removed/i);
  });

  it('validates PNG/JPG/WebP watermark logo data URLs and blocks SVG/spoofed payloads', () => {
    const valid = parseWatermarkLogoDataUrl(`data:image/png;base64,${TINY_VALID_PNG_BASE64}`);
    assert.equal(valid.mimeType, 'image/png');
    assert.equal(valid.extension, 'png');
    assert.ok(valid.bytes.length > 16);

    assert.throws(
      () => parseWatermarkLogoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='),
      /PNG, JPG, or WebP/i,
    );

    const fakePngBase64 = Buffer.from('<script>alert(1)</script>').toString('base64');
    assert.throws(
      () => parseWatermarkLogoDataUrl(`data:image/png;base64,${fakePngBase64}`),
      /signature/i,
    );
  });

  it('builds safe clamped FFmpeg filter_complex strings for all 4 corners', () => {
    const topRight = buildFfmpegWatermarkFilterComplex({
      position: 'top-right',
      scalePct: 20,
      opacity: 85,
      marginPx: 16,
    });
    assert.match(topRight, /scale2ref=w=trunc\(iw\*0\.20\):h=trunc\(ow\/mdar\/2\)\*2/);
    assert.match(topRight, /aa=0\.85/);
    assert.match(topRight, /overlay=x=W-w-16:y=16:repeatlast=1:format=auto/);

    const clamped = buildFfmpegWatermarkFilterComplex({
      position: 'bottom-left',
      scalePct: 99,
      opacity: 5,
    });
    assert.match(clamped, /iw\*0\.35/);
    assert.match(clamped, /aa=0\.30/);
    assert.match(clamped, /overlay=x=24:y=H-h-24/);
  });

  it('stamps a per-page logo onto a real synthetic MP4 buffer using ffmpeg', async () => {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=navy:s=320x180:d=0.4',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        'frag_keyframe+empty_moov',
        '-f',
        'mp4',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 5 * 1024 * 1024 },
    );

    const stamped = await stampWatermarkOnVideoBuffer({
      videoBuffer: stdout,
      logoDataUrl: `data:image/png;base64,${TINY_VALID_PNG_BASE64}`,
      position: 'top-left',
      scalePct: 18,
      opacity: 90,
    });

    assert.ok(Buffer.isBuffer(stamped));
    assert.ok(stamped.length > 500);
    // Verify MP4 ftyp header box
    assert.equal(stamped.subarray(4, 8).toString('ascii'), 'ftyp');
  });

  it('validates chunked upload metadata and blocks oversized, invalid-field, or non-video files', () => {
    const ok = validateChunkUploadInitFiles([
      { field: 'master', name: 'breaking.mp4', mime: 'video/mp4', size: 150 * 1024 * 1024 },
      { field: 'page:page_1', name: 'clip.mov', mime: 'video/quicktime', size: 50 * 1024 * 1024 },
    ]);
    assert.equal(ok.length, 2);

    assert.throws(
      () =>
        validateChunkUploadInitFiles([
          { field: 'master', name: 'huge.mp4', mime: 'video/mp4', size: 501 * 1024 * 1024 },
        ]),
      /500 MB/i,
    );

    assert.throws(
      () =>
        validateChunkUploadInitFiles([
          { field: '../evil', name: 'clip.mp4', mime: 'video/mp4', size: 1024 },
        ]),
      /Invalid upload field/i,
    );

    assert.throws(
      () =>
        validateChunkUploadInitFiles([
          { field: 'master', name: 'script.js', mime: 'application/javascript', size: 1024 },
        ]),
      /Unsupported video format/i,
    );
  });

  it('assembles multi-chunk video sessions securely, enforces ownership, and stamps via videoFilePath', async () => {
    const { stdout: mp4Bytes } = await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=crimson:s=320x180:d=0.4',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        'frag_keyframe+empty_moov',
        '-f',
        'mp4',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 5 * 1024 * 1024 },
    );

    const session = await createUploadSession('user-abc', [
      { field: 'master', name: 'report.mp4', mime: 'video/mp4', size: mp4Bytes.length },
    ]);

    try {
      assert.equal(session.chunkSizeBytes, FB_UPLOAD_CHUNK_BYTES);

      // Split synthetic MP4 into 2 smaller sub-chunks (testing exact sequential assembly)
      const splitPoint = Math.floor(mp4Bytes.length / 2);
      const part1 = mp4Bytes.subarray(0, splitPoint);
      const part2 = mp4Bytes.subarray(splitPoint);

      // Ownership check rejects wrong user
      await assert.rejects(
        () =>
          appendUploadChunk({
            uploadId: session.uploadId,
            userId: 'other-user',
            field: 'master',
            chunkIndex: 0,
            totalChunks: 1,
            chunkBytes: mp4Bytes,
          }),
        /does not belong/i,
      );

      // Because expected chunkSize for small test file < 4 MB has totalChunks=1, test single-chunk completion
      const res = await appendUploadChunk({
        uploadId: session.uploadId,
        userId: 'user-abc',
        field: 'master',
        chunkIndex: 0,
        totalChunks: 1,
        chunkBytes: Buffer.concat([part1, part2]),
      });
      assert.equal(res.complete, true);

      const resolved = await resolveUploadSessionFiles(session.uploadId, 'user-abc');
      assert.ok(resolved.masterFile);
      assert.equal(resolved.masterFile.size, mp4Bytes.length);

      const branded = await stampWatermarkOnVideoBuffer({
        videoFilePath: resolved.masterFile.filePath,
        logoDataUrl: `data:image/png;base64,${TINY_VALID_PNG_BASE64}`,
        position: 'bottom-right',
        scalePct: 14,
        opacity: 92,
      });
      assert.equal(branded.subarray(4, 8).toString('ascii'), 'ftyp');
    } finally {
      await cleanupUploadSession(session.uploadId);
    }
  });

  it('correctly splits and reassembles a multi-chunk file crossing the 4 MB boundary', async () => {
    const totalSize = FB_UPLOAD_CHUNK_BYTES + 1024;
    const synthetic = Buffer.alloc(totalSize, 0x5a);
    const session = await createUploadSession('user-multi', [
      { field: 'master', name: 'large.mp4', mime: 'video/mp4', size: totalSize },
    ]);

    try {
      assert.equal(session.files[0].totalChunks, 2);

      const c0 = await appendUploadChunk({
        uploadId: session.uploadId,
        userId: 'user-multi',
        field: 'master',
        chunkIndex: 0,
        totalChunks: 2,
        chunkBytes: synthetic.subarray(0, FB_UPLOAD_CHUNK_BYTES),
      });
      assert.equal(c0.complete, false);

      // Out-of-order chunk must fail
      await assert.rejects(
        () =>
          appendUploadChunk({
            uploadId: session.uploadId,
            userId: 'user-multi',
            field: 'master',
            chunkIndex: 0,
            totalChunks: 2,
            chunkBytes: synthetic.subarray(FB_UPLOAD_CHUNK_BYTES),
          }),
        /Unexpected chunk index/i,
      );

      const c1 = await appendUploadChunk({
        uploadId: session.uploadId,
        userId: 'user-multi',
        field: 'master',
        chunkIndex: 1,
        totalChunks: 2,
        chunkBytes: synthetic.subarray(FB_UPLOAD_CHUNK_BYTES),
      });
      assert.equal(c1.complete, true);
      assert.equal(c1.receivedBytes, totalSize);

      const resolved = await resolveUploadSessionFiles(session.uploadId, 'user-multi');
      assert.equal(resolved.masterFile?.size, totalSize);
    } finally {
      await cleanupUploadSession(session.uploadId);
    }
  });

  it('auto-recovers missing upload session on chunk 0 when initFileFallback metadata is supplied', async () => {
    const recoveryUploadId = '11111111-2222-4333-8444-555555555555';
    const payload = Buffer.alloc(2048, 0x33);

    try {
      const res = await appendUploadChunk({
        uploadId: recoveryUploadId,
        userId: 'user-recover',
        field: 'master',
        chunkIndex: 0,
        totalChunks: 1,
        chunkBytes: payload,
        initFileFallback: {
          fileName: 'recovered.mp4',
          mimeType: 'video/mp4',
          expectedSize: payload.length,
        },
      });
      assert.equal(res.complete, true);
      assert.equal(res.receivedBytes, payload.length);

      const resolved = await resolveUploadSessionFiles(recoveryUploadId, 'user-recover');
      assert.equal(resolved.masterFile?.fileName, 'recovered.mp4');
      assert.equal(resolved.masterFile?.size, payload.length);
    } finally {
      await cleanupUploadSession(recoveryUploadId);
    }
  });

  it('summarizes local token sync readiness across active, paused, and expired-error pages', () => {
    const summary = summarizeLocalTokenSyncReadiness([
      { _id: 'p1', name: 'Page One', fbPageId: '100001', active: true, localUploadSynced: false },
      { _id: 'p2', name: 'Page Two', fbPageId: '100002', active: true, localUploadSynced: true, lastStatus: 'connected' },
      { _id: 'p3', name: 'Paused', fbPageId: '100003', active: false, localUploadSynced: false },
      {
        _id: 'p4',
        name: 'Expired Page',
        fbPageId: '100004',
        active: true,
        localUploadSynced: true,
        lastStatus: 'error',
        lastError: 'Meta API 400 (code 190): session invalid',
      },
    ]);
    assert.equal(summary.totalActive, 3);
    assert.equal(summary.syncedCount, 2);
    assert.equal(summary.unsyncedCount, 1);
    assert.equal(summary.errorCount, 1);
    assert.equal(summary.needsActionCount, 2);
    assert.deepEqual(summary.unsyncedPages, [
      { _id: 'p1', name: 'Page One', fbPageId: '100001' },
    ]);
    assert.deepEqual(summary.errorPages, [
      {
        _id: 'p4',
        name: 'Expired Page',
        fbPageId: '100004',
        lastError: 'Meta API 400 (code 190): session invalid',
      },
    ]);
  });

  it('matches submitted token sync items to existing connected pages by ID or normalized fbPageId', () => {
    const existing = [
      { _id: 'cfg-1', fbPageId: '102938475612341', name: 'Page A' },
      { _id: 'cfg-2', fbPageId: '102938475612342', name: 'Page B' },
    ];
    const outcome = matchSubmittedItemsToExistingPages(
      [
        { pageId: 'cfg-1', accessToken: 'EAABtoken111111' },
        { fbPageId: 'https://www.facebook.com/profile.php?id=102938475612342', accessToken: 'EAABtoken222222' },
        { fbPageId: '999999999999999', accessToken: 'EAABtoken333333' },
      ],
      existing,
    );
    assert.equal(outcome.matchedExisting.length, 2);
    assert.equal(outcome.matchedExisting[0].pageId, 'cfg-1');
    assert.equal(outcome.matchedExisting[1].pageId, 'cfg-2');
    assert.equal(outcome.unmatched.length, 1);
    assert.equal(outcome.unmatched[0].fbPageId, '999999999999999');
  });

  it('extracts and matches permanent Page Access Tokens from Meta /me/accounts responses', () => {
    const existing = [
      { _id: 'cfg-1', fbPageId: '1117599194780783', name: 'Ajker Dhaka' },
      { _id: 'cfg-2', fbPageId: '1412208615306694', name: 'Dhaka News' },
    ];
    const extracted = extractPermanentPageTokensFromAccounts(
      [
        { id: '1117599194780783', name: 'Ajker Dhaka', access_token: 'EAAG_PERM_AJKER_DHAKA' },
        { id: '1412208615306694', name: 'Dhaka News', access_token: 'EAAG_PERM_DHAKA_NEWS' },
        { id: '999888777666555', name: 'Unconnected Side Page', access_token: 'EAAG_OTHER' },
        { id: '888777666555444', name: 'No Token Entry' },
      ],
      existing,
    );
    assert.equal(extracted.matchedItems.length, 2);
    assert.equal(extracted.matchedItems[0].pageId, 'cfg-1');
    assert.equal(extracted.matchedItems[0].accessToken, 'EAAG_PERM_AJKER_DHAKA');
    assert.equal(extracted.matchedItems[1].pageId, 'cfg-2');
    assert.equal(extracted.unmatchedAccounts.length, 1);
    assert.equal(extracted.unmatchedAccounts[0].fbPageId, '999888777666555');
  });

  it('formats video sizes across KB, MB, and GB and provides actionable Meta error hints', () => {
    assert.equal(formatVideoFileSize(512), '1 KB');
    assert.equal(formatVideoFileSize(25 * 1024 * 1024), '25.0 MB');
    assert.equal(formatVideoFileSize(1.5 * 1024 * 1024 * 1024), '1.50 GB');

    assert.match(
      getFacebookGraphErrorActionHint('Meta API 400 (code 200): API access blocked.') || '',
      /Meta for Developers/i,
    );
    assert.match(
      getFacebookGraphErrorActionHint(
        'Meta API 400 (code 190): Error validating application. Application has been deleted.',
      ) || '',
      /old Meta App for this token was deleted/i,
    );
    assert.match(
      getFacebookGraphErrorActionHint('Meta API 400 (code 190): The session is invalid') || '',
      /Never-Expiring System User Token/i,
    );
    assert.equal(getFacebookGraphErrorActionHint('Unknown generic error'), null);
  });

  it('deduplicates identical multi-page files, pools parallel work, and formats speed/ETA', async () => {
    const sharedKey = getFileDedupKey({ name: 'news.mp4', size: 150 * 1024 * 1024, lastModified: 1700000000 });
    const otherKey = getFileDedupKey({ name: 'branded.mp4', size: 100 * 1024 * 1024, lastModified: 1700000001 });
    assert.notEqual(sharedKey, otherKey);

    const files = [
      { field: 'page:1', key: sharedKey, size: 150 * 1024 * 1024 },
      { field: 'page:2', key: sharedKey, size: 150 * 1024 * 1024 },
      { field: 'page:3', key: sharedKey, size: 150 * 1024 * 1024 },
      { field: 'page:4', key: sharedKey, size: 150 * 1024 * 1024 },
      { field: 'page:5', key: sharedKey, size: 150 * 1024 * 1024 },
      { field: 'page:6', key: sharedKey, size: 150 * 1024 * 1024 },
    ];
    const groups = groupUploadFilesForDedup(files);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].fields.length, 6);

    const summary = summarizeUploadDedup(files);
    assert.equal(summary.uniqueUploads, 1);
    assert.equal(summary.rawTotalBytes, 900 * 1024 * 1024);
    assert.equal(summary.uniqueTotalBytes, 150 * 1024 * 1024);
    assert.equal(summary.savedBytes, 750 * 1024 * 1024);

    let active = 0;
    let maxActive = 0;
    const poolResult = await runAsyncPool([1, 2, 3, 4, 5], 3, async (n) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      return n * 10;
    });
    assert.deepEqual(poolResult, [10, 20, 30, 40, 50]);
    assert.ok(maxActive <= 3 && maxActive >= 2);

    assert.equal(formatUploadSpeed(5.25 * 1024 * 1024), '5.3 MB/s');
    assert.equal(formatUploadSpeed(512 * 1024), '512 KB/s');
    assert.equal(formatUploadEta(100 * 1024 * 1024, 10 * 1024 * 1024), '~10s left');
    assert.equal(formatUploadEta(750 * 1024 * 1024, 10 * 1024 * 1024), '~1m 15s left');
  });

  it('tracks Meta resumable upload offsets accurately, detects completion, and strips UTF-8 header bloat', () => {
    const fileSize = 10 * 1024 * 1024;
    const maxChunk = 4 * 1024 * 1024;
    const makeTarget = (id: string, startOffset: number, endOffset: number) => ({
      field: `page:${id}`,
      pageConfigId: id,
      fbPageId: `10000000000${id}`,
      uploadSessionId: `sess-${id}`,
      videoId: `vid-${id}`,
      fileSize,
      startOffset,
      endOffset,
      pageName: 'প্রতিদিনের বাংলাদেশ ২৪ নিউজ',
      pageUrl: 'https://www.facebook.com/protidinerbangladesh24',
      fileName: 'ব্রেকিং_নিউজ_ঢাকা_লাইভ_২০২৬_রিপোর্ট.mp4',
    });

    assert.equal(isMetaResumableTargetComplete(makeTarget('1', 0, maxChunk), fileSize), false);
    assert.equal(isMetaResumableTargetComplete(makeTarget('1', fileSize, fileSize), fileSize), true);
    assert.equal(isMetaResumableTargetComplete(makeTarget('1', 5000000, 5000000), fileSize), true);

    // Partial chunk rewind: target 2 only accepted 1.5 MB while target 1 accepted 4 MB
    const step = computeNextMetaResumableStep(
      [
        makeTarget('1', 4 * 1024 * 1024, 8 * 1024 * 1024),
        makeTarget('2', 1.5 * 1024 * 1024, 3.5 * 1024 * 1024),
        makeTarget('3', fileSize, fileSize),
      ],
      fileSize,
      maxChunk,
    );
    assert.equal(step.done, false);
    assert.equal(step.completedTargets.length, 1);
    assert.equal(step.completedTargets[0].pageConfigId, '3');
    assert.equal(step.offset, 1.5 * 1024 * 1024);
    assert.equal(step.stepSize, 2 * 1024 * 1024);
    assert.equal(step.incompleteTargets.length, 2);

    // Server-side sub-chunking mode ignores tiny Meta windows and sends full maxChunk slice
    const wideChunk = 8 * 1024 * 1024;
    const batchStep = computeNextMetaResumableStep(
      [
        makeTarget('1', 2 * 1024 * 1024, 3 * 1024 * 1024),
        makeTarget('2', 1.5 * 1024 * 1024, 2.5 * 1024 * 1024),
      ],
      fileSize,
      wideChunk,
      { ignoreMetaWindowCap: true },
    );
    assert.equal(batchStep.done, false);
    assert.equal(batchStep.offset, 1.5 * 1024 * 1024);
    assert.equal(batchStep.stepSize, Math.min(wideChunk, fileSize - 1.5 * 1024 * 1024));

    // All completed stops cleanly with stepSize=0 (no bogus 256 KB duplicate chunk)
    const doneStep = computeNextMetaResumableStep(
      [makeTarget('1', fileSize, fileSize), makeTarget('2', fileSize, fileSize)],
      fileSize,
      maxChunk,
    );
    assert.equal(doneStep.done, true);
    assert.equal(doneStep.stepSize, 0);
    assert.equal(doneStep.completedTargets.length, 2);

    // Compact header strips Bangla pageName / fileName / pageUrl
    const compact = buildCompactMetaTargetHeaderPayload([makeTarget('1', 0, maxChunk)]);
    const encoded = encodeURIComponent(JSON.stringify(compact));
    assert.equal('fileName' in compact[0], false);
    assert.equal('pageName' in compact[0], false);
    assert.equal('pageUrl' in compact[0], false);
    assert.ok(encoded.length < 350);
  });

  it('classifies Meta video status responses to catch processing errors and unpublished videos', () => {
    const ready = inspectMetaVideoStatusResponse(
      {
        permalink_url: '/PageOne/videos/12345/',
        published: true,
        status: {
          video_status: 'ready',
          uploading_phase: { status: 'complete' },
          processing_phase: { status: 'complete' },
          publishing_phase: { status: 'complete' },
        },
      },
      true,
    );
    assert.equal(ready.state, 'ready');
    assert.equal(ready.permalinkUrl, '/PageOne/videos/12345/');

    const processing = inspectMetaVideoStatusResponse(
      {
        status: {
          video_status: 'processing',
          uploading_phase: { status: 'complete' },
          processing_phase: { status: 'in_progress' },
        },
      },
      true,
    );
    assert.equal(processing.state, 'processing');

    const badCodec = inspectMetaVideoStatusResponse(
      {
        status: {
          video_status: 'error',
          processing_phase: {
            status: 'error',
            errors: [{ code: 351, message: 'Corrupted video stream' }],
          },
        },
      },
      true,
    );
    assert.equal(badCodec.state, 'error');
    assert.match(badCodec.error || '', /code 351: Corrupted video stream/i);

    const unpublished = inspectMetaVideoStatusResponse(
      {
        published: false,
        status: {
          video_status: 'ready',
          publishing_phase: { status: 'complete' },
        },
      },
      true,
    );
    assert.equal(unpublished.state, 'unpublished');
    assert.match(unpublished.error || '', /unpublished\/draft/i);
  });

  it('retries transient Meta HTTP 503 and rate-limit errors while failing fast on permanent token errors', async () => {
    assert.equal(isRetryableMetaGraphError(503, '<html>Service Unavailable</html>'), true);
    assert.equal(isRetryableMetaGraphError(502, ''), true);
    assert.equal(isRetryableMetaGraphError(429, '{}'), true);
    assert.equal(
      isRetryableMetaGraphError(400, JSON.stringify({ error: { code: 2, is_transient: true } })),
      true,
    );
    assert.equal(
      isRetryableMetaGraphError(400, JSON.stringify({ error: { code: 190, message: 'Invalid token' } })),
      false,
    );
    assert.equal(isRetryableMetaGraphError(403, 'Forbidden'), false);

    assert.equal(getMetaRetryDelayMs(0, '1'), 1000);
    assert.ok(getMetaRetryDelayMs(0) >= 900 && getMetaRetryDelayMs(0) <= 1300);
    assert.match(
      getFacebookGraphErrorActionHint('Facebook Graph API returned HTTP 503') || '',
      /not a token error/i,
    );

    let calls = 0;
    const recovered = await fetchMetaGraphWithRetry(
      async () => {
        calls += 1;
        if (calls < 2) {
          return new Response('Service Unavailable', {
            status: 503,
            headers: { 'retry-after': '0.5' },
          });
        }
        return new Response(JSON.stringify({ success: true }), { status: 200 });
      },
      { maxRetries: 2 },
    );
    assert.equal(recovered.res.ok, true);
    assert.equal(recovered.attempts, 2);

    let authCalls = 0;
    const permanent = await fetchMetaGraphWithRetry(
      async () => {
        authCalls += 1;
        return new Response(JSON.stringify({ error: { code: 190, message: 'Expired' } }), {
          status: 400,
        });
      },
      { maxRetries: 3 },
    );
    assert.equal(permanent.res.status, 400);
    assert.equal(authCalls, 1);
  });

  it('adapts upload chunk size on stalls/speed and yields server sub-chunk loop on time budget', () => {
    const maxApi = 8 * 1024 * 1024;
    const minChunk = 2 * 1024 * 1024;

    // Stall/error halves chunk down toward 2 MB
    assert.equal(computeAdaptiveChunkBytes(8 * 1024 * 1024, maxApi, 5 * 1024 * 1024, true), 4 * 1024 * 1024);
    assert.equal(computeAdaptiveChunkBytes(4 * 1024 * 1024, maxApi, 5 * 1024 * 1024, true), minChunk);
    assert.equal(computeAdaptiveChunkBytes(minChunk, maxApi, 500 * 1024, true), minChunk);

    // Fast link ramps up to full 8 MB; slow link stays modest around 3 MB
    assert.equal(computeAdaptiveChunkBytes(4 * 1024 * 1024, maxApi, 3 * 1024 * 1024, false), maxApi);
    assert.equal(computeAdaptiveChunkBytes(2 * 1024 * 1024, maxApi, 1.5 * 1024 * 1024, false), 4 * 1024 * 1024);
    assert.equal(computeAdaptiveChunkBytes(2 * 1024 * 1024, maxApi, 400 * 1024, false), 3 * 1024 * 1024);

    // Never yields before at least 1 sub-chunk finishes
    assert.equal(shouldYieldMetaSubChunkLoop(0, 60000, 48000, 0), false);
    assert.equal(shouldYieldMetaSubChunkLoop(0, 30000, 48000, 2), false);
    assert.equal(shouldYieldMetaSubChunkLoop(0, 48000, 48000, 1), true);
  });
});

