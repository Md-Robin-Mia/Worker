import mongoose, { Schema, Document } from 'mongoose';

export interface IFacebookPageDocument extends Document {
  name: string;
  pageUrl: string;
  category: string;
  logoUrl?: string;
  active: boolean;
  totalVideosCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const FacebookPageSchema = new Schema<IFacebookPageDocument>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    pageUrl: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    logoUrl: { type: String, trim: true },
    active: { type: Boolean, default: true, index: true },
    totalVideosCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const FacebookPageModel =
  mongoose.models.FacebookPage || mongoose.model<IFacebookPageDocument>('FacebookPage', FacebookPageSchema);
