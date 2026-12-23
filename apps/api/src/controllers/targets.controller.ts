import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { DailyTargetModel } from '../models/DailyTarget';
import { UserModel } from '../models/User';
import { logActivity } from '../services/activity.service';
import { sendNotification } from '../services/notification.service';
import { getDhakaDateString, getWorkerTargetProgress } from '../services/target.service';
import {
  acknowledgeTargetMissPoster,
  getAdminTargetMissOverview,
  getWorkerActiveThreeDayMissPoster,
} from '../services/target-miss-alert.service';
import { ActivityAction, NotificationType, UserRole, isWorkerOffDay } from '@newswork/shared';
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

    if (
      isWorkerOffDay(worker.offDays, targetDate) &&
      (Number(newsTarget) > 0 || Number(videoTarget) > 0)
    ) {
      res.status(400).json({
        success: false,
        message: `Cannot assign a daily target to ${worker.name} on ${targetDate} because it is marked as an offday.`,
      });
      return;
    }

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

export async function getCurrentWorkerMissPoster(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (req.user.role !== UserRole.WORKER) {
      res.json({ success: true, data: null });
      return;
    }

    const poster = await getWorkerActiveThreeDayMissPoster(req.user._id.toString());
    res.json({ success: true, data: poster });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function acknowledgeCurrentWorkerMissPoster(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const rawAlertId = req.params.alertId;
    const alertId = Array.isArray(rawAlertId) ? rawAlertId[0] : rawAlertId;
    if (!alertId || !mongoose.Types.ObjectId.isValid(alertId)) {
      res.status(400).json({ success: false, message: 'Invalid alert ID' });
      return;
    }

    const result = await acknowledgeTargetMissPoster(req.user._id.toString(), alertId);
    if (!result) {
      res.status(404).json({ success: false, message: 'Target notice not found' });
      return;
    }

    res.json({ success: true, data: result });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function getTargetMissAlertsSummary(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user || req.user.role === UserRole.WORKER) {
      res.status(403).json({ success: false, message: 'Only Admin or Manager can view target miss summaries' });
      return;
    }

    let scopedWorkerIds: mongoose.Types.ObjectId[] | undefined;
    if (req.user.role === UserRole.MANAGER && req.user.departmentId) {
      const deptWorkers = await UserModel.find({
        role: UserRole.WORKER,
        active: true,
        $or: [
          { departmentId: req.user.departmentId },
          { departmentId: null },
          { departmentId: { $exists: false } },
        ],
      }).select('_id');
      scopedWorkerIds = deptWorkers.map((w) => w._id);
    }

    const overview = await getAdminTargetMissOverview(scopedWorkerIds);
    res.json({ success: true, data: overview });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
