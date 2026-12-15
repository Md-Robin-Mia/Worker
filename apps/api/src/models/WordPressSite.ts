import mongoose, { Schema, Document } from 'mongoose';

export interface IWordPressSiteDocument extends Document {
  name: string;
  siteUrl: string;
  username: string;
  encryptedAppPassword: string;
  passwordHint: string;
  defaultStatus: 'publish' | 'draft';
  linkedNewspaperId?: mongoose.Types.ObjectId | null;
  active: boolean;
  categories: string[];
  lastCheckedAt?: Date | null;
  lastStatus: 'connected' | 'error' | 'untested';
  lastError?: string | null;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const WordPressSiteSchema = new Schema<IWordPressSiteDocument>(
  {
    name: { type: String, required: true, trim: true },
    siteUrl: { type: String, required: true, trim: true, unique: true, index: true },
    username: { type: String, required: true, trim: true },
    encryptedAppPassword: { type: String, required: true, select: false },
    passwordHint: { type: String, required: true, default: '••••' },
    defaultStatus: { type: String, enum: ['publish', 'draft'], default: 'publish' },
    linkedNewspaperId: { type: Schema.Types.ObjectId, ref: 'Newspaper', default: null },
    active: { type: Boolean, default: true, index: true },
    categories: { type: [String], default: [] },
    lastCheckedAt: { type: Date, default: null },
    lastStatus: { type: String, enum: ['connected', 'error', 'untested'], default: 'untested' },
    lastError: { type: String, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

export const WordPressSiteModel =
  mongoose.models.WordPressSite ||
  mongoose.model<IWordPressSiteDocument>('WordPressSite', WordPressSiteSchema);
