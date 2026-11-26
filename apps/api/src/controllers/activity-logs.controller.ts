import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { ActivityLogModel } from '../models/ActivityLog';
import { UserRole } from '@newswork/shared';
import mongoose from 'mongoose';

export async function getActivityLogs(req: AuthRequest, res: Response): Promise<void> {
  try {
    // Only Admin & Manager can view full activity logs
    if (req.user?.role === UserRole.WORKER) {
      res.status(403).json({ success: false, message: 'Access denied' });
      return;
    }

    const { action, userId, limit = '50', page = '1' } = req.query;
    const query: any = {};

    if (action) query.action = action;
    if (userId) query.userId = new mongoose.Types.ObjectId(userId as string);

    const pageNum = parseInt(page as string, 10) || 1;
    const limitNum = parseInt(limit as string, 10) || 50;

    const [total, logs] = await Promise.all([
      ActivityLogModel.countDocuments(query),
      ActivityLogModel.find(query)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
    ]);

    res.json({
      success: true,
      data: {
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
        logs,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}
