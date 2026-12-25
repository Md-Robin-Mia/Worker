import mongoose from 'mongoose';
import { ActivityLogModel } from '../models/ActivityLog';
import { FacebookVideoBroadcastModel } from '../models/FacebookVideoBroadcast';
import { NewsSubmissionModel } from '../models/NewsSubmission';
import { NotificationModel } from '../models/Notification';
import { TargetMissAlertModel } from '../models/TargetMissAlert';
import { VideoSubmissionModel } from '../models/VideoSubmission';
import { WordPressBroadcastModel } from '../models/WordPressBroadcast';

export const DEFAULT_RETENTION_DAYS = 30;
const CLEANUP_INTERVAL_MS = 12 * 60 * 60 * 1000; // Every 12 hours
const STARTUP_DELAY_MS = 15 * 1000; // 15 seconds after server boot

export interface RetentionCleanupResult {
  cutoffIso: string;
  retentionDays: number;
  deletedCounts: {
    newsSubmissions: number;
    videoSubmissions: number;
    facebookVideoBroadcasts: number;
    wordPressBroadcasts: number;
    notifications: number;
    activityLogs: number;
    targetMissAlerts: number;
    total: number;
  };
}

export function getRetentionCutoffDate(
  now: Date = new Date(),
  retentionDays: number = DEFAULT_RETENTION_DAYS,
): Date {
  const safeDays = Math.max(1, Math.floor(retentionDays));
  return new Date(now.getTime() - safeDays * 24 * 60 * 60 * 1000);
}

let isCleanupRunning = false;
let cleanupInterval: ReturnType<typeof setInterval> | null = null;
let startupTimeout: ReturnType<typeof setTimeout> | null = null;

/**
 * Deletes historical records older than 30 days (1 month) across submissions,
 * broadcast histories, notifications, activity logs, and target miss alerts.
 * Accounts, sites, pages, newspapers, departments, targets, and settings are never touched.
 */
export async function runRetentionCleanup(
  now: Date = new Date(),
  retentionDays: number = DEFAULT_RETENTION_DAYS,
): Promise<RetentionCleanupResult | null> {
  if (mongoose.connection.readyState !== 1) return null;
  if (isCleanupRunning) return null;

  isCleanupRunning = true;
  const cutoff = getRetentionCutoffDate(now, retentionDays);

  try {
    const [
      newsRes,
      videoRes,
      fbBroadcastRes,
      wpBroadcastRes,
      notifRes,
      logRes,
      alertRes,
    ] = await Promise.all([
      NewsSubmissionModel.deleteMany({
        $or: [
          { submittedAt: { $lt: cutoff } },
          { submittedAt: { $exists: false }, createdAt: { $lt: cutoff } },
        ],
      }),
      VideoSubmissionModel.deleteMany({
        $or: [
          { submittedAt: { $lt: cutoff } },
          { submittedAt: { $exists: false }, createdAt: { $lt: cutoff } },
        ],
      }),
      FacebookVideoBroadcastModel.deleteMany({ createdAt: { $lt: cutoff } }),
      WordPressBroadcastModel.deleteMany({ createdAt: { $lt: cutoff } }),
      NotificationModel.deleteMany({ createdAt: { $lt: cutoff } }),
      ActivityLogModel.deleteMany({ createdAt: { $lt: cutoff } }),
      TargetMissAlertModel.deleteMany({ createdAt: { $lt: cutoff } }),
    ]);

    const deletedCounts = {
      newsSubmissions: newsRes.deletedCount || 0,
      videoSubmissions: videoRes.deletedCount || 0,
      facebookVideoBroadcasts: fbBroadcastRes.deletedCount || 0,
      wordPressBroadcasts: wpBroadcastRes.deletedCount || 0,
      notifications: notifRes.deletedCount || 0,
      activityLogs: logRes.deletedCount || 0,
      targetMissAlerts: alertRes.deletedCount || 0,
      total: 0,
    };

    deletedCounts.total =
      deletedCounts.newsSubmissions +
      deletedCounts.videoSubmissions +
      deletedCounts.facebookVideoBroadcasts +
      deletedCounts.wordPressBroadcasts +
      deletedCounts.notifications +
      deletedCounts.activityLogs +
      deletedCounts.targetMissAlerts;

    if (deletedCounts.total > 0) {
      console.log(
        `[Retention] Auto-deleted ${deletedCounts.total} record(s) older than ${retentionDays} days (cutoff ${cutoff.toISOString()}):`,
        deletedCounts,
      );
    }

    return {
      cutoffIso: cutoff.toISOString(),
      retentionDays,
      deletedCounts,
    };
  } catch (err: any) {
    console.warn('[Retention] Cleanup failed:', err?.message || err);
    return null;
  } finally {
    isCleanupRunning = false;
  }
}

export function scheduleRetentionCleanup(): void {
  if (startupTimeout) clearTimeout(startupTimeout);
  if (cleanupInterval) clearInterval(cleanupInterval);

  startupTimeout = setTimeout(() => {
    void runRetentionCleanup();
  }, STARTUP_DELAY_MS);
  startupTimeout.unref?.();

  cleanupInterval = setInterval(() => {
    void runRetentionCleanup();
  }, CLEANUP_INTERVAL_MS);
  cleanupInterval.unref?.();
}
