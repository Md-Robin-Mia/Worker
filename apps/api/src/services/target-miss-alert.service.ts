import mongoose from 'mongoose';
import {
  SubmissionStatus,
  UserRole,
  evaluateConsecutiveTargetMiss,
  getDefaultTargetForWorkerName,
  isWorkerOffDay,
  type DailyMissDayInput,
  type IAdminTargetMissOverview,
  type IAdminTargetMissWorkerSummary,
  type ITargetMissAlertPoster,
} from '@newswork/shared';
import { DailyTargetModel } from '../models/DailyTarget';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { TargetMissAlertModel } from '../models/TargetMissAlert';
import { UserModel } from '../models/User';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import {
  ensureDefaultDailyTargetsForDate,
  getDhakaDateString,
  getDhakaDayRangeUtc,
} from './target.service';

export function shiftDhakaDateString(dateStr: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return dateStr;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return utc.toISOString().slice(0, 10);
}

/**
 * Evaluates whether a worker missed assigned targets on the 3 consecutive Dhaka days
 * preceding `todayDate`. If eligible, ensures an alert document exists for `todayDate`
 * (idempotent per worker + date) and returns the poster payload unless already acknowledged.
 */
export async function getWorkerActiveThreeDayMissPoster(
  workerId: string,
  todayDate: string = getDhakaDateString()
): Promise<ITargetMissAlertPoster | null> {
  if (!mongoose.Types.ObjectId.isValid(workerId)) {
    return null;
  }

  const workerObjId = new mongoose.Types.ObjectId(workerId);
  const worker = await UserModel.findById(workerObjId).select('name role active createdAt offDays');
  if (!worker || !worker.active || worker.role !== UserRole.WORKER) {
    return null;
  }

  const previous3Dates = [
    shiftDhakaDateString(todayDate, -3),
    shiftDhakaDateString(todayDate, -2),
    shiftDhakaDateString(todayDate, -1),
  ];

  const { startUtc } = getDhakaDayRangeUtc(previous3Dates[0]);
  const { endUtc } = getDhakaDayRangeUtc(previous3Dates[2]);
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

  const [storedTargets, newsAgg, videoAgg] = await Promise.all([
    DailyTargetModel.find({
      workerId: workerObjId,
      date: { $in: previous3Dates },
    }).lean(),
    NewsSubmissionModel.aggregate([
      {
        $match: {
          workerId: workerObjId,
          status: { $in: activeStatuses },
          submittedAt: { $gte: startUtc, $lte: endUtc },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
    VideoSubmissionModel.aggregate([
      {
        $match: {
          workerId: workerObjId,
          status: { $in: activeStatuses },
          submittedAt: { $gte: startUtc, $lte: endUtc },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const targetByDate = new Map<string, { newsTarget: number; videoTarget: number }>();
  for (const row of storedTargets) {
    targetByDate.set(row.date, {
      newsTarget: Number(row.newsTarget) || 0,
      videoTarget: Number(row.videoTarget) || 0,
    });
  }

  const newsByDate = new Map<string, number>();
  for (const row of newsAgg) {
    newsByDate.set(row._id, Number(row.count) || 0);
  }

  const videoByDate = new Map<string, number>();
  for (const row of videoAgg) {
    videoByDate.set(row._id, Number(row.count) || 0);
  }

  const preset = getDefaultTargetForWorkerName(worker.name);
  const workerCreatedAtMs = worker.createdAt ? new Date(worker.createdAt).getTime() : 0;

  const dayInputs: DailyMissDayInput[] = previous3Dates.map((dateStr) => {
    if (isWorkerOffDay(worker.offDays, dateStr)) {
      return {
        date: dateStr,
        newsCount: newsByDate.get(dateStr) || 0,
        newsTarget: 0,
        videoCount: videoByDate.get(dateStr) || 0,
        videoTarget: 0,
      };
    }
    const stored = targetByDate.get(dateStr);
    const { endUtc: dayEndUtc } = getDhakaDayRangeUtc(dateStr);
    const existedOnDay = workerCreatedAtMs === 0 || workerCreatedAtMs <= dayEndUtc.getTime();
    const resolvedTarget = stored ?? (existedOnDay && preset ? preset : { newsTarget: 0, videoTarget: 0 });

    return {
      date: dateStr,
      newsCount: newsByDate.get(dateStr) || 0,
      newsTarget: resolvedTarget.newsTarget,
      videoCount: videoByDate.get(dateStr) || 0,
      videoTarget: resolvedTarget.videoTarget,
    };
  });

  const evaluation = evaluateConsecutiveTargetMiss(dayInputs, previous3Dates);
  if (!evaluation.eligible) {
    return null;
  }

  // Upsert one alert document per worker per Day-4 date so page reloads never inflate counts
  const alertDoc = await TargetMissAlertModel.findOneAndUpdate(
    { workerId: workerObjId, alertDate: todayDate },
    {
      $setOnInsert: {
        workerId: workerObjId,
        workerName: worker.name,
        alertDate: todayDate,
        missedDays: evaluation.missedDays,
        missedCategories: evaluation.missedCategories,
        missedNewsDays: evaluation.missedNewsDays,
        missedVideoDays: evaluation.missedVideoDays,
        totalNewsShortfall: evaluation.totalNewsShortfall,
        totalVideoShortfall: evaluation.totalVideoShortfall,
        deliveredAt: new Date(),
        acknowledgedAt: null,
      },
    },
    { upsert: true, new: true }
  );

  // If the worker already acknowledged today's poster, do not re-open it on reload
  if (alertDoc.acknowledgedAt) {
    return null;
  }

  const totalAlertsReceived = await TargetMissAlertModel.countDocuments({
    workerId: workerObjId,
  });

  return {
    _id: alertDoc._id.toString(),
    workerId: workerObjId.toString(),
    workerName: worker.name,
    alertDate: alertDoc.alertDate,
    missedDays: alertDoc.missedDays,
    missedCategories: alertDoc.missedCategories,
    missedNewsDays: alertDoc.missedNewsDays,
    missedVideoDays: alertDoc.missedVideoDays,
    totalNewsShortfall: alertDoc.totalNewsShortfall,
    totalVideoShortfall: alertDoc.totalVideoShortfall,
    deliveredAt: alertDoc.deliveredAt.toISOString(),
    acknowledgedAt: alertDoc.acknowledgedAt ? alertDoc.acknowledgedAt.toISOString() : null,
    totalAlertsReceived,
  };
}

export async function acknowledgeTargetMissPoster(
  workerId: string,
  alertId: string
): Promise<{ acknowledgedAt: Date } | null> {
  if (!mongoose.Types.ObjectId.isValid(workerId) || !mongoose.Types.ObjectId.isValid(alertId)) {
    return null;
  }

  const updated = await TargetMissAlertModel.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(alertId),
      workerId: new mongoose.Types.ObjectId(workerId),
    },
    {
      $set: { acknowledgedAt: new Date() },
    },
    { new: true }
  );

  if (!updated) {
    return null;
  }

  return { acknowledgedAt: updated.acknowledgedAt || new Date() };
}

export async function getAdminTargetMissOverview(
  scopedWorkerIds?: mongoose.Types.ObjectId[]
): Promise<IAdminTargetMissOverview> {
  const todayDhaka = getDhakaDateString();
  await ensureDefaultDailyTargetsForDate(todayDhaka);
  const { startUtc: todayStartUtc, endUtc: todayEndUtc } = getDhakaDayRangeUtc(todayDhaka);
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

  const workerFilter: any = { role: UserRole.WORKER, active: true };
  if (scopedWorkerIds) {
    workerFilter._id = { $in: scopedWorkerIds };
  }

  const workers = await UserModel.find(workerFilter)
    .populate('departmentId', 'name')
    .select('name email avatarUrl departmentId');

  if (workers.length === 0) {
    return {
      dhakaDate: todayDhaka,
      totalAlertsSent: 0,
      affectedWorkersCount: 0,
      workers: [],
    };
  }

  const workerIds = workers.map((w) => w._id);
  const [alerts, todayTargets, todayNewsAgg, todayVideoAgg] = await Promise.all([
    TargetMissAlertModel.find({
      workerId: { $in: workerIds },
    })
      .sort({ alertDate: -1, deliveredAt: -1 })
      .lean(),
    DailyTargetModel.find({
      workerId: { $in: workerIds },
      date: todayDhaka,
    }).lean(),
    NewsSubmissionModel.aggregate([
      {
        $match: {
          workerId: { $in: workerIds },
          status: { $in: activeStatuses },
          submittedAt: { $gte: todayStartUtc, $lte: todayEndUtc },
        },
      },
      { $group: { _id: '$workerId', count: { $sum: 1 } } },
    ]),
    VideoSubmissionModel.aggregate([
      {
        $match: {
          workerId: { $in: workerIds },
          status: { $in: activeStatuses },
          submittedAt: { $gte: todayStartUtc, $lte: todayEndUtc },
        },
      },
      { $group: { _id: '$workerId', count: { $sum: 1 } } },
    ]),
  ]);

  const todayTargetMap = new Map<string, { newsTarget: number; videoTarget: number }>();
  for (const row of todayTargets) {
    todayTargetMap.set(row.workerId.toString(), {
      newsTarget: Number(row.newsTarget) || 0,
      videoTarget: Number(row.videoTarget) || 0,
    });
  }

  const todayNewsMap = new Map<string, number>();
  for (const row of todayNewsAgg) {
    todayNewsMap.set(row._id.toString(), Number(row.count) || 0);
  }

  const todayVideoMap = new Map<string, number>();
  for (const row of todayVideoAgg) {
    todayVideoMap.set(row._id.toString(), Number(row.count) || 0);
  }

  const statsByWorker = new Map<
    string,
    {
      alertCount: number;
      acknowledgedCount: number;
      latest: (typeof alerts)[number] | null;
    }
  >();

  for (const alert of alerts) {
    const key = alert.workerId.toString();
    const current = statsByWorker.get(key) || {
      alertCount: 0,
      acknowledgedCount: 0,
      latest: null,
    };
    current.alertCount += 1;
    if (alert.acknowledgedAt) {
      current.acknowledgedCount += 1;
    }
    if (!current.latest) {
      current.latest = alert;
    }
    statsByWorker.set(key, current);
  }

  let totalAlertsSent = 0;
  let affectedWorkersCount = 0;

  const summaryRows: IAdminTargetMissWorkerSummary[] = workers
    .map((w) => {
      const id = w._id.toString();
      const entry = statsByWorker.get(id);
      const alertCount = entry?.alertCount ?? 0;
      const latest = entry?.latest ?? null;
      const targetEntry = todayTargetMap.get(id) || { newsTarget: 0, videoTarget: 0 };

      totalAlertsSent += alertCount;
      if (alertCount > 0) {
        affectedWorkersCount += 1;
      }

      return {
        workerId: id,
        name: w.name,
        email: w.email,
        avatarUrl: w.avatarUrl,
        departmentName: (w.departmentId as any)?.name || 'General Desk',
        todayNewsCount: todayNewsMap.get(id) || 0,
        todayNewsTarget: targetEntry.newsTarget,
        todayVideoCount: todayVideoMap.get(id) || 0,
        todayVideoTarget: targetEntry.videoTarget,
        alertCount,
        acknowledgedCount: entry?.acknowledgedCount ?? 0,
        lastAlertDate: latest?.alertDate ?? null,
        lastDeliveredAt: latest?.deliveredAt ? new Date(latest.deliveredAt).toISOString() : null,
        lastAcknowledgedAt: latest?.acknowledgedAt
          ? new Date(latest.acknowledgedAt).toISOString()
          : null,
        lastMissedCategories: latest?.missedCategories ?? [],
        lastMissedDays: latest?.missedDays ?? [],
      };
    })
    .sort((a, b) => {
      if (b.alertCount !== a.alertCount) return b.alertCount - a.alertCount;
      const dateA = a.lastAlertDate || '';
      const dateB = b.lastAlertDate || '';
      if (dateB !== dateA) return dateB.localeCompare(dateA);
      return a.name.localeCompare(b.name);
    });

  return {
    dhakaDate: todayDhaka,
    totalAlertsSent,
    affectedWorkersCount,
    workers: summaryRows,
  };
}
