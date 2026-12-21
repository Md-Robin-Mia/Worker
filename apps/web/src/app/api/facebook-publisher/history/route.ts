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
          50,
          Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '20', 10) || 20),
        );
        const scopedLocal =
          user && user.role === UserRole.WORKER
            ? localHistory.filter(
                (item) => item.authorId === user.id || item.creditWorkerId === user.id,
              )
            : localHistory;
        const mergedMap = new Map<string, IFacebookVideoBroadcast>();
        for (const item of [...scopedLocal, ...payload.data]) {
          if (item && item._id && !mergedMap.has(item._id)) {
            mergedMap.set(item._id, item);
          }
        }
        payload.data = Array.from(mergedMap.values())
          .sort(
            (a, b) =>
              new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
          )
          .slice(0, limitNum);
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
