import mongoose, { Schema, Document } from 'mongoose';
import type { IFacebookVideoPublishResult } from '@newswork/shared';

export interface IFacebookVideoBroadcastDocument extends Document {
  title: string;
  description: string;
  category: string;
  videoSourceType: 'url' | 'upload' | 'per-page';
  videoUrl?: string | null;
  videoFileName?: string | null;
  thumbnailUrl?: string | null;
  applyPageWatermarks?: boolean;
  status: 'publish' | 'draft';
  autoSubmit: boolean;
  authorId: mongoose.Types.ObjectId;
  authorName: string;
  creditWorkerId?: mongoose.Types.ObjectId | null;
  creditWorkerName?: string | null;
  totalPages: number;
  publishedCount: number;
  submittedCount: number;
  failedCount: number;
  idempotencyKey?: string | null;
  lastEditedByName?: string | null;
  editCount?: number;
  results: IFacebookVideoPublishResult[];
  createdAt: Date;
  updatedAt: Date;
}

const FacebookVideoPublishResultSchema = new Schema<IFacebookVideoPublishResult>(
  {
    pageConfigId: { type: String, required: true },
    pageName: { type: String, required: true },
    fbPageId: { type: String, required: true },
    pageUrl: { type: String, required: true },
    publishSuccess: { type: Boolean, required: true },
    fbVideoId: { type: String, default: null },
    publishedUrl: { type: String, default: null },
    fbStatus: { type: String, default: null },
    publishError: { type: String, default: null },
    logoApplied: { type: Boolean, default: false },
    usedCustomPageVideo: { type: Boolean, default: false },
    autoSubmitAttempted: { type: Boolean, required: true, default: false },
    submitSuccess: { type: Boolean, required: true, default: false },
    submissionId: { type: String, default: null },
    linkedFacebookPageId: { type: String, default: null },
    submitMessage: { type: String, default: null },
  },
  { _id: false },
);

const FacebookVideoBroadcastSchema = new Schema<IFacebookVideoBroadcastDocument>(
  {
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    category: { type: String, required: true, trim: true },
    videoSourceType: { type: String, enum: ['url', 'upload', 'per-page'], default: 'url' },
    videoUrl: { type: String, default: null },
    videoFileName: { type: String, default: null },
    thumbnailUrl: { type: String, default: null },
    applyPageWatermarks: { type: Boolean, default: true },
    status: { type: String, enum: ['publish', 'draft'], default: 'publish' },
    autoSubmit: { type: Boolean, default: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    authorName: { type: String, required: true },
    creditWorkerId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    creditWorkerName: { type: String, default: null },
    totalPages: { type: Number, required: true, default: 0 },
    publishedCount: { type: Number, required: true, default: 0 },
    submittedCount: { type: Number, required: true, default: 0 },
    failedCount: { type: Number, required: true, default: 0 },
    idempotencyKey: { type: String, default: null, index: true },
    lastEditedByName: { type: String, default: null },
    editCount: { type: Number, default: 0 },
    results: { type: [FacebookVideoPublishResultSchema], default: [] },
  },
  { timestamps: true },
);

FacebookVideoBroadcastSchema.index({ createdAt: -1 });

export const FacebookVideoBroadcastModel =
  mongoose.models.FacebookVideoBroadcast ||
  mongoose.model<IFacebookVideoBroadcastDocument>(
    'FacebookVideoBroadcast',
    FacebookVideoBroadcastSchema,
  );
