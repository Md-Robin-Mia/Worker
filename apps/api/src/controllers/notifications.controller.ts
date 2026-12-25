import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { NotificationModel } from '../models/Notification';
import { NotificationType } from '@newswork/shared';
import mongoose from 'mongoose';

export async function getNotifications(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const userObjId = new mongoose.Types.ObjectId(req.user._id.toString());

    const notifications = await NotificationModel.find({ userId: userObjId })
      .sort({ createdAt: -1 })
      .limit(100);

    const unreadCount = await NotificationModel.countDocuments({
      userId: userObjId,
      read: false,
    });

    res.json({
      success: true,
      data: {
        unreadCount,
        notifications,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
}

export async function markNotificationAsRead(req: AuthRequest, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    const userObjId = new mongoose.Types.ObjectId(req.user._id.toString());

    if (id === 'all' || !id) {
      const result = await NotificationModel.updateMany({ userId: userObjId, read: false }, { read: true });
      console.log(`[Notification] Marked all as read for user ${req.user.name}. Count: ${result.modifiedCount}`);
    } else if (mongoose.Types.ObjectId.isValid(id)) {
      await NotificationModel.findOneAndUpdate(
        { _id: new mongoose.Types.ObjectId(id), userId: userObjId },
        { read: true }
      );
      console.log(`[Notification] Marked notification ${id} as read for user ${req.user.name}`);
    }

    const remainingUnread = await NotificationModel.countDocuments({
      userId: userObjId,
      read: false,
    });

    res.json({
      success: true,
      message: 'Notifications updated successfully',
      data: { unreadCount: remainingUnread },
    });
  } catch (error: any) {
    console.error('[Notification] Error in markNotificationAsRead:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
}
