'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  IFacebookPublisherPage,
  IFacebookVideoBroadcast,
} from '@newswork/shared';
import { FacebookVideoComposer } from '@/components/facebook/FacebookVideoComposer';
import { FacebookPagesManager } from '@/components/facebook/FacebookPagesManager';
import { FacebookVideoHistoryList } from '@/components/facebook/FacebookVideoHistoryList';
import { DeleteFacebookVideoModal } from '@/components/facebook/DeleteFacebookVideoModal';
import { SyncPageTokensModal } from '@/components/facebook/SyncPageTokensModal';
import PageHero from '@/components/layout/PageHero';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Facebook,
  History,
  KeyRound,
  Link2,
  Upload,
} from 'lucide-react';

type ActiveTab = 'compose' | 'pages' | 'history';

export default function FacebookPublisherPage() {
  const { user } = useAuth();
  const isAdminOrManager =
    user?.role === 'SUPER_ADMIN' || user?.role === 'MANAGER';

  const [activeTab, setActiveTab] = useState<ActiveTab>('compose');
  const [editingBroadcast, setEditingBroadcast] = useState<IFacebookVideoBroadcast | null>(null);
  const [pendingDeleteBroadcast, setPendingDeleteBroadcast] =
    useState<IFacebookVideoBroadcast | null>(null);
  const [deletingBroadcastId, setDeletingBroadcastId] = useState<string | null>(null);
  const [lastDeleteResult, setLastDeleteResult] = useState<{
    deletedId: string;
    removedBroadcast: boolean;
    broadcast?: IFacebookVideoBroadcast | null;
    nonce: number;
  } | null>(null);
  const [isTestingAll, setIsTestingAll] = useState(false);
  const [syncTokensModalOpen, setSyncTokensModalOpen] = useState(false);

  const [pages, setPages] = useState<IFacebookPublisherPage[]>([]);
  const [history, setHistory] = useState<IFacebookVideoBroadcast[]>([]);
  const [historyStats, setHistoryStats] = useState<{
    totalBroadcasts: number;
    totalSubmittedVideos: number;
    totalPublishedVideos: number;
  } | null>(null);
  const [newsWorkFbPages, setNewsWorkFbPages] = useState<
    Array<{ _id: string; name: string; pageUrl: string }>
  >([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const requests: Promise<any>[] = [
        apiRequest<IFacebookPublisherPage[]>('/facebook-publisher/pages', { cache: 'no-store' }),
        apiRequest<IFacebookVideoBroadcast[]>('/facebook-publisher/history?limit=100', {
          cache: 'no-store',
        }),
        apiRequest('/facebook-pages?activeOnly=true', { cache: 'no-store' }),
      ];
      if (isAdminOrManager) {
        requests.push(apiRequest('/users?role=WORKER&active=true', { cache: 'no-store' }));
      }

      const [pagesRes, historyRes, fbPagesRes, workersRes] = await Promise.all(requests);

      if (pagesRes?.success && Array.isArray(pagesRes.data)) {
        setPages(pagesRes.data);
      }
      if (historyRes?.success && Array.isArray(historyRes.data)) {
        setHistory(historyRes.data);
        if (historyRes.stats && typeof historyRes.stats === 'object') {
          setHistoryStats({
            totalBroadcasts: Number(historyRes.stats.totalBroadcasts ?? historyRes.data.length),
            totalSubmittedVideos: Number(
              historyRes.stats.totalSubmittedVideos ??
                historyRes.data.reduce(
                  (sum: number, item: IFacebookVideoBroadcast) => sum + (item.submittedCount || 0),
                  0,
                ),
            ),
            totalPublishedVideos: Number(
              historyRes.stats.totalPublishedVideos ??
                historyRes.data.reduce(
                  (sum: number, item: IFacebookVideoBroadcast) => sum + (item.publishedCount || 0),
                  0,
                ),
            ),
          });
        } else {
          setHistoryStats(null);
        }
      }
      if (fbPagesRes?.success && Array.isArray(fbPagesRes.data)) {
        setNewsWorkFbPages(fbPagesRes.data);
      }
      if (workersRes?.success && Array.isArray(workersRes.data)) {
        setWorkers(workersRes.data);
      }
    } catch (err) {
      console.error('Failed loading Facebook video publisher data:', err);
    } finally {
      setLoading(false);
    }
  }, [isAdminOrManager]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleBroadcastSuccess = (broadcast: IFacebookVideoBroadcast) => {
    const alreadyExists = history.some((item) => item._id === broadcast._id);
    setHistory((prev) => [broadcast, ...prev.filter((item) => item._id !== broadcast._id)]);
    if (!alreadyExists) {
      setHistoryStats((prev) =>
        prev
          ? {
              totalBroadcasts: prev.totalBroadcasts + 1,
              totalSubmittedVideos:
                prev.totalSubmittedVideos + (broadcast.submittedCount || 0),
              totalPublishedVideos:
                prev.totalPublishedVideos + (broadcast.publishedCount || 0),
            }
          : null,
      );
    }
    void loadAll();
  };

  const handleEditBroadcast = (broadcast: IFacebookVideoBroadcast) => {
    setEditingBroadcast(broadcast);
    setFeedback(null);
    setActiveTab('compose');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleUpdateSuccess = (updated: IFacebookVideoBroadcast) => {
    setEditingBroadcast(null);
    setHistory((prev) =>
      prev.map((item) => (item._id === updated._id ? updated : item)),
    );
    void loadAll();
  };

  const handleTestAllPages = async () => {
    if (isTestingAll) return;
    setIsTestingAll(true);
    setFeedback(null);
    try {
      const res = await apiRequest('/facebook-publisher/pages/test-all', {
        method: 'POST',
      });
      setFeedback({
        type: res.success ? 'success' : 'error',
        message:
          res.message ||
          (res.success
            ? 'Verified all connected Facebook Pages.'
            : 'Could not verify Facebook Pages.'),
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Batch connection test failed.',
      });
    } finally {
      setIsTestingAll(false);
    }
  };

  const handleRequestDelete = (broadcast: IFacebookVideoBroadcast) => {
    setFeedback(null);
    setPendingDeleteBroadcast(broadcast);
  };

  const handleConfirmDelete = async () => {
    const target = pendingDeleteBroadcast;
    if (!target || deletingBroadcastId) return;

    setDeletingBroadcastId(target._id);
    try {
      const res = await apiRequest<{
        deletedId: string;
        removedBroadcast: boolean;
        broadcast?: IFacebookVideoBroadcast | null;
      }>(`/facebook-publisher/history/${encodeURIComponent(target._id)}/delete`, {
        method: 'POST',
      });

      if (res.success || res.data) {
        const removed = Boolean(res.data?.removedBroadcast ?? res.success);
        const updatedBroadcast = res.data?.broadcast ?? null;

        if (removed) {
          setHistory((prev) => prev.filter((item) => item._id !== target._id));
          setHistoryStats((prev) =>
            prev
              ? {
                  totalBroadcasts: Math.max(0, prev.totalBroadcasts - 1),
                  totalSubmittedVideos: Math.max(
                    0,
                    prev.totalSubmittedVideos - (target.submittedCount || 0),
                  ),
                  totalPublishedVideos: Math.max(
                    0,
                    prev.totalPublishedVideos - (target.publishedCount || 0),
                  ),
                }
              : null,
          );
          if (editingBroadcast?._id === target._id) {
            setEditingBroadcast(null);
          }
        } else if (updatedBroadcast) {
          setHistory((prev) =>
            prev.map((item) => (item._id === target._id ? updatedBroadcast : item)),
          );
          if (editingBroadcast?._id === target._id) {
            setEditingBroadcast(updatedBroadcast);
          }
        }

        setLastDeleteResult({
          deletedId: target._id,
          removedBroadcast: removed,
          broadcast: updatedBroadcast,
          nonce: Date.now(),
        });

        setFeedback({
          type: removed ? 'success' : 'error',
          message:
            res.message ||
            (removed
              ? 'Deleted video from Facebook Pages and removed from History.'
              : 'Some Facebook Pages could not delete the video.'),
        });
        setPendingDeleteBroadcast(null);
        await loadAll();
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Could not delete video.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Delete request failed.',
      });
    } finally {
      setDeletingBroadcastId(null);
    }
  };

  const overviewStats = useMemo(() => {
    const activeCount = pages.filter((p) => p.active).length;
    const connectedCount = pages.filter((p) => p.lastStatus === 'connected').length;
    const errorCount = pages.filter((p) => p.lastStatus === 'error').length;
    const fallbackSubmittedVideos = history.reduce(
      (sum, item) => sum + (item.submittedCount || 0),
      0,
    );
    const totalBroadcasts = Math.max(
      history.length,
      historyStats?.totalBroadcasts ?? history.length,
    );
    const totalSubmittedVideos = Math.max(
      fallbackSubmittedVideos,
      historyStats?.totalSubmittedVideos ?? fallbackSubmittedVideos,
    );
    return {
      activeCount,
      connectedCount,
      errorCount,
      totalBroadcasts,
      totalSubmittedVideos,
    };
  }, [pages, history, historyStats]);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Facebook Video Auto-Post"
        description="Assign separate MP4 videos per page and publish across all connected Facebook Pages in parallel — every live link is saved to All Videos automatically."
        eyebrow="Multi-page video workflow"
        icon={Clapperboard}
      >
        <div className="flex w-full flex-wrap items-center gap-1 rounded-xl border border-white/25 bg-white/15 p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('compose')}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-none whitespace-nowrap shrink-0 sm:flex-initial ${
              activeTab === 'compose'
                ? 'bg-white text-[#14213D] shadow-sm'
                : 'text-white hover:bg-white/15'
            }`}
          >
            <Upload className="h-3.5 w-3.5 shrink-0" />
            <span>Compose &amp; Upload</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pages')}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-none whitespace-nowrap shrink-0 tabular-nums sm:flex-initial ${
              activeTab === 'pages'
                ? 'bg-white text-[#14213D] shadow-sm'
                : 'text-white hover:bg-white/15'
            }`}
          >
            <Facebook className="h-3.5 w-3.5 shrink-0" />
            <span>Pages ({pages.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-none whitespace-nowrap shrink-0 tabular-nums sm:flex-initial ${
              activeTab === 'history'
                ? 'bg-white text-[#14213D] shadow-sm'
                : 'text-white hover:bg-white/15'
            }`}
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>History ({overviewStats.totalBroadcasts})</span>
          </button>
        </div>
      </PageHero>

      {!loading && (
        <section
          aria-label="Facebook video publishing overview"
          className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4"
        >
          <button
            type="button"
            onClick={() => setActiveTab('pages')}
            className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] border border-white/35 bg-gradient-to-br from-[#172554]/95 via-[#24418C]/95 to-[#4E6BFF]/95 p-4 text-left text-white shadow-[0_14px_34px_-12px_rgba(36,65,140,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-12px_rgba(36,65,140,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)] sm:p-5"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 via-white/[0.06] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/20 blur-2xl transition-colors group-hover:bg-white/25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-7 -left-5 h-16 w-16 rounded-full bg-black/15 blur-xl"
            />
            <div className="relative flex w-full items-center justify-between gap-2">
              <p className="text-xs font-bold text-white/95">Active Pages</p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/20 text-white shadow-inner backdrop-blur-md transition-transform duration-200 group-hover:scale-105">
                <Facebook className="h-4 w-4" />
              </span>
            </div>
            <div className="relative mt-3">
              <p className="text-3xl font-black leading-none tracking-tight text-white tabular-nums">
                {overviewStats.activeCount}{' '}
                <span className="text-xs font-semibold tracking-normal text-white/80">
                  / {pages.length}
                </span>
              </p>
              <p className="mt-1.5 text-xs font-medium text-white/85 tabular-nums">
                {pages.length === 0
                  ? 'No pages connected yet'
                  : pages.length - overviewStats.activeCount > 0
                    ? `${pages.length - overviewStats.activeCount} paused · Click to manage`
                    : 'All pages active'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pages')}
            className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] border border-white/35 bg-gradient-to-br from-[#10B981]/95 via-[#059669]/95 to-[#047857]/95 p-4 text-left text-white shadow-[0_14px_34px_-12px_rgba(16,185,129,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-12px_rgba(16,185,129,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)] sm:p-5"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 via-white/[0.06] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/20 blur-2xl transition-colors group-hover:bg-white/25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-7 -left-5 h-16 w-16 rounded-full bg-black/15 blur-xl"
            />
            <div className="relative flex w-full items-center justify-between gap-2">
              <p className="text-xs font-bold text-white/95">Healthy Tokens</p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/20 text-white shadow-inner backdrop-blur-md transition-transform duration-200 group-hover:scale-105">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <div className="relative mt-3">
              <p className="text-3xl font-black leading-none tracking-tight text-white tabular-nums">
                {overviewStats.connectedCount}{' '}
                <span className="text-xs font-semibold tracking-normal text-white/85">
                  verified
                </span>
              </p>
              <p className="mt-1.5 text-xs font-medium text-white/85 tabular-nums">
                {overviewStats.errorCount > 0
                  ? `${overviewStats.errorCount} need attention`
                  : pages.length > 0
                    ? 'All connections healthy'
                    : 'Add pages to verify'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className="group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[22px] border border-white/35 bg-gradient-to-br from-[#F43F5E]/95 via-[#E11D48]/95 to-[#BE123C]/95 p-4 text-left text-white shadow-[0_14px_34px_-12px_rgba(244,63,94,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-12px_rgba(244,63,94,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)] sm:p-5"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 via-white/[0.06] to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/20 blur-2xl transition-colors group-hover:bg-white/25"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-7 -left-5 h-16 w-16 rounded-full bg-black/15 blur-xl"
            />
            <div className="relative flex w-full items-center justify-between gap-2">
              <p className="text-xs font-bold text-white/95">Auto-Submitted</p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/20 text-white shadow-inner backdrop-blur-md transition-transform duration-200 group-hover:scale-105">
                <Link2 className="h-4 w-4" />
              </span>
            </div>
            <div className="relative mt-3">
              <p className="text-3xl font-black leading-none tracking-tight text-white tabular-nums">
                {overviewStats.totalSubmittedVideos}{' '}
                <span className="text-xs font-semibold tracking-normal text-white/85">
                  videos
                </span>
              </p>
              <p className="mt-1.5 text-xs font-medium text-white/85 tabular-nums">
                {overviewStats.totalBroadcasts} broadcast{overviewStats.totalBroadcasts === 1 ? '' : 's'}
              </p>
            </div>
          </button>
        </section>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{feedback.message}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {feedback.type === 'error' &&
              isAdminOrManager &&
              /access token synced once here|sync page tokens/i.test(feedback.message) && (
                <button
                  type="button"
                  onClick={() => setSyncTokensModalOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-rose-700 whitespace-nowrap"
                >
                  <KeyRound className="h-3 w-3" />
                  <span>Sync Tokens</span>
                </button>
              )}
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold transition-colors hover:bg-black/5 whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="h-[118px] animate-pulse rounded-[22px] bg-slate-200/80" />
            <div className="h-[118px] animate-pulse rounded-[22px] bg-slate-200/80" />
            <div className="h-[118px] animate-pulse rounded-[22px] bg-slate-200/80" />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="h-[520px] animate-pulse rounded-[24px] bg-slate-200/70 lg:col-span-7" />
            <div className="h-[520px] animate-pulse rounded-[24px] bg-slate-200/70 lg:col-span-5" />
          </div>
        </div>
      ) : activeTab === 'compose' ? (
        <FacebookVideoComposer
          pages={pages}
          workers={workers}
          currentUserId={user?.id}
          currentUserRole={user?.role}
          isAdminOrManager={isAdminOrManager}
          editingBroadcast={editingBroadcast}
          deletingBroadcastId={deletingBroadcastId}
          lastDeleteResult={lastDeleteResult}
          onCancelEdit={() => setEditingBroadcast(null)}
          onEditLatest={handleEditBroadcast}
          onDeleteLatest={handleRequestDelete}
          onManagePages={() => setActiveTab('pages')}
          onOpenSyncTokens={
            isAdminOrManager ? () => setSyncTokensModalOpen(true) : undefined
          }
          onBroadcastSuccess={handleBroadcastSuccess}
          onUpdateSuccess={handleUpdateSuccess}
          onFeedback={setFeedback}
        />
      ) : activeTab === 'pages' ? (
        <FacebookPagesManager
          pages={pages}
          newsWorkFbPages={newsWorkFbPages}
          isAdminOrManager={isAdminOrManager}
          isTestingAll={isTestingAll}
          onTestAllPages={handleTestAllPages}
          onOpenSyncTokens={
            isAdminOrManager ? () => setSyncTokensModalOpen(true) : undefined
          }
          onRefresh={loadAll}
          onFeedback={setFeedback}
        />
      ) : (
        <FacebookVideoHistoryList
          history={history}
          totalCount={overviewStats.totalBroadcasts}
          currentUserId={user?.id}
          currentUserRole={user?.role}
          deletingId={deletingBroadcastId}
          onEditBroadcast={handleEditBroadcast}
          onDeleteBroadcast={handleRequestDelete}
        />
      )}

      <SyncPageTokensModal
        open={syncTokensModalOpen}
        pages={pages}
        onClose={() => setSyncTokensModalOpen(false)}
        onSynced={loadAll}
        onFeedback={setFeedback}
      />

      <DeleteFacebookVideoModal
        broadcast={pendingDeleteBroadcast}
        isDeleting={Boolean(deletingBroadcastId)}
        onCancel={() => {
          if (!deletingBroadcastId) setPendingDeleteBroadcast(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
