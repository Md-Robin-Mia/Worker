import { ActivityLogModel } from '../models/ActivityLog';
import { ActivityAction, UserRole } from '@newswork/shared';
import mongoose from 'mongoose';

export interface LogActivityParams {
  userId: string | mongoose.Types.ObjectId;
  userName?: string;
  userRole?: UserRole;
  action: ActivityAction;
  recordId?: string;
  recordType?: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
}

export async function logActivity(params: LogActivityParams): Promise<void> {
  try {
    await ActivityLogModel.create({
      userId: new mongoose.Types.ObjectId(params.userId.toString()),
      userName: params.userName,
      userRole: params.userRole,
      action: params.action,
      recordId: params.recordId,
      recordType: params.recordType,
      metadata: params.metadata || {},
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });
  } catch (err: any) {
    console.error('[ActivityLog] Failed to record activity log:', err.message);
  }
}
