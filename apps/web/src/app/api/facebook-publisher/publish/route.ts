import type { NextRequest } from 'next/server';
import { cleanupUploadSession, resolveUploadSessionFiles } from '@/lib/fb-chunk-upload';
import {
  fallbackPublishVideoBroadcast,
  finishMetaResumableBroadcast,
  proxyFacebookPublisherUpstream,
  shouldPublishLocallyForUrlRequest,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';

  // Multipart video file upload path (legacy / small files < 4 MB)
  if (contentType.includes('multipart/form-data')) {
    const user = await verifySessionUser(req);
    if (!user) {
      return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
    }
    const formData = await req.formData();
    const rawIds = String(formData.get('pageConfigIds') || '[]');
    let pageConfigIds: string[] = [];
    try {
      const parsed = JSON.parse(rawIds);
      pageConfigIds = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      pageConfigIds = [];
    }

    let pageVideoUrls: Record<string, string> = {};
    const rawPageUrls = formData.get('pageVideoUrls');
    if (typeof rawPageUrls === 'string' && rawPageUrls.trim()) {
      try {
        const parsedUrls = JSON.parse(rawPageUrls);
        if (parsedUrls && typeof parsedUrls === 'object') {
          pageVideoUrls = parsedUrls;
        }
      } catch {
        pageVideoUrls = {};
      }
    }

    const pageVideoFiles = new Map<string, File>();
    for (const [key, value] of formData.entries()) {
      if (key.startsWith('videoFile_') && value instanceof File && value.size > 0) {
        const pageId = key.slice('videoFile_'.length);
        if (pageId) {
          pageVideoFiles.set(pageId, value);
        }
      }
    }

    const videoFile = formData.get('videoFile');
    return fallbackPublishVideoBroadcast(req, user, {
      title: String(formData.get('title') || ''),
      description: String(formData.get('description') || ''),
      category: String(formData.get('category') || 'National'),
      videoUrl: String(formData.get('videoUrl') || '') || undefined,
      videoFile: videoFile instanceof File && videoFile.size > 0 ? videoFile : null,
      pageVideoFiles,
      pageVideoUrls,
      applyPageWatermarks: String(formData.get('applyPageWatermarks') ?? 'true') !== 'false',
      status: String(formData.get('status') || 'publish') === 'draft' ? 'draft' : 'publish',
      pageConfigIds,
      autoSubmit: String(formData.get('autoSubmit') || 'true') === 'true',
      creditWorkerId: String(formData.get('creditWorkerId') || '') || null,
      idempotencyKey: String(formData.get('idempotencyKey') || '') || undefined,
    });
  }

  // JSON video URL or chunked uploadSessionId publish path
  const bodyText = await req.text();
  let body: any = {};
  try {
    body = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  if (Array.isArray(body.metaReadyTargets) && body.metaReadyTargets.length > 0) {
    const user = await verifySessionUser(req);
    if (!user) {
      return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
    }
    return finishMetaResumableBroadcast(req, user, {
      title: String(body.title || ''),
      description: String(body.description || ''),
      category: String(body.category || 'National'),
      thumbnailUrl: String(body.thumbnailUrl || ''),
      status: body.status === 'draft' ? 'draft' : 'publish',
      pageConfigIds: Array.isArray(body.pageConfigIds) ? body.pageConfigIds.map(String) : [],
      pageVideoUrls:
        body.pageVideoUrls && typeof body.pageVideoUrls === 'object' ? body.pageVideoUrls : {},
      autoSubmit: body.autoSubmit !== false,
      creditWorkerId: typeof body.creditWorkerId === 'string' ? body.creditWorkerId : null,
      idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
      metaReadyTargets: body.metaReadyTargets,
      metaFailedTargets: Array.isArray(body.metaFailedTargets) ? body.metaFailedTargets : [],
      sourceMode: body.sourceMode === 'per-page' ? 'per-page' : 'upload',
    });
  }

  const uploadSessionId =
    typeof body.uploadSessionId === 'string' && body.uploadSessionId.trim()
      ? body.uploadSessionId.trim()
      : '';

  if (uploadSessionId) {
    const user = await verifySessionUser(req);
    if (!user) {
      return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
    }
    try {
      const sessionFiles = await resolveUploadSessionFiles(uploadSessionId, user.id);
      return await fallbackPublishVideoBroadcast(req, user, {
        title: String(body.title || ''),
        description: String(body.description || ''),
        category: String(body.category || 'National'),
        videoUrl: String(body.videoUrl || '') || undefined,
        videoDiskFile: sessionFiles.masterFile,
        pageVideoDiskFiles: sessionFiles.pageFiles,
        pageVideoUrls:
          body.pageVideoUrls && typeof body.pageVideoUrls === 'object' ? body.pageVideoUrls : {},
        applyPageWatermarks: body.applyPageWatermarks !== false,
        thumbnailUrl: String(body.thumbnailUrl || ''),
        status: body.status === 'draft' ? 'draft' : 'publish',
        pageConfigIds: Array.isArray(body.pageConfigIds) ? body.pageConfigIds.map(String) : [],
        autoSubmit: body.autoSubmit !== false,
        creditWorkerId: typeof body.creditWorkerId === 'string' ? body.creditWorkerId : null,
        idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
      });
    } catch (err: any) {
      return Response.json(
        { success: false, message: err?.message || 'Could not publish uploaded video.' },
        { status: 400 },
      );
    } finally {
      await cleanupUploadSession(uploadSessionId);
    }
  }

  // If FFmpeg per-page watermarking or per-page custom URL overrides are active and synced locally,
  // process via Next.js engine so per-page branded videos are stamped before posting.
  const runLocalForWatermarksOrPerPage = await shouldPublishLocallyForUrlRequest(req, body).catch(
    () => false,
  );

  if (!runLocalForWatermarksOrPerPage) {
    const proxied = await proxyFacebookPublisherUpstream(req, '/publish', bodyText, {
      timeoutMs: 300000,
      fallbackOnlyOn404: true,
    });
    if (proxied) return proxied;
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  return fallbackPublishVideoBroadcast(req, user, {
    title: String(body.title || ''),
    description: String(body.description || ''),
    category: String(body.category || 'National'),
    videoUrl: String(body.videoUrl || ''),
    pageVideoUrls: body.pageVideoUrls && typeof body.pageVideoUrls === 'object' ? body.pageVideoUrls : {},
    applyPageWatermarks: body.applyPageWatermarks !== false,
    thumbnailUrl: String(body.thumbnailUrl || ''),
    status: body.status === 'draft' ? 'draft' : 'publish',
    pageConfigIds: Array.isArray(body.pageConfigIds) ? body.pageConfigIds.map(String) : [],
    autoSubmit: body.autoSubmit !== false,
    creditWorkerId: typeof body.creditWorkerId === 'string' ? body.creditWorkerId : null,
    idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
  });
}
