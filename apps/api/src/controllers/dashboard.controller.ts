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
} from '../services/target.service';
import { SubmissionStatus, UserRole } from '@newswork/shared';
import mongoose from 'mongoose';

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

    // Top performers (Worker rankings by total approved work)
    const workerRankings = await NewsSubmissionModel.aggregate([
      { $match: { status: { $in: activeStatuses } } },
      { $group: { _id: '$workerId', newsCount: { $sum: 1 } } },
    ]);

    const videoRankings = await VideoSubmissionModel.aggregate([
      { $match: { status: { $in: activeStatuses } } },
      { $group: { _id: '$workerId', videoCount: { $sum: 1 } } },
    ]);

    const workers = await UserModel.find({ role: UserRole.WORKER, active: true }).select('name avatarUrl departmentId');

    const performanceMap = new Map<string, { news: number; videos: number; total: number; name: string; avatarUrl?: string }>();
    workers.forEach((w) => {
      performanceMap.set(w._id.toString(), {
        name: w.name,
        avatarUrl: w.avatarUrl,
        news: 0,
        videos: 0,
        total: 0,
      });
    });

    workerRankings.forEach((r) => {
      const entry = performanceMap.get(r._id.toString());
      if (entry) {
        entry.news = r.newsCount;
        entry.total += r.newsCount;
      }
    });

    videoRankings.forEach((r) => {
      const entry = performanceMap.get(r._id.toString());
      if (entry) {
        entry.videos = r.videoCount;
        entry.total += r.videoCount;
      }
    });

    const sortedPerformers = Array.from(performanceMap.entries())
      .map(([id, data]) => ({
        workerId: id,
        name: data.name,
        avatarUrl: data.avatarUrl,
        totalWorks: data.total,
        newsCount: data.news,
        videoCount: data.videos,
      }))
      .sort((a, b) => b.totalWorks - a.totalWorks);

    // Only show performers who have actually done work, or empty array if no submissions
    const topPerformers = sortedPerformers
      .filter((p) => p.totalWorks > 0)
      .slice(0, 5)
      .map((p, index) => ({
        ...p,
        rank: index + 1,
      }));

    const workerPerformanceOverview = sortedPerformers
      .filter((p) => p.totalWorks > 0)
      .slice(0, 5)
      .map((p) => ({
        workerId: p.workerId,
        name: p.name,
        news: p.newsCount,
        videos: p.videoCount,
        total: p.totalWorks,
      }));

    const dailyWorkersProgress = await getDailyWorkersProgress();

    // Calculate real target completion rate based on real daily targets
    let totalAssignedTargets = 0;
    let totalCompletedToday = 0;
    dailyWorkersProgress.forEach((w) => {
      totalAssignedTargets += (w.todayNewsTarget || 0) + (w.todayVideoTarget || 0);
      totalCompletedToday += (w.todayNewsCount || 0) + (w.todayVideoCount || 0);
    });
    const targetCompletionRate =
      totalAssignedTargets > 0
        ? Math.min(100, Math.round((totalCompletedToday / totalAssignedTargets) * 100))
        : 0;

    // Real dynamic publishing trend for the past 7 days from actual database submissions
    const trendDays: Array<{ date: string; key: string; news: number; videos: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }); // "YYYY-MM-DD"
      const dateLabel = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Dhaka' });
      trendDays.push({ date: dateLabel, key, news: 0, videos: 0 });
    }

    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const [newsByDay, videosByDay] = await Promise.all([
      NewsSubmissionModel.aggregate([
        {
          $match: {
            status: { $in: activeStatuses },
            submittedAt: { $gte: sevenDaysAgo },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$submittedAt', timezone: '+06:00' },
            },
            count: { $sum: 1 },
          },
        },
      ]),
      VideoSubmissionModel.aggregate([
        {
          $match: {
            status: { $in: activeStatuses },
            submittedAt: { $gte: sevenDaysAgo },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$submittedAt', timezone: '+06:00' },
            },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const newsDayMap = new Map<string, number>();
    newsByDay.forEach((n) => newsDayMap.set(n._id, n.count));

    const videoDayMap = new Map<string, number>();
    videosByDay.forEach((v) => videoDayMap.set(v._id, v.count));

    const publishingTrend = trendDays.map((t) => ({
      date: t.date,
      news: newsDayMap.get(t.key) || 0,
      videos: videoDayMap.get(t.key) || 0,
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
        timeAgo: 'Just now',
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
        newspaperDistribution,
        facebookPageDistribution,
        topPerformers,
        workerPerformanceOverview,
        dailyWorkersProgress,
        recentActivities,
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

    const totalTodayWork = todayNews + todayVideos;
    const totalTodayTargets = dailyWorkersProgress.reduce(
      (sum, w) => sum + w.todayNewsTarget + w.todayVideoTarget,
      0
    );
    const targetCompletionRate =
      totalTodayTargets > 0
        ? Math.min(100, Math.round((totalTodayWork / totalTodayTargets) * 100))
        : 100;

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
        dailyWorkersProgress,
        recentSubmissions,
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

    const [totalNewsSubmitted, totalVideosSubmitted, flaggedNews, flaggedVideos, revokedNews, revokedVideos] =
      await Promise.all([
        NewsSubmissionModel.countDocuments({ workerId: req.user._id }),
        VideoSubmissionModel.countDocuments({ workerId: req.user._id }),
        NewsSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.FLAGGED }),
        VideoSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.FLAGGED }),
        NewsSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.REVOKED }),
        VideoSubmissionModel.countDocuments({ workerId: req.user._id, status: SubmissionStatus.REVOKED }),
      ]);

    const recentNews = await NewsSubmissionModel.find({ workerId: req.user._id })
      .populate('newspaperId', 'name')
      .sort({ submittedAt: -1 })
      .limit(5);

    const recentVideos = await VideoSubmissionModel.find({ workerId: req.user._id })
      .populate('facebookPageId', 'name')
      .sort({ submittedAt: -1 })
      .limit(5);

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
        totalNewsSubmitted,
        totalVideosSubmitted,
        flaggedCount: flaggedNews + flaggedVideos,
        revokedCount: revokedNews + revokedVideos,
        recentSubmissions: [...recentNews, ...recentVideos].sort(
          (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
        ),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
