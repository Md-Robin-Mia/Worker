import type { NextRequest } from 'next/server';
import { UserRole, type IFacebookVideoBroadcast } from '@newswork/shared';
import {
  fallbackGetFbHistory,
  proxyFacebookPublisherUpstream,
  readLocalFbHistoryForMerge,
  verifySessionUser,
} from '@/lib/facebook-publisher-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const [proxied, user, localHistory] = await Promise.all([
    proxyFacebookPublisherUpstream(req, '/history'),
    verifySessionUser(req),
    readLocalFbHistoryForMerge().catch(() => [] as IFacebookVideoBroadcast[]),
  ]);

  if (proxied) {
    if (!proxied.ok) return proxied;
    try {
      const payload = await proxied.json();
      if (payload?.success && Array.isArray(payload.data) && localHistory.length > 0) {
        const limitNum = Math.min(
          100,
          Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '50', 10) || 50),
        );
        const scopedLocal =
          user && user.role === UserRole.WORKER
            ? localHistory.filter(
                (item) => item.authorId === user.id || item.creditWorkerId === user.id,
              )
            : localHistory;
        const upstreamIds = new Set<string>(
          payload.data
            .filter((item: IFacebookVideoBroadcast) => Boolean(item && item._id))
            .map((item: IFacebookVideoBroadcast) => item._id),
        );
        const extraLocalOnly = scopedLocal.filter((item) => item && item._id && !upstreamIds.has(item._id));

        const mergedMap = new Map<string, IFacebookVideoBroadcast>();
        for (const item of [...extraLocalOnly, ...payload.data]) {
          if (item && item._id && !mergedMap.has(item._id)) {
            mergedMap.set(item._id, item);
          }
        }
        const mergedSorted = Array.from(mergedMap.values()).sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
        );
        payload.data = mergedSorted.slice(0, limitNum);

        if (payload.stats && typeof payload.stats === 'object') {
          payload.stats = {
            totalBroadcasts:
              Number(payload.stats.totalBroadcasts || 0) + extraLocalOnly.length,
            totalSubmittedVideos:
              Number(payload.stats.totalSubmittedVideos || 0) +
              extraLocalOnly.reduce((sum, item) => sum + (item.submittedCount || 0), 0),
            totalPublishedVideos:
              Number(payload.stats.totalPublishedVideos || 0) +
              extraLocalOnly.reduce((sum, item) => sum + (item.publishedCount || 0), 0),
          };
        } else {
          payload.stats = {
            totalBroadcasts: mergedSorted.length,
            totalSubmittedVideos: mergedSorted.reduce(
              (sum, item) => sum + (item.submittedCount || 0),
              0,
            ),
            totalPublishedVideos: mergedSorted.reduce(
              (sum, item) => sum + (item.publishedCount || 0),
              0,
            ),
          };
        }
      }
      return Response.json(payload, { status: proxied.status });
    } catch {
      return proxied;
    }
  }

  if (!user) {
    return Response.json({ success: false, message: 'Authentication required' }, { status: 401 });
  }
  return fallbackGetFbHistory(req, user);
}
