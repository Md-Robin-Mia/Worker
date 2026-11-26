import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { DailyTargetModel } from '../models/DailyTarget';
import { UserModel } from '../models/User';
import { logActivity } from '../services/activity.service';
import { sendNotification } from '../services/notification.service';
import { getDhakaDateString, getWorkerTargetProgress } from '../services/target.service';
import { ActivityAction, NotificationType, UserRole } from '@newswork/shared';
import mongoose from 'mongoose';

export async function assignDailyTarget(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user || req.user.role === UserRole.WORKER) {
      res.status(403).json({ success: false, message: 'Only Admin or Manager can assign daily targets' });
      return;
    }

    const { workerId, date, newsTarget, videoTarget } = req.body;
    const worker = await UserModel.findById(workerId);

    if (!worker || worker.role !== UserRole.WORKER) {
      res.status(400).json({ success: false, message: 'Invalid worker ID' });
      return;
    }

    const targetDate = date || getDhakaDateString();

    // Upsert target for worker on specified date
    const target = await DailyTargetModel.findOneAndUpdate(
      { workerId: worker._id, date: targetDate },
      {
        newsTarget: Number(newsTarget),
        videoTarget: Number(videoTarget),
        assignedBy: req.user._id,
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    await logActivity({
      userId: req.user._id,
      userName: req.user.name,
      userRole: req.user.role,
      action: ActivityAction.ASSIGN_DAILY_TARGET,
      recordId: target._id.toString(),
      recordType: 'DailyTarget',
      metadata: { workerName: worker.name, date: targetDate, newsTarget, videoTarget },
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });

    await sendNotification({
      userId: worker._id,
      title: 'Daily Target Assigned',
      message: `Your targets for ${targetDate}: News: ${newsTarget}, Videos: ${videoTarget}`,
      type: NotificationType.TARGET_ASSIGNED,
      link: '/dashboard',
    });

    res.json({
      success: true,
      message: `Daily target assigned to ${worker.name} for ${targetDate}`,
      data: target,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getWorkerDailyTargets(req: AuthRequest, res: Response): Promise<void> {
  try {
    const rawWorkerId = req.params.workerId;
    const workerId = Array.isArray(rawWorkerId) ? rawWorkerId[0] : rawWorkerId;
    const targets = await DailyTargetModel.find({ workerId: new mongoose.Types.ObjectId(workerId) })
      .populate('assignedBy', 'name')
      .sort({ date: -1 })
      .limit(30);

    res.json({ success: true, data: targets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getTodayTargetProgress(req: AuthRequest, res: Response): Promise<void> {
  try {
    const workerId = req.user?._id.toString();
    if (!workerId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const date = (req.query.date as string) || getDhakaDateString();
    const progress = await getWorkerTargetProgress(workerId, date);

    res.json({ success: true, data: progress });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
