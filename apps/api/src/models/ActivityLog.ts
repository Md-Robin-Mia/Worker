import mongoose, { Schema, Document } from 'mongoose';
import { ActivityAction, UserRole } from '@newswork/shared';

export interface IActivityLogDocument extends Document {
  userId: mongoose.Types.ObjectId;
  userName?: string;
  userRole?: UserRole;
  action: ActivityAction;
  recordId?: string;
  recordType?: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<IActivityLogDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    userName: { type: String, trim: true },
    userRole: { type: String, enum: Object.values(UserRole) },
    action: { type: String, enum: Object.values(ActivityAction), required: true, index: true },
    recordId: { type: String, trim: true },
    recordType: { type: String, trim: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
    ipAddress: { type: String, trim: true },
    userAgent: { type: String, trim: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ActivityLogSchema.index({ createdAt: -1 });

export const ActivityLogModel =
  mongoose.models.ActivityLog ||
  mongoose.model<IActivityLogDocument>('ActivityLog', ActivityLogSchema);
