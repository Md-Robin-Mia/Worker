import mongoose, { Schema, Document } from 'mongoose';

export interface IDailyTargetDocument extends Document {
  workerId: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD (Asia/Dhaka)
  newsTarget: number;
  videoTarget: number;
  assignedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const DailyTargetSchema = new Schema<IDailyTargetDocument>(
  {
    workerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: String, required: true, index: true }, // Format: YYYY-MM-DD
    newsTarget: { type: Number, required: true, min: 0, default: 0 },
    videoTarget: { type: Number, required: true, min: 0, default: 0 },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

// Enforce unique target per worker and date
DailyTargetSchema.index({ workerId: 1, date: 1 }, { unique: true });

export const DailyTargetModel =
  mongoose.models.DailyTarget ||
  mongoose.model<IDailyTargetDocument>('DailyTarget', DailyTargetSchema);
