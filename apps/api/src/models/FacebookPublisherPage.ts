import mongoose, { Schema, Document } from 'mongoose';
import type { FacebookWatermarkPosition } from '@newswork/shared';

export interface IFacebookPublisherPageDocument extends Document {
  name: string;
  fbPageId: string;
  pageUrl: string;
  category: string;
  encryptedAccessToken: string;
  tokenHint: string;
  defaultStatus: 'publish' | 'draft';
  linkedFacebookPageId?: mongoose.Types.ObjectId | null;
  watermarkLogoDataUrl?: string | null;
  watermarkPosition: FacebookWatermarkPosition;
  watermarkScalePct: number;
  watermarkOpacity: number;
  active: boolean;
  lastCheckedAt?: Date | null;
  lastStatus: 'connected' | 'error' | 'untested';
  lastError?: string | null;
  followerCount?: number | null;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const FacebookPublisherPageSchema = new Schema<IFacebookPublisherPageDocument>(
  {
    name: { type: String, required: true, trim: true },
    fbPageId: { type: String, required: true, trim: true, unique: true, index: true },
    pageUrl: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true, default: 'National' },
    encryptedAccessToken: { type: String, required: true, select: false },
    tokenHint: { type: String, required: true, default: '••••••' },
    defaultStatus: { type: String, enum: ['publish', 'draft'], default: 'publish' },
    linkedFacebookPageId: { type: Schema.Types.ObjectId, ref: 'FacebookPage', default: null },
    watermarkLogoDataUrl: { type: String, default: null },
    watermarkPosition: {
      type: String,
      enum: ['top-right', 'top-left', 'bottom-right', 'bottom-left'],
      default: 'top-right',
    },
    watermarkScalePct: { type: Number, default: 14, min: 6, max: 35 },
    watermarkOpacity: { type: Number, default: 92, min: 30, max: 100 },
    active: { type: Boolean, default: true, index: true },
    lastCheckedAt: { type: Date, default: null },
    lastStatus: { type: String, enum: ['connected', 'error', 'untested'], default: 'untested' },
    lastError: { type: String, default: null },
    followerCount: { type: Number, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

export const FacebookPublisherPageModel =
  mongoose.models.FacebookPublisherPage ||
  mongoose.model<IFacebookPublisherPageDocument>(
    'FacebookPublisherPage',
    FacebookPublisherPageSchema,
  );
