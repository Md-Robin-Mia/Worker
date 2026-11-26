import { NotificationModel } from '../models/Notification';
import { UserModel } from '../models/User';
import { NotificationType, UserRole } from '@newswork/shared';
import mongoose from 'mongoose';

export interface SendNotificationParams {
  userId: string | mongoose.Types.ObjectId;
  title: string;
  message: string;
  type: NotificationType;
  link?: string;
}

export async function sendNotification(params: SendNotificationParams): Promise<void> {
  try {
    await NotificationModel.create({
      userId: new mongoose.Types.ObjectId(params.userId.toString()),
      title: params.title,
      message: params.message,
      type: params.type,
      link: params.link,
    });
  } catch (err: any) {
    console.error('[Notification] Failed to send notification:', err.message);
  }
}

export async function notifySuperAdminsAndManagers(params: {
  title: string;
  message: string;
  type: NotificationType;
  link?: string;
  departmentId?: string | mongoose.Types.ObjectId | null;
}): Promise<void> {
  try {
    const query: any = {
      $or: [{ role: UserRole.SUPER_ADMIN }],
    };

    if (params.departmentId) {
      query.$or.push({
        role: UserRole.MANAGER,
        departmentId: new mongoose.Types.ObjectId(params.departmentId.toString()),
      });
    }

    const recipients = await UserModel.find(query).select('_id');
    const docs = recipients.map((r) => ({
      userId: r._id,
      title: params.title,
      message: params.message,
      type: params.type,
      link: params.link,
    }));

    if (docs.length > 0) {
      await NotificationModel.insertMany(docs);
    }
  } catch (err: any) {
    console.error('[Notification] Failed to broadcast notification:', err.message);
  }
}
