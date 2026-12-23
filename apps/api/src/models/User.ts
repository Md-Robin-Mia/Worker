import mongoose, { Schema, Document } from 'mongoose';
import { UserRole } from '@newswork/shared';

export interface IUserDocument extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  departmentId?: mongoose.Types.ObjectId | null;
  phone?: string;
  avatarUrl?: string;
  active: boolean;
  offDays?: string[];
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUserDocument>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: Object.values(UserRole), default: UserRole.WORKER, index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department', default: null },
    phone: { type: String, trim: true },
    avatarUrl: { type: String, trim: true },
    active: { type: Boolean, default: true, index: true },
    offDays: { type: [String], default: [] },
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model<IUserDocument>('User', UserSchema);
