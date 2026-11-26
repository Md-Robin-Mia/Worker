import mongoose, { Schema, Document } from 'mongoose';
import { SubmissionStatus } from '@newswork/shared';

export interface INewsSubmissionDocument extends Document {
  workerId: mongoose.Types.ObjectId;
  newspaperId: mongoose.Types.ObjectId;
  title: string;
  newsUrl: string;
  normalizedUrl: string;
  category: string;
  publishedAt: Date;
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

const NewsSubmissionSchema = new Schema<INewsSubmissionDocument>(
  {
    workerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    newspaperId: { type: Schema.Types.ObjectId, ref: 'Newspaper', required: true, index: true },
    title: { type: String, required: true, trim: true },
    newsUrl: { type: String, required: true, trim: true },
    normalizedUrl: { type: String, required: true, trim: true, index: true, unique: true },
    category: { type: String, required: true, trim: true, index: true },
    publishedAt: { type: Date, required: true },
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
NewsSubmissionSchema.index({ workerId: 1, submittedAt: -1 });
NewsSubmissionSchema.index({ status: 1, submittedAt: -1 });

export const NewsSubmissionModel =
  mongoose.models.NewsSubmission ||
  mongoose.model<INewsSubmissionDocument>('NewsSubmission', NewsSubmissionSchema);
