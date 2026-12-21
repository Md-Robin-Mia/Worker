import type { NextRequest } from 'next/server';
import {
  fallbackPublishVideoBroadcast,
  proxyFacebookPublisherUpstream,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') || '';

  // Multipart video file upload path (supports single master file, per-page files, and page watermarks)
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

  // JSON video URL publish path (proxies upstream Express API if deployed)
  const bodyText = await req.text();
  const proxied = await proxyFacebookPublisherUpstream(req, '/publish', bodyText, {
    timeoutMs: 300000,
    fallbackOnlyOn404: true,
  });
  if (proxied) return proxied;

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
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
