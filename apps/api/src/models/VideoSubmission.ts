import mongoose, { Schema, Document } from 'mongoose';
import { SubmissionStatus } from '@newswork/shared';

export interface IVideoSubmissionDocument extends Document {
  workerId: mongoose.Types.ObjectId;
  facebookPageId: mongoose.Types.ObjectId;
  title: string;
  videoUrl: string;
  normalizedUrl: string;
  category: string;
  uploadedAt: Date;
  screenshotUrl?: string;
  notes?: string;
  status: SubmissionStatus;
  submittedAt: Date;
  reviewHistory: Array<{
    status: SubmissionStatus;
    changedBy: mongoose.Types.ObjectId;
    reason?: string;
    timestamp: Date;
  }>;
  flaggedAt?: Date | null;
  flaggedBy?: mongoose.Types.ObjectId | null;
  flagReason?: string | null;
  revokedAt?: Date | null;
  revokedBy?: mongoose.Types.ObjectId | null;
  revocationReason?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const VideoSubmissionSchema = new Schema<IVideoSubmissionDocument>(
  {
    workerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    facebookPageId: { type: Schema.Types.ObjectId, ref: 'FacebookPage', required: true, index: true },
    title: { type: String, required: true, trim: true },
    videoUrl: { type: String, required: true, trim: true },
    normalizedUrl: { type: String, required: true, trim: true, index: true, unique: true },
    category: { type: String, required: true, trim: true, index: true },
    uploadedAt: { type: Date, required: true },
    screenshotUrl: { type: String, trim: true },
    notes: { type: String, trim: true },
    status: {
      type: String,
      enum: Object.values(SubmissionStatus),
      default: SubmissionStatus.AUTO_APPROVED,
      index: true,
    },
    submittedAt: { type: Date, default: Date.now, index: true },
    reviewHistory: [
      {
        status: { type: String, enum: Object.values(SubmissionStatus), required: true },
        changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        reason: { type: String, trim: true },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    flaggedAt: { type: Date, default: null },
    flaggedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    flagReason: { type: String, trim: true, default: null },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    revocationReason: { type: String, trim: true, default: null },
  },
  { timestamps: true }
);

// Compound index for fast worker/date queries
VideoSubmissionSchema.index({ workerId: 1, submittedAt: -1 });
VideoSubmissionSchema.index({ status: 1, submittedAt: -1 });

export const VideoSubmissionModel =
  mongoose.models.VideoSubmission ||
  mongoose.model<IVideoSubmissionDocument>('VideoSubmission', VideoSubmissionSchema);
