import type { NextRequest } from 'next/server';
import {
  enrichUpstreamPagesWithLocalWatermarks,
  fallbackDeleteFbPage,
  fallbackUpdateFbPage,
  proxyFacebookPublisherUpstream,
  shadowRemovePageFromLocalStore,
  shadowSyncPagesAfterUpstreamMutation,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isValidId(rawId: string): boolean {
  return /^[a-zA-Z0-9_-]{8,80}$/.test(rawId);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isValidId(id)) {
    return Response.json({ success: false, message: 'Invalid page ID' }, { status: 400 });
  }
  const bodyText = await req.text();
  let parsedBody: any = {};
  try {
    parsedBody = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    return Response.json({ success: false, message: 'Invalid JSON request body' }, { status: 400 });
  }

  const proxied = await proxyFacebookPublisherUpstream(
    req,
    `/pages/${encodeURIComponent(id)}`,
    bodyText,
  );
  if (proxied) {
    if (!proxied.ok) return proxied;
    try {
      const payload = await proxied.json();
      await shadowSyncPagesAfterUpstreamMutation({
        req,
        submittedItems: [
          {
            _id: id,
            name: parsedBody.name,
            fbPageId: parsedBody.fbPageId || payload?.data?.fbPageId,
            pageUrl: parsedBody.pageUrl,
            accessToken: parsedBody.accessToken,
            category: parsedBody.category,
            defaultStatus: parsedBody.defaultStatus,
            linkedFacebookPageId: parsedBody.linkedFacebookPageId,
            watermarkLogoDataUrl: parsedBody.watermarkLogoDataUrl,
            watermarkPosition: parsedBody.watermarkPosition,
            watermarkScalePct: parsedBody.watermarkScalePct,
            watermarkOpacity: parsedBody.watermarkOpacity,
            active: parsedBody.active,
          },
        ],
      });
      if (payload?.data) {
        const [enriched] = await enrichUpstreamPagesWithLocalWatermarks([payload.data]);
        if (enriched) payload.data = enriched;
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
  return fallbackUpdateFbPage(req, user, id, parsedBody);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isValidId(id)) {
    return Response.json({ success: false, message: 'Invalid page ID' }, { status: 400 });
  }
  const proxied = await proxyFacebookPublisherUpstream(req, `/pages/${encodeURIComponent(id)}`);
  if (proxied) {
    if (proxied.ok) {
      await shadowRemovePageFromLocalStore(id).catch(() => null);
    }
    return proxied;
  }

  const user = await verifySessionUser(req);
  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackDeleteFbPage(user, id);
}
