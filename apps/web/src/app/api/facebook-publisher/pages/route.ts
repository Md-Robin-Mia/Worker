import type { NextRequest } from 'next/server';
import { parseBulkFacebookPagesText } from '@newswork/shared';
import {
  enrichUpstreamPagesWithLocalWatermarks,
  fallbackCreateFbPages,
  fallbackListFbPages,
  proxyFacebookPublisherUpstream,
  shadowSyncPagesAfterUpstreamMutation,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const proxied = await proxyFacebookPublisherUpstream(req, '/pages');
  if (proxied) {
    if (!proxied.ok) return proxied;
    try {
      const payload = await proxied.json();
      if (payload?.success && Array.isArray(payload.data)) {
        payload.data = await enrichUpstreamPagesWithLocalWatermarks(payload.data);
      }
      return Response.json(payload, { status: proxied.status });
    } catch {
      return proxied;
    }
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackListFbPages(req, user);
}

export async function POST(req: NextRequest) {
  const bodyText = await req.text();
  let parsedBody: any = {};
  try {
    parsedBody = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  const proxied = await proxyFacebookPublisherUpstream(req, '/pages', bodyText, {
    timeoutMs: 60000,
  });
  if (proxied) {
    const responseText = await proxied.text().catch(() => '');
    let payload: any = null;
    try {
      payload = responseText ? JSON.parse(responseText) : null;
    } catch {
      payload = null;
    }

    // Shadow-sync valid submitted page tokens & watermark settings locally so direct MP4 upload
    // and FFmpeg per-page watermarking work seamlessly alongside the upstream database.
    try {
      if (typeof parsedBody?.bulkText === 'string') {
        const bulk = parseBulkFacebookPagesText(
          parsedBody.bulkText,
          parsedBody.defaultCategory || 'National',
        );
        if (bulk.pages.length > 0) {
          await shadowSyncPagesAfterUpstreamMutation({
            req,
            submittedItems: bulk.pages.map((p) => ({
              name: p.name,
              fbPageId: p.fbPageId,
              pageUrl: p.pageUrl,
              accessToken: p.accessToken,
              category: p.category,
              defaultStatus: p.defaultStatus,
              active: true,
            })),
          });
        }
      } else if (proxied.ok && parsedBody?.fbPageId && parsedBody?.accessToken) {
        const createdList = Array.isArray(payload?.data?.created) ? payload.data.created : [];
        await shadowSyncPagesAfterUpstreamMutation({
          req,
          submittedItems: [
            {
              _id: createdList[0]?._id ? String(createdList[0]._id) : undefined,
              name: parsedBody.name,
              fbPageId: parsedBody.fbPageId,
              pageUrl: parsedBody.pageUrl,
              accessToken: parsedBody.accessToken,
              category: parsedBody.category,
              defaultStatus: parsedBody.defaultStatus,
              linkedFacebookPageId: parsedBody.linkedFacebookPageId,
              watermarkLogoDataUrl: parsedBody.watermarkLogoDataUrl,
              watermarkPosition: parsedBody.watermarkPosition,
              watermarkScalePct: parsedBody.watermarkScalePct,
              watermarkOpacity: parsedBody.watermarkOpacity,
              active: true,
            },
          ],
        });
      }
    } catch {
      // Non-fatal local shadow sync failure
    }

    return new Response(responseText, {
      status: proxied.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackCreateFbPages(req, user, parsedBody);
}
