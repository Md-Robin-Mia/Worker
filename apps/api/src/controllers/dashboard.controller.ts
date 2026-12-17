import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { UserModel } from '../models/User';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { NewspaperModel } from '../models/Newspaper';
import { FacebookPageModel } from '../models/FacebookPage';
import { DepartmentModel } from '../models/Department';
import { ActivityLogModel } from '../models/ActivityLog';
import {
  getDhakaDateString,
  getDhakaDayRangeUtc,
  getWorkerTargetProgress,
  getDailyWorkersProgress,
  ensureDefaultDailyTargetsForDate,
} from '../services/target.service';
import { getAdminTargetMissOverview } from '../services/target-miss-alert.service';
import {
  SubmissionStatus,
  UserRole,
  calculateTargetCompletion,
  aggregateTargetCompletion,
} from '@newswork/shared';
import mongoose from 'mongoose';

interface OverviewBucket {
  name: string;
  news: number;
  videos: number;
  target: number;
  newsTarget?: number;
  videoTarget?: number;
}

interface OverviewAnalytics {
  daily: OverviewBucket[];
  weekly: OverviewBucket[];
  monthly: OverviewBucket[];
  yearly: OverviewBucket[];
}

function formatTimeAgo(date: Date): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function shiftDhakaDate(baseDateStr: string, deltaDays: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

function formatShortDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

async function buildOverviewAnalytics(
  workerIds?: mongoose.Types.ObjectId[]
): Promise<OverviewAnalytics> {
  const todayDhaka = getDhakaDateString();
  await ensureDefaultDailyTargetsForDate(todayDhaka);
  const [curYear, curMonth] = todayDhaka.split('-').map(Number);
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

  const workerMatch = workerIds ? { workerId: { $in: workerIds } } : {};
  const submissionBaseMatch = { status: { $in: activeStatuses }, ...workerMatch };

  // 1. Last 28 days (covers 7-day daily + 4x7-day weekly)
  const day28StartStr = shiftDhakaDate(todayDhaka, -27);
  const { startUtc: day28StartUtc } = getDhakaDayRangeUtc(day28StartStr);

  // 2. Last 6 months
  const monthBuckets: Array<{ key: string; name: string }> = [];
  for (let offset = 5; offset >= 0; offset--) {
    const dt = new Date(Date.UTC(curYear, curMonth - 1 - offset, 1));
    monthBuckets.push({
      key: dt.toISOString().slice(0, 7),
      name: dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
    });
  }
  const monthStartStr = `${monthBuckets[0].key}-01`;
  const { startUtc: monthStartUtc } = getDhakaDayRangeUtc(monthStartStr);

  // 3. Last 4 years
  const yearBuckets: string[] = [];
  for (let offset = 3; offset >= 0; offset--) {
    yearBuckets.push(String(curYear - offset));
  }
  const yearStartStr = `${yearBuckets[0]}-01-01`;
  const { startUtc: yearStartUtc } = getDhakaDayRangeUtc(yearStartStr);

  const { DailyTargetModel } = await import('../models/DailyTarget.js');

  const [
    dailyNewsAgg,
    dailyVideoAgg,
    dailyTargetAgg,
    monthlyNewsAgg,
    monthlyVideoAgg,
    monthlyTargetAgg,
    yearlyNewsAgg,
    yearlyVideoAgg,
    yearlyTargetAgg,
  ] = await Promise.all([
    NewsSubmissionModel.aggregate([
      { $match: { ...submissionBaseMatch, submittedAt: { $gte: day28StartUtc } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
    VideoSubmissionModel.aggregate([
      { $match: { ...submissionBaseMatch, submittedAt: { $gte: day28StartUtc } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
    DailyTargetModel.aggregate([
      { $match: { ...workerMatch, date: { $gte: day28StartStr, $lte: todayDhaka } } },
      {
        $group: {
          _id: '$date',
          total: { $sum: { $add: ['$newsTarget', '$videoTarget'] } },
          newsTarget: { $sum: '$newsTarget' },
          videoTarget: { $sum: '$videoTarget' },
        },
      },
    ]),
    NewsSubmissionModel.aggregate([
      { $match: { ...submissionBaseMatch, submittedAt: { $gte: monthStartUtc } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
    VideoSubmissionModel.aggregate([
      { $match: { ...submissionBaseMatch, submittedAt: { $gte: monthStartUtc } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
    DailyTargetModel.aggregate([
      { $match: { ...workerMatch, date: { $gte: monthStartStr, $lte: todayDhaka } } },
      {
        $group: {
          _id: { $substrBytes: ['$date', 0, 7] },
          total: { $sum: { $add: ['$newsTarget', '$videoTarget'] } },
          newsTarget: { $sum: '$newsTarget' },
          videoTarget: { $sum: '$videoTarget' },
        },
      },
    ]),
    NewsSubmissionModel.aggregate([
      { $match: { ...submissionBaseMatch, submittedAt: { $gte: yearStartUtc } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
    VideoSubmissionModel.aggregate([
      { $match: { ...submissionBaseMatch, submittedAt: { $gte: yearStartUtc } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y', date: '$submittedAt', timezone: '+06:00' } },
          count: { $sum: 1 },
        },
      },
    ]),
    DailyTargetModel.aggregate([
      { $match: { ...workerMatch, date: { $gte: yearStartStr, $lte: todayDhaka } } },
      {
        $group: {
          _id: { $substrBytes: ['$date', 0, 4] },
          total: { $sum: { $add: ['$newsTarget', '$videoTarget'] } },
          newsTarget: { $sum: '$newsTarget' },
          videoTarget: { $sum: '$videoTarget' },
        },
      },
    ]),
  ]);

  const toMap = (rows: Array<{ _id: string; count?: number; total?: number }>) => {
    const map = new Map<string, number>();
    rows.forEach((r) => map.set(r._id, r.count ?? r.total ?? 0));
    return map;
  };

  const toTargetMap = (
    rows: Array<{ _id: string; total?: number; newsTarget?: number; videoTarget?: number }>
  ) => {
    const map = new Map<string, { total: number; newsTarget: number; videoTarget: number }>();
    rows.forEach((r) =>
      map.set(r._id, {
        total: r.total ?? 0,
        newsTarget: r.newsTarget ?? 0,
        videoTarget: r.videoTarget ?? 0,
      })
    );
    return map;
  };

  const dNews = toMap(dailyNewsAgg);
  const dVideos = toMap(dailyVideoAgg);
  const dTargets = toTargetMap(dailyTargetAgg);

  const days28: Array<{
    key: string;
    name: string;
    news: number;
    videos: number;
    target: number;
    newsTarget: number;
    videoTarget: number;
  }> = [];
  for (let i = 27; i >= 0; i--) {
    const key = shiftDhakaDate(todayDhaka, -i);
    const targetEntry = dTargets.get(key);
    days28.push({
      key,
      name: formatShortDay(key),
      news: dNews.get(key) || 0,
      videos: dVideos.get(key) || 0,
      target: targetEntry?.total || 0,
      newsTarget: targetEntry?.newsTarget || 0,
      videoTarget: targetEntry?.videoTarget || 0,
    });
  }

  const daily: OverviewBucket[] = days28
    .slice(-7)
    .map(({ name, news, videos, target, newsTarget, videoTarget }) => ({
      name,
      news,
      videos,
      target,
      newsTarget,
      videoTarget,
    }));

  const weekly: OverviewBucket[] = [];
  for (let w = 0; w < 4; w++) {
    const slice = days28.slice(w * 7, w * 7 + 7);
    const startLabel = slice[0]?.name || '';
    const endLabel = slice[slice.length - 1]?.name || '';
    weekly.push({
      name: startLabel === endLabel ? startLabel : `${startLabel.split(' ')[0]}–${endLabel}`,
      news: slice.reduce((sum, item) => sum + item.news, 0),
      videos: slice.reduce((sum, item) => sum + item.videos, 0),
      target: slice.reduce((sum, item) => sum + item.target, 0),
      newsTarget: slice.reduce((sum, item) => sum + item.newsTarget, 0),
      videoTarget: slice.reduce((sum, item) => sum + item.videoTarget, 0),
    });
  }

  const mNews = toMap(monthlyNewsAgg);
  const mVideos = toMap(monthlyVideoAgg);
  const mTargets = toTargetMap(monthlyTargetAgg);
  const monthly: OverviewBucket[] = monthBuckets.map((b) => {
    const targetEntry = mTargets.get(b.key);
    return {
      name: b.name,
      news: mNews.get(b.key) || 0,
      videos: mVideos.get(b.key) || 0,
      target: targetEntry?.total || 0,
      newsTarget: targetEntry?.newsTarget || 0,
      videoTarget: targetEntry?.videoTarget || 0,
    };
  });

  const yNews = toMap(yearlyNewsAgg);
  const yVideos = toMap(yearlyVideoAgg);
  const yTargets = toTargetMap(yearlyTargetAgg);
  const yearly: OverviewBucket[] = yearBuckets.map((yr) => {
    const targetEntry = yTargets.get(yr);
    return {
      name: yr,
      news: yNews.get(yr) || 0,
      videos: yVideos.get(yr) || 0,
      target: targetEntry?.total || 0,
      newsTarget: targetEntry?.newsTarget || 0,
      videoTarget: targetEntry?.videoTarget || 0,
    };
  });

  return { daily, weekly, monthly, yearly };
}

type DashboardPerformer = {
  workerId: string;
  name: string;
  avatarUrl?: string;
  totalWorks: number;
  newsCount: number;
  videoCount: number;
  rank: number;
};

async function getTopPerformers(): Promise<DashboardPerformer[]> {
  const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];
  const [newsRankings, videoRankings, workers] = await Promise.all([
    NewsSubmissionModel.aggregate([
      { $match: { status: { $in: activeStatuses } } },
      { $group: { _id: '$workerId', newsCount: { $sum: 1 } } },
    ]),
    VideoSubmissionModel.aggregate([
      { $match: { status: { $in: activeStatuses } } },
      { $group: { _id: '$workerId', videoCount: { $sum: 1 } } },
    ]),
    UserModel.find({ role: UserRole.WORKER, active: true }).select('name avatarUrl'),
  ]);

  const performanceMap = new Map<string, Omit<DashboardPerformer, 'rank'>>();
  workers.forEach((worker) => {
    performanceMap.set(worker._id.toString(), {
      workerId: worker._id.toString(),
      name: worker.name,
      avatarUrl: worker.avatarUrl,
      totalWorks: 0,
      newsCount: 0,
      videoCount: 0,
    });
  });

  newsRankings.forEach((ranking) => {
    const performer = performanceMap.get(ranking._id.toString());
    if (performer) {
      performer.newsCount = ranking.newsCount;
      performer.totalWorks += ranking.newsCount;
    }
  });

  videoRankings.forEach((ranking) => {
    const performer = performanceMap.get(ranking._id.toString());
    if (performer) {
      performer.videoCount = ranking.videoCount;
      performer.totalWorks += ranking.videoCount;
    }
  });

  return Array.from(performanceMap.values())
    .filter((performer) => performer.totalWorks > 0)
    .sort((a, b) => b.totalWorks - a.totalWorks)
    .slice(0, 5)
    .map((performer, index) => ({ ...performer, rank: index + 1 }));
}

export async function getAdminDashboardStats(req: AuthRequest, res: Response): Promise<void> {
  try {
    const todayDhaka = getDhakaDateString();
    const { startUtc, endUtc } = getDhakaDayRangeUtc(todayDhaka);

    const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

    // Aggregations in parallel for maximum performance
    const [
      totalWorkers,
      activeWorkers,
      todayNews,
      todayVideos,
      totalNews,
      totalVideos,
      totalApprovedNews,
      totalApprovedVideos,
      flaggedNews,
      flaggedVideos,
      revokedNews,
      revokedVideos,
      newspaperBreakdown,
      facebookPageBreakdown,
      recentLogs,
    ] = await Promise.all([
      UserModel.countDocuments({ role: UserRole.WORKER }),
      UserModel.countDocuments({ role: UserRole.WORKER, active: true }),
      NewsSubmissionModel.countDocuments({
        status: { $in: activeStatuses },
        submittedAt: { $gte: startUtc, $lte: endUtc },
      }),
      VideoSubmissionModel.countDocuments({
        status: { $in: activeStatuses },
        submittedAt: { $gte: startUtc, $lte: endUtc },
      }),
      NewsSubmissionModel.countDocuments({ status: { $in: activeStatuses } }),
      VideoSubmissionModel.countDocuments({ status: { $in: activeStatuses } }),
      NewsSubmissionModel.countDocuments({ status: SubmissionStatus.AUTO_APPROVED }),
      VideoSubmissionModel.countDocuments({ status: SubmissionStatus.AUTO_APPROVED }),
      NewsSubmissionModel.countDocuments({ status: SubmissionStatus.FLAGGED }),
      VideoSubmissionModel.countDocuments({ status: SubmissionStatus.FLAGGED }),
      NewsSubmissionModel.countDocuments({ status: SubmissionStatus.REVOKED }),
      VideoSubmissionModel.countDocuments({ status: SubmissionStatus.REVOKED }),
      NewsSubmissionModel.aggregate([
        { $match: { status: { $in: activeStatuses } } },
        { $group: { _id: '$newspaperId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: 'newspapers',
            localField: '_id',
            foreignField: '_id',
            as: 'newspaper',
          },
        },
        { $unwind: '$newspaper' },
      ]),
      VideoSubmissionModel.aggregate([
        { $match: { status: { $in: activeStatuses } } },
        { $group: { _id: '$facebookPageId', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
        {
          $lookup: {
            from: 'facebookpages',
            localField: '_id',
            foreignField: '_id',
            as: 'page',
          },
        },
        { $unwind: '$page' },
      ]),
      ActivityLogModel.find().sort({ createdAt: -1 }).limit(10),
    ]);

    const [topPerformers, dailyWorkersProgress, overviewAnalytics, targetMissOverview] = await Promise.all([
      getTopPerformers(),
      getDailyWorkersProgress(),
      buildOverviewAnalytics(),
      getAdminTargetMissOverview(),
    ]);
    const workerPerformanceOverview = topPerformers.map((performer) => ({
      workerId: performer.workerId,
      name: performer.name,
      news: performer.newsCount,
      videos: performer.videoCount,
      total: performer.totalWorks,
    }));

    // Calculate real target completion rate capped per worker and category
    const { completionPercentage: targetCompletionRate } = aggregateTargetCompletion(
      dailyWorkersProgress.map((w) => ({
        newsCount: w.todayNewsCount || 0,
        newsTarget: w.todayNewsTarget || 0,
        videoCount: w.todayVideoCount || 0,
        videoTarget: w.todayVideoTarget || 0,
      }))
    );

    const publishingTrend = overviewAnalytics.daily.map(({ name, news, videos }) => ({
      date: name,
      news,
      videos,
    }));

    const totalCalculatedNews = totalNews || 0;
    const newspaperDistribution = newspaperBreakdown.map((item) => ({
      name: item.newspaper.name,
      count: item.count,
      percentage: totalCalculatedNews > 0 ? Math.round((item.count / totalCalculatedNews) * 100) : 0,
    }));

    const totalCalculatedVideos = totalVideos || 0;
    const facebookPageDistribution = facebookPageBreakdown.map((item) => ({
      name: item.page.name,
      count: item.count,
      percentage: totalCalculatedVideos > 0 ? Math.round((item.count / totalCalculatedVideos) * 100) : 0,
    }));

    const recentActivities = recentLogs.map((log) => {
      let type: 'news' | 'video' | 'approval' | 'target' = 'news';
      if (log.action.includes('VIDEO')) type = 'video';
      else if (log.action.includes('TARGET')) type = 'target';
      else if (log.action.includes('APPROVE') || log.action.includes('FLAG') || log.action.includes('REVOKE')) type = 'approval';

      return {
        id: log._id.toString(),
        userName: log.userName || 'System',
        actionText: `${log.userName || 'System'} ${log.action.toLowerCase().replace(/_/g, ' ')}`,
        timeAgo: formatTimeAgo(log.createdAt),
        type,
        timestamp: log.createdAt.toISOString(),
      };
    });

    res.json({
      success: true,
      data: {
        totalWorkers,
        activeWorkers,
        todayNews,
        todayVideos,
        totalNews,
        totalVideos,
        totalApproved: totalApprovedNews + totalApprovedVideos,
        flaggedCount: flaggedNews + flaggedVideos,
        revokedCount: revokedNews + revokedVideos,
        targetCompletionRate,
        publishingTrend,
        overviewAnalytics,
        newspaperDistribution,
        facebookPageDistribution,
        topPerformers,
        workerPerformanceOverview,
        dailyWorkersProgress,
        recentActivities,
        targetMissOverview,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getManagerDashboardStats(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const todayDhaka = getDhakaDateString();
    const { startUtc, endUtc } = getDhakaDayRangeUtc(todayDhaka);
    const activeStatuses = [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED];

    // Determine manager department
    let departmentId = req.user.departmentId;
    let departmentName = 'General Organization';

    if (departmentId) {
      const dept = await DepartmentModel.findById(departmentId);
      if (dept) departmentName = dept.name;
    }

    const workerFilter = departmentId
      ? {
          $or: [
            { departmentId },
            { departmentId: null },
            { departmentId: { $exists: false } },
          ],
        }
      : {};
    const dailyWorkersProgress = await getDailyWorkersProgress(workerFilter);
    const workerIds = dailyWorkersProgress.map((w) => new mongoose.Types.ObjectId(w.workerId));

    const [
      todayNews,
      todayVideos,
      totalNews,
      totalVideos,
      flaggedNews,
      flaggedVideos,
      revokedNews,
      revokedVideos,
      recentNews,
      recentVideos,
    ] = await Promise.all([
      NewsSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: { $in: activeStatuses },
        submittedAt: { $gte: startUtc, $lte: endUtc },
      }),
      VideoSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: { $in: activeStatuses },
        submittedAt: { $gte: startUtc, $lte: endUtc },
      }),
      NewsSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: { $in: activeStatuses },
      }),
      VideoSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: { $in: activeStatuses },
      }),
      NewsSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: SubmissionStatus.FLAGGED,
      }),
      VideoSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: SubmissionStatus.FLAGGED,
      }),
      NewsSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: SubmissionStatus.REVOKED,
      }),
      VideoSubmissionModel.countDocuments({
        workerId: { $in: workerIds },
        status: SubmissionStatus.REVOKED,
      }),
      NewsSubmissionModel.find({ workerId: { $in: workerIds } })
        .populate('workerId', 'name avatarUrl')
        .populate('newspaperId', 'name')
        .sort({ submittedAt: -1 })
        .limit(6),
      VideoSubmissionModel.find({ workerId: { $in: workerIds } })
        .populate('workerId', 'name avatarUrl')
        .populate('facebookPageId', 'name')
        .sort({ submittedAt: -1 })
        .limit(6),
    ]);

    const flaggedCount = flaggedNews + flaggedVideos;
    const revokedCount = revokedNews + revokedVideos;

    const { completionPercentage: targetCompletionRate } = aggregateTargetCompletion(
      dailyWorkersProgress.map((w) => ({
        newsCount: w.todayNewsCount || 0,
        newsTarget: w.todayNewsTarget || 0,
        videoCount: w.todayVideoCount || 0,
        videoTarget: w.todayVideoTarget || 0,
      }))
    );

    const [overviewAnalytics, targetMissOverview] = await Promise.all([
      buildOverviewAnalytics(workerIds),
      getAdminTargetMissOverview(workerIds),
    ]);

    const recentSubmissions = [...recentNews, ...recentVideos].sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
    );

    res.json({
      success: true,
      data: {
        departmentName,
        departmentId,
        totalWorkers: dailyWorkersProgress.length,
        todayNews,
        todayVideos,
        totalNews,
        totalVideos,
        totalApproved: todayNews + todayVideos,
        flaggedCount,
        revokedCount,
        targetCompletionRate,
        overviewAnalytics,
        dailyWorkersProgress,
        recentSubmissions,
        targetMissOverview,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getDashboardStats(req: AuthRequest, res: Response): Promise<void> {
  if (req.user?.role === UserRole.SUPER_ADMIN) {
    return getAdminDashboardStats(req, res);
  } else if (req.user?.role === UserRole.MANAGER) {
    return getManagerDashboardStats(req, res);
  } else {
    return getWorkerDashboardStats(req, res);
  }
}

export async function getWorkerDashboardStats(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const workerId = req.user._id.toString();
    const progress = await getWorkerTargetProgress(workerId);

    const [totalNewsSubmitted, totalVideosSubmitted, flaggedNews, flaggedVideos, revokedNews, revokedVideos, overviewAnalytics, topPerformers] =
      await Promise.all([
        NewsSubmissionModel.countDocuments({ workerId: req.user._id }),
        VideoSubmissionModel.countDocuments({ workerId: req.user._id }),
        NewsSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.FLAGGED }),
        VideoSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.FLAGGED }),
        NewsSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.REVOKED }),
        VideoSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.REVOKED }),
        buildOverviewAnalytics([req.user._id]),
        getTopPerformers(),
      ]);

    const recentNews = await NewsSubmissionModel.find({ workerId: req.user._id })
      .populate('newspaperId', 'name')
      .sort({ submittedAt: -1 })
      .limit(5);

    const recentVideos = await VideoSubmissionModel.find({ workerId: req.user._id })
      .populate('facebookPageId', 'name')
      .sort({ submittedAt: -1 })
      .limit(5);

    const workerCompletion = calculateTargetCompletion({
      newsCount: progress.newsCount,
      newsTarget: progress.newsTarget,
      videoCount: progress.videoCount,
      videoTarget: progress.videoTarget,
    });
    const targetCompletionRate = workerCompletion.completionPercentage;

    res.json({
      success: true,
      data: {
        todayNewsCount: progress.newsCount,
        todayNewsTarget: progress.newsTarget,
        newsCompletionPercentage: progress.newsCompletionPercentage,
        remainingNews: progress.remainingNews,
        todayVideoCount: progress.videoCount,
        todayVideoTarget: progress.videoTarget,
        videoCompletionPercentage: progress.videoCompletionPercentage,
        remainingVideos: progress.remainingVideos,
        targetCompletionRate,
        totalNewsSubmitted,
        totalVideosSubmitted,
        flaggedCount: flaggedNews + flaggedVideos,
        revokedCount: revokedNews + revokedVideos,
        topPerformers,
        overviewAnalytics,
        recentSubmissions: [...recentNews, ...recentVideos].sort(
          (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
        ),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
