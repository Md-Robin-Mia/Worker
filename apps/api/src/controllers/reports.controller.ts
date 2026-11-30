import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { UserModel } from '../models/User';
import { DepartmentModel } from '../models/Department';
import { NewspaperModel } from '../models/Newspaper';
import { FacebookPageModel } from '../models/FacebookPage';
import { SubmissionStatus, UserRole } from '@newswork/shared';
import mongoose from 'mongoose';
import {
  getDailyTargetStatus,
  getDailyWorkersProgress,
  getDhakaDateString,
} from '../services/target.service';

function isValidReportDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
}

export async function getDailyPerformance(req: AuthRequest, res: Response): Promise<void> {
  try {
    const requestedDate = req.query.date;
    if (requestedDate !== undefined && (typeof requestedDate !== 'string' || !isValidReportDate(requestedDate))) {
      res.status(400).json({ success: false, message: 'Date must be a valid YYYY-MM-DD value.' });
      return;
    }

    const date = typeof requestedDate === 'string' ? requestedDate : getDhakaDateString();
    const dailyProgress = await getDailyWorkersProgress({}, date, false);
    const workers = dailyProgress.map((worker) => ({
      ...getDailyTargetStatus(
        worker.todayNewsCount,
        worker.todayNewsTarget,
        worker.todayVideoCount,
        worker.todayVideoTarget
      ),
      workerId: worker.workerId,
      name: worker.name,
      email: worker.email,
      avatarUrl: worker.avatarUrl,
      departmentName: worker.departmentName,
      newsCount: worker.todayNewsCount,
      newsTarget: worker.todayNewsTarget,
      videoCount: worker.todayVideoCount,
      videoTarget: worker.todayVideoTarget,
    }));

    res.json({ success: true, data: { date, workers } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getReports(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { type = 'organization', startDate, endDate, workerId, departmentId } = req.query;

    const dateFilter: any = {};
    if (startDate) dateFilter.$gte = new Date(startDate as string);
    if (endDate) dateFilter.$lte = new Date(endDate as string);

    const submissionMatch: any = {
      status: { $in: [SubmissionStatus.AUTO_APPROVED, SubmissionStatus.FLAGGED] },
    };

    if (startDate || endDate) {
      submissionMatch.submittedAt = dateFilter;
    }

    if (workerId) {
      submissionMatch.workerId = new mongoose.Types.ObjectId(workerId as string);
    }

    const [newsSummary, videoSummary, revokedNews, revokedVideos] = await Promise.all([
      NewsSubmissionModel.aggregate([
        { $match: submissionMatch },
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
          },
        },
      ]),
      VideoSubmissionModel.aggregate([
        { $match: submissionMatch },
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
          },
        },
      ]),
      NewsSubmissionModel.countDocuments({ status: SubmissionStatus.REVOKED }),
      VideoSubmissionModel.countDocuments({ status: SubmissionStatus.REVOKED }),
    ]);

    const totalNews = newsSummary.reduce((acc, curr) => acc + curr.count, 0);
    const totalVideos = videoSummary.reduce((acc, curr) => acc + curr.count, 0);

    res.json({
      success: true,
      data: {
        summary: {
          totalWorks: totalNews + totalVideos,
          totalNews,
          totalVideos,
          revokedCount: revokedNews + revokedVideos,
        },
        newsByCategory: newsSummary,
        videosByCategory: videoSummary,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function exportReportCSV(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { format = 'csv' } = req.query;

    const [news, videos] = await Promise.all([
      NewsSubmissionModel.find()
        .populate('workerId', 'name email')
        .populate('newspaperId', 'name')
        .sort({ submittedAt: -1 })
        .limit(1000),
      VideoSubmissionModel.find()
        .populate('workerId', 'name email')
        .populate('facebookPageId', 'name')
        .sort({ submittedAt: -1 })
        .limit(1000),
    ]);

    let csvContent = 'Type,Title,Platform/Outlet,Worker,Status,Submitted At,URL\n';

    news.forEach((n: any) => {
      csvContent += `"News","${n.title.replace(/"/g, '""')}","${n.newspaperId?.name || ''}","${n.workerId?.name || ''}","${n.status}","${n.submittedAt.toISOString()}","${n.newsUrl}"\n`;
    });

    videos.forEach((v: any) => {
      csvContent += `"Video","${v.title.replace(/"/g, '""')}","${v.facebookPageId?.name || ''}","${v.workerId?.name || ''}","${v.status}","${v.submittedAt.toISOString()}","${v.videoUrl}"\n`;
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="newswork-report.csv"');
    res.send(csvContent);
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
