import { toZonedTime, format } from 'date-fns-tz';
import { DailyTargetModel } from '../models/DailyTarget';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { UserModel } from '../models/User';
import {
  SubmissionStatus,
  UserRole,
  APP_TIMEZONE,
  getDefaultTargetForWorkerName,
  isLegacyDefaultTargetForWorker,
  isWorkerOffDay,
  calculateTargetCompletion,
} from '@newswork/shared';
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

/**
 * Automatically assigns preset daily targets at/after 12:00 AM Asia/Dhaka
 * for designated workers if no target has been assigned yet for the date.
 */
const ensuredDefaultTargetDates = new Set<string>();

export function clearEnsuredDefaultTargetDate(dateString?: string): void {
  if (dateString) {
    ensuredDefaultTargetDates.delete(dateString);
  } else {
    ensuredDefaultTargetDates.clear();
  }
}

export async function ensureDefaultDailyTargetsForDate(
  dateString: string = getDhakaDateString()
): Promise<void> {
  const todayDhaka = getDhakaDateString();
  if (dateString !== todayDhaka) return;
  if (ensuredDefaultTargetDates.has(dateString)) return;

  try {
    const workers = await UserModel.find({ role: UserRole.WORKER, active: true }).select('name offDays');
    const matchedWorkers = workers
      .filter((worker) => !isWorkerOffDay(worker.offDays, dateString))
      .map((worker) => ({
        worker,
        preset: getDefaultTargetForWorkerName(worker.name),
      }))
      .filter(
        (entry): entry is { worker: (typeof workers)[number]; preset: { newsTarget: number; videoTarget: number } } =>
          entry.preset !== null
      );

    if (matchedWorkers.length === 0) {
      ensuredDefaultTargetDates.add(dateString);
      return;
    }

    const existingTargets = await DailyTargetModel.find({
      workerId: { $in: matchedWorkers.map((entry) => entry.worker._id) },
      date: dateString,
    }).select('workerId newsTarget videoTarget');

    const existingTargetMap = new Map(
      existingTargets.map((t) => [t.workerId.toString(), t])
    );

    const missingWorkers = matchedWorkers.filter(
      (entry) => !existingTargetMap.has(entry.worker._id.toString())
    );
    const legacyWorkers = matchedWorkers.filter((entry) => {
      const existing = existingTargetMap.get(entry.worker._id.toString());
      return Boolean(
        existing &&
          isLegacyDefaultTargetForWorker(
            entry.worker.name,
            existing.newsTarget,
            existing.videoTarget
          )
      );
    });

    if (missingWorkers.length > 0 || legacyWorkers.length > 0) {
      const assigner = await UserModel.findOne({
        role: { $in: [UserRole.SUPER_ADMIN, UserRole.MANAGER] },
        active: true,
      }).select('_id');

      await Promise.all([
        ...missingWorkers.map(({ worker, preset }) =>
          DailyTargetModel.updateOne(
            { workerId: worker._id, date: dateString },
            {
              $setOnInsert: {
                workerId: worker._id,
                date: dateString,
                newsTarget: preset.newsTarget,
                videoTarget: preset.videoTarget,
                assignedBy: assigner?._id || worker._id,
              },
            },
            { upsert: true }
          )
        ),
        ...legacyWorkers.map(({ worker, preset }) =>
          DailyTargetModel.updateOne(
            { workerId: worker._id, date: dateString },
            {
              $set: {
                newsTarget: preset.newsTarget,
                videoTarget: preset.videoTarget,
              },
            }
          )
        ),
      ]);
    }

    ensuredDefaultTargetDates.add(dateString);
  } catch (err) {
    console.warn('[Targets] Failed to ensure default daily targets:', err);
  }
}

export function getDailyTargetStatus(
  newsCount: number,
  newsTarget: number,
  videoCount: number,
  videoTarget: number
): { hasTargets: boolean; targetMet: boolean } {
  const result = calculateTargetCompletion({
    newsCount,
    newsTarget,
    videoCount,
    videoTarget,
  });
  return {
    hasTargets: result.hasTarget,
    targetMet: result.targetMet,
  };
}

export async function getWorkerTargetProgress(workerId: string, dateString?: string) {
  const targetDate = dateString || getDhakaDateString();
  await ensureDefaultDailyTargetsForDate(targetDate);
  const { startUtc, endUtc } = getDhakaDayRangeUtc(targetDate);
  const workerObjId = new mongoose.Types.ObjectId(workerId);

  // Active counted statuses: AUTO_APPROVED and FLAGGED. REVOKED is excluded.
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

  const [workerDoc, target, newsCount, videoCount] = await Promise.all([
    UserModel.findById(workerObjId).select('offDays').lean(),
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

  const isOffDay = isWorkerOffDay((workerDoc as any)?.offDays, targetDate);
  const newsTarget = isOffDay ? 0 : target?.newsTarget || 0;
  const videoTarget = isOffDay ? 0 : target?.videoTarget || 0;
  const completion = calculateTargetCompletion({
    newsCount,
    newsTarget,
    videoCount,
    videoTarget,
  });

  return {
    date: targetDate,
    isOffDay,
    newsTarget,
    videoTarget,
    newsCount,
    videoCount,
    remainingNews: completion.remainingNews,
    remainingVideos: completion.remainingVideos,
    newsCompletionPercentage: completion.newsCompletionPercentage,
    videoCompletionPercentage: completion.videoCompletionPercentage,
    targetCompletionPercentage: completion.completionPercentage,
    targetMet: completion.targetMet,
    status: completion.status,
  };
}

export async function getDailyWorkersProgress(
  customWorkerFilter: any = {},
  dateString: string = getDhakaDateString(),
  includeLifetimeTotals = true
) {
  await ensureDefaultDailyTargetsForDate(dateString);
  const { startUtc, endUtc } = getDhakaDayRangeUtc(dateString);
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

  const filter = {
    role: UserRole.WORKER,
    active: true,
    ...customWorkerFilter,
  };

  const workers = await UserModel.find(filter)
    .populate('departmentId', 'name')
    .select('name email avatarUrl departmentId role active offDays');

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
    const isOffDay = isWorkerOffDay(w.offDays, dateString);
    const t = isOffDay
      ? { newsTarget: 0, videoTarget: 0 }
      : targetMap.get(id) || { newsTarget: 0, videoTarget: 0 };
    const todayNews = todayNewsMap.get(id) || 0;
    const todayVideos = todayVideoMap.get(id) || 0;
    const totalNews = totalNewsMap.get(id) || 0;
    const totalVideos = totalVideoMap.get(id) || 0;

    const progress = calculateTargetCompletion({
      newsCount: todayNews,
      newsTarget: t.newsTarget,
      videoCount: todayVideos,
      videoTarget: t.videoTarget,
    });

    return {
      workerId: id,
      name: w.name,
      email: w.email,
      avatarUrl: w.avatarUrl,
      departmentName: (w.departmentId as any)?.name || 'General Desk',
      isOffDay,
      todayNewsCount: todayNews,
      todayNewsTarget: t.newsTarget,
      todayVideoCount: todayVideos,
      todayVideoTarget: t.videoTarget,
      totalNews,
      totalVideos,
      totalTodayWork: progress.totalDone,
      targetCompletionPercentage: progress.completionPercentage,
      targetMet: progress.targetMet,
      status: progress.status,
    };
  });
}
