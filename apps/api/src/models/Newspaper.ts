import mongoose, { Schema, Document } from 'mongoose';

export interface INewspaperDocument extends Document {
  name: string;
  websiteUrl: string;
  logoUrl?: string;
  active: boolean;
  totalNewsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const NewspaperSchema = new Schema<INewspaperDocument>(
  {
    name: { type: String, required: true, trim: true, unique: true },
    websiteUrl: { type: String, required: true, trim: true },
    logoUrl: { type: String, trim: true },
    active: { type: Boolean, default: true, index: true },
    totalNewsCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const NewspaperModel =
  mongoose.models.Newspaper || mongoose.model<INewspaperDocument>('Newspaper', NewspaperSchema);
