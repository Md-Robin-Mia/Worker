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
  parseDateTimeInBangladesh,
} from '@newswork/shared';
import mongoose from 'mongoose';
import { extractPageTitle, isFacebookVideoUrl } from '../utils/url-metadata';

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
    const { workerId, newspaperId, status, category, search, page = '1', limit = '10' } = req.query;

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

    if (category && typeof category === 'string' && category.trim()) {
      query.category = category.trim();
    }

    if (search) {
      query.title = { $regex: search, $options: 'i' };
    }

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 10));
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
    const { workerId, facebookPageId, status, category, search, page = '1', limit = '10' } = req.query;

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

    if (category && typeof category === 'string' && category.trim()) {
      query.category = category.trim();
    }

    if (search) {
      query.title = { $regex: search, $options: 'i' };
    }

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 10));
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

async function fetchHtml(url: URL): Promise<string> {
  const response = await fetch(url.href, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9,bn;q=0.8',
    },
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) return '';
  const contentType = response.headers.get('content-type') || '';
  if (contentType && !/text\/html|application\/xhtml\+xml/i.test(contentType)) return '';
  return response.text();
}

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
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      res.status(400).json({ success: false, message: 'Only HTTP and HTTPS URLs are supported' });
      return;
    }

    let html = '';
    let publishedAt = new Date().toISOString();

    try {
      html = await fetchHtml(parsedUrl);
    } catch {
      // The title remains unavailable when the source cannot be reached.
    }

    let title = extractPageTitle(html, parsedUrl.hostname);
    if (!title && isFacebookVideoUrl(parsedUrl)) {
      try {
        const embedUrl = new URL('https://www.facebook.com/plugins/video.php');
        embedUrl.searchParams.set('href', parsedUrl.href);
        embedUrl.searchParams.set('show_text', 'true');
        title = extractPageTitle(await fetchHtml(embedUrl), 'www.facebook.com');
      } catch {
        // Facebook may not expose metadata for private or login-restricted videos.
      }
    }

    const dateMatch = html.match(/<meta\s+property=["']article:published_time["']\s+content=["'](.*?)["']/i) ||
      html.match(/<meta\s+content=["'](.*?)["']\s+property=["']article:published_time["']/i) ||
      html.match(/<meta\s+name=["']pubdate["']\s+content=["'](.*?)["']/i) ||
      html.match(/<time\s+[^>]*datetime=["'](.*?)["']/i);
    if (dateMatch && dateMatch[1]) {
      const date = parseDateTimeInBangladesh(dateMatch[1]);
      if (date) publishedAt = date.toISOString();
    }

    res.json({
      success: true,
      data: {
        title: title || '',
        publishedAt,
        uploadedAt: publishedAt,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
