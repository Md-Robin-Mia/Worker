import mongoose, { Schema, Document } from 'mongoose';

export interface ISystemSettingDocument extends Document {
  key: string;
  value: any;
  description?: string;
  updatedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const SystemSettingSchema = new Schema<ISystemSettingDocument>(
  {
    key: { type: String, required: true, unique: true, trim: true, index: true },
    value: { type: Schema.Types.Mixed, required: true },
    description: { type: String, trim: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const SystemSettingModel =
  mongoose.models.SystemSetting ||
  mongoose.model<ISystemSettingDocument>('SystemSetting', SystemSettingSchema);
