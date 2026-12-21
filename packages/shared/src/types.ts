import { UserRole, SubmissionStatus, NotificationType, ActivityAction } from './enums';
import type { MissedTargetCategory, DailyMissDaySnapshot } from './targets';

export interface IUser {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentId?: string | null;
  phone?: string;
  avatarUrl?: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IDepartment {
  _id: string;
  name: string;
  code: string;
  description?: string;
  managerId?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface INewspaper {
  _id: string;
  name: string;
  websiteUrl: string;
  logoUrl?: string;
  active: boolean;
  totalNewsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface IFacebookPage {
  _id: string;
  name: string;
  pageUrl: string;
  category: string;
  logoUrl?: string;
  active: boolean;
  totalVideosCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface IReviewHistoryEntry {
  status: SubmissionStatus;
  changedBy: string;
  changedByName?: string;
  reason?: string;
  timestamp: string;
}

export interface INewsSubmission {
  _id: string;
  workerId: string;
  workerName?: string;
  newspaperId: string;
  newspaperName?: string;
  title: string;
  newsUrl: string;
  normalizedUrl: string;
  category: string;
  publishedAt: string;
  screenshotUrl?: string;
  notes?: string;
  status: SubmissionStatus;
  submittedAt: string;
  reviewHistory: IReviewHistoryEntry[];
  flaggedAt?: string | null;
  flaggedBy?: string | null;
  flagReason?: string | null;
  revokedAt?: string | null;
  revokedBy?: string | null;
  revocationReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IVideoSubmission {
  _id: string;
  workerId: string;
  workerName?: string;
  facebookPageId: string;
  facebookPageName?: string;
  title: string;
  videoUrl: string;
  normalizedUrl: string;
  category: string;
  uploadedAt: string;
  screenshotUrl?: string;
  notes?: string;
  status: SubmissionStatus;
  submittedAt: string;
  reviewHistory: IReviewHistoryEntry[];
  flaggedAt?: string | null;
  flaggedBy?: string | null;
  flagReason?: string | null;
  revokedAt?: string | null;
  revokedBy?: string | null;
  revocationReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IDailyTarget {
  _id: string;
  workerId: string;
  workerName?: string;
  date: string; // YYYY-MM-DD (Asia/Dhaka)
  newsTarget: number;
  videoTarget: number;
  assignedBy: string;
  assignedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface INotification {
  _id: string;
  userId: string;
  title: string;
  message: string;
  type: NotificationType;
  read: boolean;
  link?: string;
  createdAt: string;
}

export interface IActivityLog {
  _id: string;
  userId: string;
  userName?: string;
  userRole?: UserRole;
  action: ActivityAction;
  recordId?: string;
  recordType?: string;
  metadata?: Record<string, any>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
}

export interface ISystemSetting {
  _id: string;
  key: string;
  value: any;
  description?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface IAdminDashboardStats {
  totalWorkers: number;
  activeWorkers: number;
  todayNews: number;
  todayVideos: number;
  totalNews: number;
  totalVideos: number;
  totalApproved: number;
  flaggedCount: number;
  revokedCount: number;
  targetCompletionRate: number;
  publishingTrend: Array<{
    date: string;
    news: number;
    videos: number;
  }>;
  newspaperDistribution: Array<{
    name: string;
    count: number;
    percentage: number;
  }>;
  facebookPageDistribution: Array<{
    name: string;
    count: number;
    percentage: number;
  }>;
  topPerformers: Array<{
    rank: number;
    workerId: string;
    name: string;
    avatarUrl?: string;
    department?: string;
    totalWorks: number;
    newsCount: number;
    videoCount: number;
  }>;
  workerPerformanceOverview: Array<{
    workerId: string;
    name: string;
    news: number;
    videos: number;
    total: number;
  }>;
  recentActivities: Array<{
    id: string;
    userName: string;
    actionText: string;
    timeAgo: string;
    type: 'news' | 'video' | 'approval' | 'target';
    timestamp: string;
  }>;
}

export interface IDailyWorkerPerformance {
  workerId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  departmentName: string;
  newsCount: number;
  newsTarget: number;
  videoCount: number;
  videoTarget: number;
  hasTargets: boolean;
  targetMet: boolean;
}

export interface IDailyWorkerPerformanceReport {
  date: string;
  workers: IDailyWorkerPerformance[];
}

export interface IWorkerDashboardStats {
  todayNewsCount: number;
  todayNewsTarget: number;
  newsCompletionPercentage: number;
  remainingNews: number;
  todayVideoCount: number;
  todayVideoTarget: number;
  videoCompletionPercentage: number;
  remainingVideos: number;
  totalNewsSubmitted: number;
  totalVideosSubmitted: number;
  flaggedCount: number;
  revokedCount: number;
  recentSubmissions: Array<INewsSubmission | IVideoSubmission>;
}

export interface IWordPressSite {
  _id: string;
  name: string;
  siteUrl: string;
  username?: string;
  passwordHint?: string;
  hasAppPassword?: boolean;
  defaultStatus: 'publish' | 'draft';
  linkedNewspaperId?: string | null;
  linkedNewspaperName?: string | null;
  active: boolean;
  categories?: string[];
  lastCheckedAt?: string | null;
  lastStatus?: 'connected' | 'error' | 'untested';
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IWordPressSitePublishResult {
  siteId: string;
  siteName: string;
  siteUrl: string;
  publishSuccess: boolean;
  wpPostId?: number | null;
  publishedUrl?: string | null;
  wpStatus?: string | null;
  publishError?: string | null;
  autoSubmitAttempted: boolean;
  submitSuccess: boolean;
  submissionId?: string | null;
  newspaperId?: string | null;
  submitMessage?: string | null;
}

export interface IWordPressBroadcast {
  _id: string;
  title: string;
  content?: string;
  category: string;
  tags?: string[];
  featuredImageUrl?: string | null;
  status: 'publish' | 'draft';
  autoSubmit: boolean;
  authorId: string;
  authorName?: string;
  creditWorkerId?: string | null;
  creditWorkerName?: string | null;
  totalSites: number;
  publishedCount: number;
  submittedCount: number;
  failedCount: number;
  results: IWordPressSitePublishResult[];
  lastEditedByName?: string | null;
  editCount?: number;
  updatedAt?: string;
  createdAt: string;
}

export interface ITargetMissAlertPoster {
  _id: string;
  workerId: string;
  workerName: string;
  alertDate: string;
  missedDays: DailyMissDaySnapshot[];
  missedCategories: MissedTargetCategory[];
  missedNewsDays: number;
  missedVideoDays: number;
  totalNewsShortfall: number;
  totalVideoShortfall: number;
  deliveredAt: string;
  acknowledgedAt?: string | null;
  totalAlertsReceived: number;
}

export interface IAdminTargetMissWorkerSummary {
  workerId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  departmentName: string;
  todayNewsCount: number;
  todayNewsTarget: number;
  todayVideoCount: number;
  todayVideoTarget: number;
  alertCount: number;
  acknowledgedCount: number;
  lastAlertDate?: string | null;
  lastDeliveredAt?: string | null;
  lastAcknowledgedAt?: string | null;
  lastMissedCategories: MissedTargetCategory[];
  lastMissedDays: DailyMissDaySnapshot[];
}

export interface IAdminTargetMissOverview {
  dhakaDate: string;
  totalAlertsSent: number;
  affectedWorkersCount: number;
  workers: IAdminTargetMissWorkerSummary[];
}

export type FacebookWatermarkPosition =
  | 'top-right'
  | 'top-left'
  | 'bottom-right'
  | 'bottom-left';

export interface IFacebookPublisherPage {
  _id: string;
  name: string;
  fbPageId: string;
  pageUrl: string;
  category: string;
  tokenHint?: string;
  hasAccessToken?: boolean;
  localUploadSynced?: boolean;
  defaultStatus: 'publish' | 'draft';
  linkedFacebookPageId?: string | null;
  linkedFacebookPageName?: string | null;
  watermarkLogoDataUrl?: string | null;
  hasWatermarkLogo?: boolean;
  watermarkPosition?: FacebookWatermarkPosition;
  watermarkScalePct?: number;
  watermarkOpacity?: number;
  active: boolean;
  lastCheckedAt?: string | null;
  lastStatus?: 'connected' | 'error' | 'untested';
  lastError?: string | null;
  followerCount?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface IFacebookVideoPublishResult {
  pageConfigId: string;
  pageName: string;
  fbPageId: string;
  pageUrl: string;
  publishSuccess: boolean;
  fbVideoId?: string | null;
  publishedUrl?: string | null;
  fbStatus?: string | null;
  publishError?: string | null;
  logoApplied?: boolean;
  usedCustomPageVideo?: boolean;
  autoSubmitAttempted: boolean;
  submitSuccess: boolean;
  submissionId?: string | null;
  linkedFacebookPageId?: string | null;
  submitMessage?: string | null;
}

export interface IFacebookVideoBroadcast {
  _id: string;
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
  authorId: string;
  authorName?: string;
  creditWorkerId?: string | null;
  creditWorkerName?: string | null;
  totalPages: number;
  publishedCount: number;
  submittedCount: number;
  failedCount: number;
  lastEditedByName?: string | null;
  editCount?: number;
  results: IFacebookVideoPublishResult[];
  updatedAt?: string;
  createdAt: string;
}


