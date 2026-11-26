import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { FacebookPageModel } from '../models/FacebookPage';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { logActivity } from '../services/activity.service';
import { ActivityAction, SubmissionStatus } from '@newswork/shared';

export async function getFacebookPages(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { activeOnly } = req.query;
    const query: any = {};
    if (activeOnly === 'true') {
      query.active = true;
    }

    const pages = await FacebookPageModel.find(query).sort({ totalVideosCount: -1, name: 1 });
    res.json({ success: true, data: pages });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function createFacebookPage(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { name, pageUrl, category, logoUrl, active } = req.body;

    const existing = await FacebookPageModel.findOne({ name: name.trim() });
    if (existing) {
      res.status(400).json({ success: false, message: 'Facebook page with this name already exists' });
      return;
    }

    const page = await FacebookPageModel.create({
      name: name.trim(),
      pageUrl: pageUrl.trim(),
      category: category.trim(),
      logoUrl: logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=1877F2&color=fff`,
      active: active !== undefined ? active : true,
    });

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.CREATE_FACEBOOK_PAGE,
        recordId: page._id.toString(),
        recordType: 'FacebookPage',
        metadata: { name: page.name, pageUrl: page.pageUrl },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.status(201).json({
      success: true,
      message: 'Facebook page added successfully',
      data: page,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateFacebookPage(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { name, pageUrl, category, logoUrl, active } = req.body;

    const page = await FacebookPageModel.findById(id);
    if (!page) {
      res.status(404).json({ success: false, message: 'Facebook page not found' });
      return;
    }

    if (name) page.name = name.trim();
    if (pageUrl) page.pageUrl = pageUrl.trim();
    if (category) page.category = category.trim();
    if (logoUrl !== undefined) page.logoUrl = logoUrl;
    if (active !== undefined) page.active = active;

    await page.save();

    res.json({
      success: true,
      message: 'Facebook page updated successfully',
      data: page,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function deleteFacebookPage(req: AuthRequest, res: Response): Promise<void> {
  try {
    const pageId = String(req.params.id);
    const page = await FacebookPageModel.findByIdAndDelete(pageId);
    if (!page) {
      res.status(404).json({ success: false, message: 'Facebook page not found' });
      return;
    }

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.DELETE_FACEBOOK_PAGE,
        recordId: pageId,
        recordType: 'FacebookPage',
        metadata: { name: page.name },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.json({ success: true, message: 'Facebook page deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
