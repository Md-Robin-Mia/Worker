import { z } from 'zod';
import { UserRole, SubmissionStatus } from './enums';
import { isValidDateKey } from './targets';

export const LoginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const CreateUserSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.nativeEnum(UserRole),
  departmentId: z.string().optional().nullable(),
  phone: z.string().optional(),
  avatarUrl: z.string().optional().nullable(),
  active: z.boolean().default(true),
});

export const UpdateUserSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  password: z.string().min(6).optional(),
  role: z.nativeEnum(UserRole).optional(),
  departmentId: z.string().optional().nullable(),
  phone: z.string().optional(),
  avatarUrl: z.string().optional().nullable(),
  active: z.boolean().optional(),
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional(),
  avatarUrl: z.string().optional().nullable(),
});

export const CreateDepartmentSchema = z.object({
  name: z.string().min(2, 'Department name is required'),
  code: z.string().min(2, 'Department code is required').toUpperCase(),
  description: z.string().optional(),
  managerId: z.string().optional().nullable(),
  active: z.boolean().default(true),
});

export const CreateNewspaperSchema = z.object({
  name: z.string().min(2, 'Newspaper name is required'),
  websiteUrl: z.string().url('Invalid website URL'),
  logoUrl: z.string().optional(),
  active: z.boolean().default(true),
});

export const CreateFacebookPageSchema = z.object({
  name: z.string().min(2, 'Page name is required'),
  pageUrl: z.string().url('Invalid Facebook Page URL'),
  category: z.string().min(2, 'Category is required'),
  logoUrl: z.string().optional(),
  active: z.boolean().default(true),
});

export const SubmitNewsSchema = z.object({
  newspaperId: z.string().min(1, 'Newspaper selection is required'),
  title: z.string().min(5, 'News title must be at least 5 characters'),
  newsUrl: z.string().url('A valid URL is required'),
  category: z.string().min(2, 'Category is required'),
  publishedAt: z.string().min(1, 'Published date and time are required'),
  screenshotUrl: z.string().optional(),
  notes: z.string().optional(),
});

export const SubmitVideoSchema = z.object({
  facebookPageId: z.string().min(1, 'Facebook page is required'),
  title: z.string().min(3, 'Video title must be at least 3 characters'),
  videoUrl: z.string().url('A valid Facebook Video URL is required'),
  category: z.string().optional().default('News & Media'),
  uploadedAt: z.string().min(1, 'Uploaded date and time are required'),
  screenshotUrl: z.string().optional(),
  notes: z.string().optional(),
});

export const FlagSubmissionSchema = z.object({
  reason: z.string().min(3, 'Reason for flagging is required'),
});

export const RevokeSubmissionSchema = z.object({
  reason: z.string().min(3, 'Reason for revocation is required'),
});

export const AssignDailyTargetSchema = z.object({
  workerId: z.string().min(1, 'Worker ID is required'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date format must be YYYY-MM-DD').optional(),
  newsTarget: z.number().int().min(0, 'News target must be 0 or greater'),
  videoTarget: z.number().int().min(0, 'Video target must be 0 or greater'),
});

export const UpdateUserOffDaysSchema = z.object({
  offDays: z
    .array(
      z
        .string()
        .trim()
        .refine((val) => isValidDateKey(val), 'Each offday must be a valid YYYY-MM-DD date'),
    )
    .max(366, 'Cannot assign more than 366 offdays at once'),
});

