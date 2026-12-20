import mongoose, { Schema, Document } from 'mongoose';
import { IWordPressSitePublishResult } from '@newswork/shared';

export interface IWordPressBroadcastDocument extends Document {
  title: string;
  content?: string;
  category: string;
  tags?: string[];
  featuredImageUrl?: string | null;
  status: 'publish' | 'draft';
  autoSubmit: boolean;
  authorId: mongoose.Types.ObjectId;
  authorName: string;
  creditWorkerId?: mongoose.Types.ObjectId | null;
  creditWorkerName?: string | null;
  totalSites: number;
  publishedCount: number;
  submittedCount: number;
  failedCount: number;
  idempotencyKey?: string | null;
  lastEditedByName?: string | null;
  editCount?: number;
  results: IWordPressSitePublishResult[];
  createdAt: Date;
  updatedAt: Date;
}

const WordPressSitePublishResultSchema = new Schema<IWordPressSitePublishResult>(
  {
    siteId: { type: String, required: true },
    siteName: { type: String, required: true },
    siteUrl: { type: String, required: true },
    publishSuccess: { type: Boolean, required: true },
    wpPostId: { type: Number, default: null },
    publishedUrl: { type: String, default: null },
    wpStatus: { type: String, default: null },
    publishError: { type: String, default: null },
    autoSubmitAttempted: { type: Boolean, required: true, default: false },
    submitSuccess: { type: Boolean, required: true, default: false },
    submissionId: { type: String, default: null },
    newspaperId: { type: String, default: null },
    submitMessage: { type: String, default: null },
  },
  { _id: false }
);

const WordPressBroadcastSchema = new Schema<IWordPressBroadcastDocument>(
  {
    title: { type: String, required: true, trim: true },
    content: { type: String, default: '' },
    category: { type: String, required: true, trim: true },
    tags: { type: [String], default: [] },
    featuredImageUrl: { type: String, default: null },
    status: { type: String, enum: ['publish', 'draft'], default: 'publish' },
    autoSubmit: { type: Boolean, default: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    authorName: { type: String, required: true },
    creditWorkerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    creditWorkerName: { type: String, default: null },
    totalSites: { type: Number, required: true, default: 0 },
    publishedCount: { type: Number, required: true, default: 0 },
    submittedCount: { type: Number, required: true, default: 0 },
    failedCount: { type: Number, required: true, default: 0 },
    idempotencyKey: { type: String, default: null, index: true },
    lastEditedByName: { type: String, default: null },
    editCount: { type: Number, default: 0 },
    results: { type: [WordPressSitePublishResultSchema], default: [] },
  },
  { timestamps: true }
);

WordPressBroadcastSchema.index({ createdAt: -1 });

export const WordPressBroadcastModel =
  mongoose.models.WordPressBroadcast ||
  mongoose.model<IWordPressBroadcastDocument>('WordPressBroadcast', WordPressBroadcastSchema);
