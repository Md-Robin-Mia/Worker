import mongoose, { Schema, Document } from 'mongoose';
import type { DailyMissDaySnapshot, MissedTargetCategory } from '@newswork/shared';

export interface ITargetMissAlertDocument extends Document {
  workerId: mongoose.Types.ObjectId;
  workerName: string;
  alertDate: string; // YYYY-MM-DD (Day 4 in Asia/Dhaka)
  missedDays: DailyMissDaySnapshot[];
  missedCategories: MissedTargetCategory[];
  missedNewsDays: number;
  missedVideoDays: number;
  totalNewsShortfall: number;
  totalVideoShortfall: number;
  deliveredAt: Date;
  acknowledgedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const MissedDaySchema = new Schema<DailyMissDaySnapshot>(
  {
    date: { type: String, required: true },
    newsCount: { type: Number, required: true, min: 0 },
    newsTarget: { type: Number, required: true, min: 0 },
    videoCount: { type: Number, required: true, min: 0 },
    videoTarget: { type: Number, required: true, min: 0 },
    missedCategories: {
      type: [String],
      enum: ['news', 'video'],
      default: [],
    },
  },
  { _id: false }
);

const TargetMissAlertSchema = new Schema<ITargetMissAlertDocument>(
  {
    workerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    workerName: { type: String, required: true, trim: true },
    alertDate: { type: String, required: true, index: true },
    missedDays: { type: [MissedDaySchema], default: [] },
    missedCategories: {
      type: [String],
      enum: ['news', 'video'],
      default: [],
    },
    missedNewsDays: { type: Number, required: true, min: 0, default: 0 },
    missedVideoDays: { type: Number, required: true, min: 0, default: 0 },
    totalNewsShortfall: { type: Number, required: true, min: 0, default: 0 },
    totalVideoShortfall: { type: Number, required: true, min: 0, default: 0 },
    deliveredAt: { type: Date, required: true, default: Date.now },
    acknowledgedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Ensure at most one 3-day miss poster alert record per worker per Day-4 date
TargetMissAlertSchema.index({ workerId: 1, alertDate: 1 }, { unique: true });

export const TargetMissAlertModel =
  mongoose.models.TargetMissAlert ||
  mongoose.model<ITargetMissAlertDocument>('TargetMissAlert', TargetMissAlertSchema);
