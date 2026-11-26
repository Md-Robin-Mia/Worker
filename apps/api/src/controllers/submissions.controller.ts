import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { NewspaperModel } from '../models/Newspaper';
import { FacebookPageModel } from '../models/FacebookPage';
import { UserModel } from '../models/User';
import { logActivity } from '../services/activity.service';
import { sendNotification, notifySuperAdminsAndManagers } from '../services/notification.service';
import {
  SubmissionStatus,
  ActivityAction,
  NotificationType,
  UserRole,
  normalizeUrl,
} from '@newswork/shared';
import mongoose from 'mongoose';

// ------------------- NEWS SUBMISSIONS -------------------

export async function submitNews(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (req.user.role !== UserRole.WORKER) {
      res.status(403).json({
        success: false,
        message: 'Only workers are permitted to submit news articles. Admins and managers cannot submit personal news.',
      });
      return;
    }

    const { newspaperId, title, newsUrl, category, publishedAt, screenshotUrl, notes } = req.body;
    const normalizedUrl = normalizeUrl(newsUrl);

    // Duplicate URL detection
    const existing = await NewsSubmissionModel.findOne({ normalizedUrl });
    if (existing) {
      res.status(400).json({
        success: false,
        message: 'Duplicate news submission detected: this article has already been submitted.',
      });
      return;
    }

    // Verify newspaper is active
    const newspaper = await NewspaperModel.findById(newspaperId);
    if (!newspaper || !newspaper.active) {
      res.status(400).json({ success: false, message: 'Selected newspaper is inactive or does not exist.' });
      return;
    }

    // Instant approval: default to AUTO_APPROVED
    const submission = await NewsSubmissionModel.create({
      workerId: req.user._id,
      newspaperId: newspaper._id,
      title,
      newsUrl,
      normalizedUrl,
      category,
      publishedAt: new Date(publishedAt),
      screenshotUrl,
      notes,
      status: SubmissionStatus.AUTO_APPROVED,
      submittedAt: new Date(),
      reviewHistory: [
        {
          status: SubmissionStatus.AUTO_APPROVED,
          changedBy: req.user._id,
          reason: 'System automatic instant approval upon valid submission',
          timestamp: new Date(),
        },
      ],
    });

    // Increment newspaper stats
    await NewspaperModel.findByIdAndUpdate(newspaperId, { $inc: { totalNewsCount: 1 } });

    // Activity log
    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.SUBMIT_NEWS,
      recordId: submission._id.toString(),
      recordType: 'NewsSubmission',
      metadata: { title, newsUrl, newspaper: newspaper.name },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    // Broadcast notification to super admins & managers
    await notifySuperAdminsAndManagers({
      title: 'New News Published',
      message: `${req.user.name} submitted news: "${title}" (${newspaper.name})`,
      type: NotificationType.NEWS_SUBMITTED,
      link: `/submissions/news`,
      departmentId: req.user.departmentId,
    });

    res.status(201).json({
      success: true,
      message: 'News submitted and automatically approved successfully.',
      data: submission,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

// ------------------- VIDEO SUBMISSIONS -------------------

export async function submitVideo(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (req.user.role !== UserRole.WORKER) {
      res.status(403).json({
        success: false,
        message: 'Only workers are permitted to submit videos. Admins and managers cannot submit personal videos.',
      });
      return;
    }

    const { facebookPageId, title, videoUrl, category, uploadedAt, screenshotUrl, notes } = req.body;
    const normalizedUrl = normalizeUrl(videoUrl);

    // Duplicate URL detection
    const existing = await VideoSubmissionModel.findOne({ normalizedUrl });
    if (existing) {
      res.status(400).json({
        success: false,
        message: 'Duplicate video submission detected: this video URL has already been submitted.',
      });
      return;
    }

    // Verify Facebook Page is active
    const page = await FacebookPageModel.findById(facebookPageId);
    if (!page || !page.active) {
      res.status(400).json({ success: false, message: 'Selected Facebook page is inactive or does not exist.' });
      return;
    }

    // Instant approval: default to AUTO_APPROVED
    const submission = await VideoSubmissionModel.create({
      workerId: req.user._id,
      facebookPageId: page._id,
      title,
      videoUrl,
      normalizedUrl,
      category: category || page.category || 'News & Media',
      uploadedAt: new Date(uploadedAt),
      screenshotUrl,
      notes,
      status: SubmissionStatus.AUTO_APPROVED,
      submittedAt: new Date(),
      reviewHistory: [
        {
          status: SubmissionStatus.AUTO_APPROVED,
          changedBy: req.user._id,
          reason: 'System automatic instant approval upon valid submission',
          timestamp: new Date(),
        },
      ],
    });

    // Increment page stats
    await FacebookPageModel.findByIdAndUpdate(facebookPageId, { $inc: { totalVideosCount: 1 } });

    // Activity log
    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.SUBMIT_VIDEO,
      recordId: submission._id.toString(),
      recordType: 'VideoSubmission',
      metadata: { title, videoUrl, facebookPage: page.name },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    // Broadcast notification
    await notifySuperAdminsAndManagers({
      title: 'New Video Uploaded',
      message: `${req.user.name} uploaded video: "${title}" (${page.name})`,
      type: NotificationType.VIDEO_SUBMITTED,
      link: `/submissions/videos`,
      departmentId: req.user.departmentId,
    });

    res.status(201).json({
      success: true,
      message: 'Video submitted and automatically approved successfully.',
      data: submission,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

// ------------------- QUERY SUBMISSIONS -------------------

export async function getNewsSubmissions(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { workerId, newspaperId, status, search, page = '1', limit = '20' } = req.query;

    const query: any = {};

    // Worker isolation: workers can only see their own submissions
    if (req.user?.role === UserRole.WORKER) {
      query.workerId = req.user._id;
    } else if (workerId) {
      query.workerId = new mongoose.Types.ObjectId(workerId as string);
    }

    if (newspaperId) {
      query.newspaperId = new mongoose.Types.ObjectId(newspaperId as string);
    }

    if (status && Object.values(SubmissionStatus).includes(status as SubmissionStatus)) {
      query.status = status;
    }

    if (search) {
      query.title = { $regex: search, $options: 'i' };
    }

    const pageNum = parseInt(page as string, 10) || 1;
    const limitNum = parseInt(limit as string, 10) || 20;
    const skip = (pageNum - 1) * limitNum;

    const [total, items] = await Promise.all([
      NewsSubmissionModel.countDocuments(query),
      NewsSubmissionModel.find(query)
        .populate('workerId', 'name email avatarUrl')
        .populate('newspaperId', 'name websiteUrl logoUrl')
        .sort({ submittedAt: -1 })
        .skip(skip)
        .limit(limitNum),
    ]);

    res.json({
      success: true,
      data: {
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
        items,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getVideoSubmissions(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { workerId, facebookPageId, status, search, page = '1', limit = '20' } = req.query;

    const query: any = {};

    // Worker isolation
    if (req.user?.role === UserRole.WORKER) {
      query.workerId = req.user._id;
    } else if (workerId) {
      query.workerId = new mongoose.Types.ObjectId(workerId as string);
    }

    if (facebookPageId) {
      query.facebookPageId = new mongoose.Types.ObjectId(facebookPageId as string);
    }

    if (status && Object.values(SubmissionStatus).includes(status as SubmissionStatus)) {
      query.status = status;
    }

    if (search) {
      query.title = { $regex: search, $options: 'i' };
    }

    const pageNum = parseInt(page as string, 10) || 1;
    const limitNum = parseInt(limit as string, 10) || 20;
    const skip = (pageNum - 1) * limitNum;

    const [total, items] = await Promise.all([
      VideoSubmissionModel.countDocuments(query),
      VideoSubmissionModel.find(query)
        .populate('workerId', 'name email avatarUrl')
        .populate('facebookPageId', 'name pageUrl logoUrl')
        .sort({ submittedAt: -1 })
        .skip(skip)
        .limit(limitNum),
    ]);

    res.json({
      success: true,
      data: {
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
        items,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

// ------------------- FLAGGING & REVOCATION -------------------

export async function flagSubmission(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user || req.user.role === UserRole.WORKER) {
      res.status(403).json({ success: false, message: 'Only Admin or Manager can flag submissions' });
      return;
    }

    const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { reason } = req.body;

    const Model = type === 'news' ? NewsSubmissionModel : VideoSubmissionModel;
    const submission = await Model.findById(id);

    if (!submission) {
      res.status(404).json({ success: false, message: 'Submission not found' });
      return;
    }

    submission.status = SubmissionStatus.FLAGGED;
    submission.flaggedAt = new Date();
    submission.flaggedBy = req.user._id;
    submission.flagReason = reason;
    submission.reviewHistory.push({
      status: SubmissionStatus.FLAGGED,
      changedBy: req.user._id,
      reason,
      timestamp: new Date(),
    });

    await submission.save();

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.FLAG_SUBMISSION,
      recordId: id,
      recordType: type === 'news' ? 'NewsSubmission' : 'VideoSubmission',
      metadata: { reason },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    await sendNotification({
      userId: submission.workerId,
      title: 'Submission Flagged for Review',
      message: `Your submission "${submission.title}" has been flagged: ${reason}`,
      type: NotificationType.SUBMISSION_FLAGGED,
      link: type === 'news' ? '/submissions/news' : '/submissions/videos',
    });

    res.json({
      success: true,
      message: 'Submission flagged successfully. It remains in active statistics pending investigation.',
      data: submission,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function revokeSubmission(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user || req.user.role === UserRole.WORKER) {
      res.status(403).json({ success: false, message: 'Only Admin or Manager can revoke submissions' });
      return;
    }

    const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const { reason } = req.body;

    const Model = type === 'news' ? NewsSubmissionModel : VideoSubmissionModel;
    const submission = await Model.findById(id);

    if (!submission) {
      res.status(404).json({ success: false, message: 'Submission not found' });
      return;
    }

    if (submission.status === SubmissionStatus.REVOKED) {
      res.status(400).json({ success: false, message: 'Submission has already been revoked.' });
      return;
    }

    submission.status = SubmissionStatus.REVOKED;
    submission.revokedAt = new Date();
    submission.revokedBy = req.user._id;
    submission.revocationReason = reason;
    submission.reviewHistory.push({
      status: SubmissionStatus.REVOKED,
      changedBy: req.user._id,
      reason,
      timestamp: new Date(),
    });

    await submission.save();

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.REVOKE_SUBMISSION,
      recordId: id,
      recordType: type === 'news' ? 'NewsSubmission' : 'VideoSubmission',
      metadata: { reason },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    await sendNotification({
      userId: submission.workerId,
      title: 'Submission Revoked',
      message: `Your submission "${submission.title}" was revoked: ${reason}`,
      type: NotificationType.SUBMISSION_REVOKED,
      link: type === 'news' ? '/submissions/news' : '/submissions/videos',
    });

    res.json({
      success: true,
      message: 'Submission revoked. It has been excluded from active productivity and target counts.',
      data: submission,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function unflagSubmission(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user || req.user.role === UserRole.WORKER) {
      res.status(403).json({ success: false, message: 'Only Admin or Manager can approve / unflag submissions' });
      return;
    }

    const type = Array.isArray(req.params.type) ? req.params.type[0] : req.params.type;
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const Model = type === 'news' ? NewsSubmissionModel : VideoSubmissionModel;
    const submission = await Model.findById(id);

    if (!submission) {
      res.status(404).json({ success: false, message: 'Submission not found' });
      return;
    }

    submission.status = SubmissionStatus.AUTO_APPROVED;
    submission.flagReason = undefined;
    submission.reviewHistory.push({
      status: SubmissionStatus.AUTO_APPROVED,
      changedBy: req.user._id,
      reason: 'Flag cleared / approved by reviewer after verification',
      timestamp: new Date(),
    });

    await submission.save();

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.APPROVE_SUBMISSION,
      recordId: id,
      recordType: type === 'news' ? 'NewsSubmission' : 'VideoSubmission',
      metadata: { action: 'unflag' },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      message: 'Submission verified and restored to AUTO_APPROVED status.',
      data: submission,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

// ------------------- URL METADATA EXTRACTION -------------------

export async function extractUrlMetadata(req: AuthRequest, res: Response): Promise<void> {
  try {
    const rawUrl = req.query.url as string;
    if (!rawUrl) {
      res.status(400).json({ success: false, message: 'URL query parameter is required' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ success: false, message: 'Invalid URL provided' });
      return;
    }

    let title = '';
    let publishedAt = new Date().toISOString().slice(0, 16);

    try {
      const response = await fetch(parsedUrl.href, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
        },
        signal: AbortSignal.timeout(5000),
      });

      if (response.ok) {
        const html = await response.text();

        // 1. og:title / twitter:title
        const ogTitleMatch = html.match(/<meta\s+property=["']og:title["']\s+content=["'](.*?)["']/i) ||
                             html.match(/<meta\s+content=["'](.*?)["']\s+property=["']og:title["']/i) ||
                             html.match(/<meta\s+name=["']twitter:title["']\s+content=["'](.*?)["']/i) ||
                             html.match(/<meta\s+content=["'](.*?)["']\s+name=["']twitter:title["']/i);
        if (ogTitleMatch && ogTitleMatch[1]) {
          title = ogTitleMatch[1];
        }

        // 2. <title> tag
        if (!title) {
          const titleTagMatch = html.match(/<title[^>]*>(.*?)<\/title>/i);
          if (titleTagMatch && titleTagMatch[1]) {
            title = titleTagMatch[1];
          }
        }

        // 3. article:published_time or pubdate
        const dateMatch = html.match(/<meta\s+property=["']article:published_time["']\s+content=["'](.*?)["']/i) ||
                          html.match(/<meta\s+content=["'](.*?)["']\s+property=["']article:published_time["']/i) ||
                          html.match(/<meta\s+name=["']pubdate["']\s+content=["'](.*?)["']/i) ||
                          html.match(/<time\s+[^>]*datetime=["'](.*?)["']/i);
        if (dateMatch && dateMatch[1]) {
          const d = new Date(dateMatch[1]);
          if (!isNaN(d.getTime())) {
            publishedAt = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
          }
        }
      }
    } catch {
      // Ignore network timeout or fetch errors, fallback gracefully
    }

    // Decode HTML entities
    if (title) {
      title = title
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#x27;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .trim();
    }

    // Fallbacks if title is empty or generic
    if (!title || title.toLowerCase() === 'facebook' || title.toLowerCase() === 'log in to facebook') {
      const pathname = parsedUrl.pathname.replace(/\/$/, '');
      const segments = pathname.split('/').filter(Boolean);
      const lastSegment = segments[segments.length - 1];

      if (parsedUrl.hostname.includes('facebook.com') || parsedUrl.hostname.includes('fb.watch')) {
        const videoId = parsedUrl.searchParams.get('v') || (lastSegment && /^\d+$/.test(lastSegment) ? lastSegment : '');
        title = videoId ? `Facebook Video #${videoId}` : `Facebook Video broadcast`;
      } else if (lastSegment) {
        const cleanSlug = decodeURIComponent(lastSegment)
          .replace(/[-_]+/g, ' ')
          .replace(/\.(html|php|asp|aspx)$/i, '')
          .trim();
        if (cleanSlug.length > 5) {
          title = cleanSlug.charAt(0).toUpperCase() + cleanSlug.slice(1);
        }
      }
    }

    if (!title) {
      title = `${parsedUrl.hostname} Publication`;
    }

    res.json({
      success: true,
      data: {
        title,
        publishedAt,
        uploadedAt: publishedAt,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
