import { toZonedTime, format } from 'date-fns-tz';
import { DailyTargetModel } from '../models/DailyTarget';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { UserModel } from '../models/User';
import { SubmissionStatus, UserRole, APP_TIMEZONE } from '@newswork/shared';
import mongoose from 'mongoose';

/**
 * Returns YYYY-MM-DD string representing the current date in Asia/Dhaka timezone.
 */
export function getDhakaDateString(date: Date = new Date()): string {
  const zoned = toZonedTime(date, APP_TIMEZONE);
  return format(zoned, 'yyyy-MM-dd', { timeZone: APP_TIMEZONE });
}

/**
 * Given a YYYY-MM-DD date string in Asia/Dhaka, returns the start and end Date objects in UTC.
 * Asia/Dhaka is UTC+6 (no daylight saving).
 * 00:00:00 Dhaka = previous day 18:00:00 UTC.
 * 23:59:59.999 Dhaka = same day 17:59:59.999 UTC.
 */
export function getDhakaDayRangeUtc(dateString: string): { startUtc: Date; endUtc: Date } {
  const [year, month, day] = dateString.split('-').map(Number);
  // Construct UTC timestamp corresponding to Dhaka midnight (UTC - 6 hours)
  const startUtc = new Date(Date.UTC(year, month - 1, day, 0 - 6, 0, 0, 0));
  const endUtc = new Date(Date.UTC(year, month - 1, day, 23 - 6, 59, 59, 999));
  return { startUtc, endUtc };
}

export function getDailyTargetStatus(
  newsCount: number,
  newsTarget: number,
  videoCount: number,
  videoTarget: number
): { hasTargets: boolean; targetMet: boolean } {
  const hasTargets = newsTarget + videoTarget > 0;
  return {
    hasTargets,
    targetMet: hasTargets && newsCount >= newsTarget && videoCount >= videoTarget,
  };
}

export async function getWorkerTargetProgress(workerId: string, dateString?: string) {
  const targetDate = dateString || getDhakaDateString();
  const { startUtc, endUtc } = getDhakaDayRangeUtc(targetDate);
  const workerObjId = new mongoose.Types.ObjectId(workerId);

  // Active counted statuses: AUTO_APPROVED and FLAGGED. REVOKED is excluded.
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

  const [target, newsCount, videoCount] = await Promise.all([
    DailyTargetModel.findOne({ workerId: workerObjId, date: targetDate }),
    NewsSubmissionModel.countDocuments({
      workerId: workerObjId,
      status: { $in: activeStatuses },
      submittedAt: { $gte: startUtc, $lte: endUtc },
    }),
    VideoSubmissionModel.countDocuments({
      workerId: workerObjId,
      status: { $in: activeStatuses },
      submittedAt: { $gte: startUtc, $lte: endUtc },
    }),
  ]);

  const newsTarget = target?.newsTarget || 0;
  const videoTarget = target?.videoTarget || 0;

  const newsCompletionPercentage =
    newsTarget > 0 ? Math.min(100, Math.round((newsCount / newsTarget) * 100)) : 100;
  const videoCompletionPercentage =
    videoTarget > 0 ? Math.min(100, Math.round((videoCount / videoTarget) * 100)) : 100;

  return {
    date: targetDate,
    newsTarget,
    videoTarget,
    newsCount,
    videoCount,
    remainingNews: Math.max(0, newsTarget - newsCount),
    remainingVideos: Math.max(0, videoTarget - videoCount),
    newsCompletionPercentage,
    videoCompletionPercentage,
  };
}

export async function getDailyWorkersProgress(
  customWorkerFilter: any = {},
  dateString: string = getDhakaDateString(),
  includeLifetimeTotals = true
) {
  const { startUtc, endUtc } = getDhakaDayRangeUtc(dateString);
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

  const filter = {
    role: UserRole.WORKER,
    active: true,
    ...customWorkerFilter,
  };

  const workers = await UserModel.find(filter)
    .populate('departmentId', 'name')
    .select('name email avatarUrl departmentId role active');

  if (workers.length === 0) return [];

  const workerIds = workers.map((w) => w._id);

  // Targets for today
  const [targets, todayNewsAgg, todayVideoAgg, totalNewsAgg, totalVideoAgg] = await Promise.all([
    DailyTargetModel.find({ workerId: { $in: workerIds }, date: dateString }).lean(),
    NewsSubmissionModel.aggregate([
      {
        $match: {
          workerId: { $in: workerIds },
          status: { $in: activeStatuses },
          submittedAt: { $gte: startUtc, $lte: endUtc },
        },
      },
      { $group: { _id: '$workerId', count: { $sum: 1 } } },
    ]),
    VideoSubmissionModel.aggregate([
      {
        $match: {
          workerId: { $in: workerIds },
          status: { $in: activeStatuses },
          submittedAt: { $gte: startUtc, $lte: endUtc },
        },
      },
      { $group: { _id: '$workerId', count: { $sum: 1 } } },
    ]),
    includeLifetimeTotals
      ? NewsSubmissionModel.aggregate([
          { $match: { workerId: { $in: workerIds }, status: { $in: activeStatuses } } },
          { $group: { _id: '$workerId', count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
    includeLifetimeTotals
      ? VideoSubmissionModel.aggregate([
          { $match: { workerId: { $in: workerIds }, status: { $in: activeStatuses } } },
          { $group: { _id: '$workerId', count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
  ]);

  const targetMap = new Map<string, { newsTarget: number; videoTarget: number }>();
  targets.forEach((t) =>
    targetMap.set(t.workerId.toString(), { newsTarget: t.newsTarget, videoTarget: t.videoTarget })
  );

  const todayNewsMap = new Map<string, number>();
  todayNewsAgg.forEach((a) => todayNewsMap.set(a._id.toString(), a.count));

  const todayVideoMap = new Map<string, number>();
  todayVideoAgg.forEach((a) => todayVideoMap.set(a._id.toString(), a.count));

  const totalNewsMap = new Map<string, number>();
  totalNewsAgg.forEach((a) => totalNewsMap.set(a._id.toString(), a.count));

  const totalVideoMap = new Map<string, number>();
  totalVideoAgg.forEach((a) => totalVideoMap.set(a._id.toString(), a.count));

  return workers.map((w) => {
    const id = w._id.toString();
    const t = targetMap.get(id) || { newsTarget: 0, videoTarget: 0 };
    const todayNews = todayNewsMap.get(id) || 0;
    const todayVideos = todayVideoMap.get(id) || 0;
    const totalNews = totalNewsMap.get(id) || 0;
    const totalVideos = totalVideoMap.get(id) || 0;

    const totalTarget = t.newsTarget + t.videoTarget;
    const totalTodayWork = todayNews + todayVideos;
    const targetCompletionPercentage =
      totalTarget > 0 ? Math.min(100, Math.round((totalTodayWork / totalTarget) * 100)) : 100;

    return {
      workerId: id,
      name: w.name,
      email: w.email,
      avatarUrl: w.avatarUrl,
      departmentName: (w.departmentId as any)?.name || 'General Desk',
      todayNewsCount: todayNews,
      todayNewsTarget: t.newsTarget,
      todayVideoCount: todayVideos,
      todayVideoTarget: t.videoTarget,
      totalNews,
      totalVideos,
      totalTodayWork,
      targetCompletionPercentage,
      status: totalTodayWork >= totalTarget && totalTarget > 0 ? 'TARGET_MET' : 'IN_PROGRESS',
    };
  });
}
