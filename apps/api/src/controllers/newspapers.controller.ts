import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { NewspaperModel } from '../models/Newspaper';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { logActivity } from '../services/activity.service';
import { ActivityAction, SubmissionStatus } from '@newswork/shared';

export async function getNewspapers(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { activeOnly } = req.query;
    const query: any = {};
    if (activeOnly === 'true') {
      query.active = true;
    }

    const newspapers = await NewspaperModel.find(query).sort({ totalNewsCount: -1, name: 1 });
    res.json({ success: true, data: newspapers });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function createNewspaper(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { name, websiteUrl, logoUrl, active } = req.body;

    const existing = await NewspaperModel.findOne({ name: name.trim() });
    if (existing) {
      res.status(400).json({ success: false, message: 'Newspaper with this name already exists' });
      return;
    }

    const newspaper = await NewspaperModel.create({
      name: name.trim(),
      websiteUrl: websiteUrl.trim(),
      logoUrl: logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=101F40&color=fff`,
      active: active !== undefined ? active : true,
    });

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.CREATE_NEWSPAPER,
        recordId: newspaper._id.toString(),
        recordType: 'Newspaper',
        metadata: { name: newspaper.name, websiteUrl: newspaper.websiteUrl },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.status(201).json({
      success: true,
      message: 'Newspaper added successfully',
      data: newspaper,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function updateNewspaper(req: AuthRequest, res: Response): Promise<void> {
  try {
    const { id } = req.params;
    const { name, websiteUrl, logoUrl, active } = req.body;

    const newspaper = await NewspaperModel.findById(id);
    if (!newspaper) {
      res.status(404).json({ success: false, message: 'Newspaper not found' });
      return;
    }

    if (name) newspaper.name = name.trim();
    if (websiteUrl) newspaper.websiteUrl = websiteUrl.trim();
    if (logoUrl !== undefined) newspaper.logoUrl = logoUrl;
    if (active !== undefined) newspaper.active = active;

    await newspaper.save();

    res.json({
      success: true,
      message: 'Newspaper updated successfully',
      data: newspaper,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function deleteNewspaper(req: AuthRequest, res: Response): Promise<void> {
  try {
    const newspaperId = String(req.params.id);
    const newspaper = await NewspaperModel.findByIdAndDelete(newspaperId);
    if (!newspaper) {
      res.status(404).json({ success: false, message: 'Newspaper not found' });
      return;
    }

    if (req.user) {
      await logActivity({
        userId: req.user._id,
        userName: req.user.name,
        userRole: req.user.role,
        action: ActivityAction.DELETE_NEWSPAPER,
        recordId: newspaperId,
        recordType: 'Newspaper',
        metadata: { name: newspaper.name },
        ipAddress: req.ip,
        userAgent: req.headers['user-agent'],
      });
    }

    res.json({ success: true, message: 'Newspaper deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
