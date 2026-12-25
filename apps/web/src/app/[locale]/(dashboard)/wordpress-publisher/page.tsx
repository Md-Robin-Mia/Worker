'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  filterBanglaWordPressCategories,
  mergeUniqueWordPressCategories,
  type IWordPressBroadcast,
  type IWordPressSite,
} from '@newswork/shared';
import PageHero from '@/components/layout/PageHero';
import { WordPressComposer } from '@/components/wordpress/WordPressComposer';
import { WordPressSitesManager } from '@/components/wordpress/WordPressSitesManager';
import { WordPressHistoryList } from '@/components/wordpress/WordPressHistoryList';
import { DeleteBroadcastModal } from '@/components/wordpress/DeleteBroadcastModal';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  History,
  Link2,
  Send,
  Share2,
  Tags,
} from 'lucide-react';

type ActiveTab = 'compose' | 'sites' | 'history';

interface SyncCategoriesResponseData {
  sites?: IWordPressSite[];
  categories?: string[];
  syncedSiteCount?: number;
  failedSiteCount?: number;
}

export default function WordPressPublisherPage() {
  const { user } = useAuth();
  const isAdminOrManager =
    user?.role === 'SUPER_ADMIN' || user?.role === 'MANAGER';

  const [activeTab, setActiveTab] = useState<ActiveTab>('compose');
  const [editingBroadcast, setEditingBroadcast] = useState<IWordPressBroadcast | null>(null);
  const [pendingDeleteBroadcast, setPendingDeleteBroadcast] = useState<IWordPressBroadcast | null>(null);
  const [deletingBroadcastId, setDeletingBroadcastId] = useState<string | null>(null);
  const [lastDeleteResult, setLastDeleteResult] = useState<{
    deletedId: string;
    removedBroadcast: boolean;
    broadcast?: IWordPressBroadcast | null;
    nonce: number;
  } | null>(null);
  const [sites, setSites] = useState<IWordPressSite[]>([]);
  const [history, setHistory] = useState<IWordPressBroadcast[]>([]);
  const [newspapers, setNewspapers] = useState<any[]>([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSyncingCategories, setIsSyncingCategories] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const hasAutoSyncedRef = useRef(false);

  const syncAllCategories = useCallback(async (options?: { silentError?: boolean }) => {
    setIsSyncingCategories(true);
    try {
      let res = await apiRequest<SyncCategoriesResponseData>(
        '/wordpress/sites/sync-categories',
        { method: 'POST' },
      );

      // If NEXT_PUBLIC_API_URL points to an upstream backend missing the bulk sync route (404),
      // retry via same-origin Next.js API route which handles fallback discovery safely.
      if (!res.success && /404|not found|cannot post/i.test(res.message || '')) {
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        const fallbackRes = await fetch('/api/wordpress/sites/sync-categories', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: 'include',
        });
        const fallbackJson = await fallbackRes.json().catch(() => null);
        if (fallbackJson && typeof fallbackJson === 'object') {
          res = fallbackJson;
        }
      }

      if (res.data && Array.isArray(res.data.sites)) {
        setSites(res.data.sites);
      }

      if (res.success) {
        setFeedback({
          type: 'success',
          message:
            res.message ||
            `Synced ${res.data?.categories?.length || 0} unique categories across ${res.data?.syncedSiteCount || 0} WordPress sites.`,
        });
      } else if (!options?.silentError) {
        setFeedback({
          type: 'error',
          message: res.message || 'Could not sync categories from WordPress sites.',
        });
      }
    } catch (err: any) {
      if (!options?.silentError) {
        setFeedback({
          type: 'error',
          message: err?.message || 'Unexpected error syncing WordPress categories',
        });
      }
    } finally {
      setIsSyncingCategories(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const requests: Promise<any>[] = [
        apiRequest<IWordPressSite[]>('/wordpress/sites'),
        apiRequest<IWordPressBroadcast[]>('/wordpress/history?limit=100', { cache: 'no-store' }),
        apiRequest('/newspapers?activeOnly=true'),
      ];
      if (isAdminOrManager) {
        requests.push(apiRequest('/users?role=WORKER&active=true'));
      }

      const [sitesRes, historyRes, npRes, workersRes] = await Promise.all(requests);

      if (sitesRes?.success && Array.isArray(sitesRes.data)) {
        const loadedSites: IWordPressSite[] = sitesRes.data;
        setSites((prevSites) => {
          // Preserve locally synced categories if upstream backend returned empty arrays
          const prevMap = new Map(prevSites.map((s) => [s._id, s.categories]));
          return loadedSites.map((site) => {
            if (Array.isArray(site.categories) && site.categories.length > 0) {
              return site;
            }
            const cached = prevMap.get(site._id);
            return cached && cached.length > 0 ? { ...site, categories: cached } : site;
          });
        });

        const hasAnyCategories = loadedSites.some(
          (s) => Array.isArray(s.categories) && s.categories.length > 0,
        );
        if (loadedSites.length > 0 && !hasAnyCategories && !hasAutoSyncedRef.current) {
          hasAutoSyncedRef.current = true;
          void syncAllCategories({ silentError: true });
        }
      }
      if (historyRes?.success && Array.isArray(historyRes.data)) {
        setHistory(historyRes.data);
      }
      if (npRes?.success && Array.isArray(npRes.data)) {
        setNewspapers(npRes.data);
      }
      if (workersRes?.success && Array.isArray(workersRes.data)) {
        setWorkers(workersRes.data);
      }
    } catch (err) {
      console.error('Failed loading WordPress publisher data:', err);
    } finally {
      setLoading(false);
    }
  }, [isAdminOrManager, syncAllCategories]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleBroadcastSuccess = (broadcast: IWordPressBroadcast) => {
    setHistory((prev) => [broadcast, ...prev.filter((item) => item._id !== broadcast._id)]);
    void loadAll();
  };

  const handleEditBroadcast = (broadcast: IWordPressBroadcast) => {
    setEditingBroadcast(broadcast);
    setFeedback(null);
    setActiveTab('compose');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleUpdateSuccess = (updated: IWordPressBroadcast) => {
    setEditingBroadcast(null);
    setHistory((prev) =>
      prev.map((item) => (item._id === updated._id ? updated : item)),
    );
    void loadAll();
  };

  const handleRequestDelete = (broadcast: IWordPressBroadcast) => {
    setPendingDeleteBroadcast(broadcast);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteBroadcast || deletingBroadcastId) return;
    const target = pendingDeleteBroadcast;
    setDeletingBroadcastId(target._id);
    setFeedback(null);

    try {
      const res = await apiRequest<{
        deletedId?: string;
        removedBroadcast?: boolean;
        deletedCount?: number;
        alreadyMissingCount?: number;
        failedCount?: number;
        broadcast?: IWordPressBroadcast | null;
      }>(`/wordpress/history/${encodeURIComponent(target._id)}`, {
        method: 'DELETE',
      });

      const removedBroadcast = res.data?.removedBroadcast ?? res.success;
      const updatedBroadcast = res.data?.broadcast ?? null;

      if (removedBroadcast) {
        setHistory((prev) => prev.filter((item) => item._id !== target._id));
        if (editingBroadcast?._id === target._id) {
          setEditingBroadcast(null);
        }
        setLastDeleteResult({
          deletedId: target._id,
          removedBroadcast: true,
          broadcast: null,
          nonce: Date.now(),
        });
      } else if (updatedBroadcast) {
        setHistory((prev) =>
          prev.map((item) => (item._id === updatedBroadcast._id ? updatedBroadcast : item)),
        );
        setLastDeleteResult({
          deletedId: target._id,
          removedBroadcast: false,
          broadcast: updatedBroadcast,
          nonce: Date.now(),
        });
      }

      if (res.success && (res.data?.failedCount ?? 0) === 0) {
        setFeedback({
          type: 'success',
          message:
            res.message ||
            'Post deleted from all connected WordPress sites and removed from History.',
        });
      } else if (res.success) {
        setFeedback({
          type: 'error',
          message:
            res.message ||
            'Some WordPress sites could not be deleted. Retry Delete to remove the remaining sites.',
        });
      } else {
        setFeedback({
          type: 'error',
          message:
            res.message ||
            'Could not delete post from WordPress sites. The broadcast remains in History.',
        });
      }

      setPendingDeleteBroadcast(null);
      if (removedBroadcast || updatedBroadcast) {
        void loadAll();
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Unexpected error deleting WordPress post.',
      });
      setPendingDeleteBroadcast(null);
    } finally {
      setDeletingBroadcastId(null);
    }
  };

  const overviewStats = useMemo(() => {
    const activeCount = sites.filter((s) => s.active).length;
    const connectedCount = sites.filter((s) => s.lastStatus === 'connected').length;
    const uniqueCategoryCount = filterBanglaWordPressCategories(
      mergeUniqueWordPressCategories(
        [],
        sites.map((s) => s.categories),
      ),
    ).length;
    const totalSubmittedLinks = history.reduce(
      (sum, item) => sum + (item.submittedCount || 0),
      0,
    );
    return {
      activeCount,
      connectedCount,
      uniqueCategoryCount,
      totalSubmittedLinks,
    };
  }, [sites, history]);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="WordPress Multi-Site Auto-Publisher"
        description="Write a single post and broadcast it across all connected WordPress websites automatically — every live link is submitted to NewsWork instantly."
        eyebrow="Multi-site workflow"
        icon={Share2}
      >
        <div className="flex w-full flex-wrap items-center gap-1 rounded-xl border border-white/25 bg-white/15 p-1 sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('compose')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-none whitespace-nowrap shrink-0 sm:flex-initial ${
              activeTab === 'compose'
                ? 'bg-white text-[#14213D] shadow-sm'
                : 'text-white hover:bg-white/15'
            }`}
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span>Compose &amp; Publish</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sites')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-none whitespace-nowrap shrink-0 tabular-nums sm:flex-initial ${
              activeTab === 'sites'
                ? 'bg-white text-[#14213D] shadow-sm'
                : 'text-white hover:bg-white/15'
            }`}
          >
            <Globe className="h-3.5 w-3.5 shrink-0" />
            <span>Connected Sites ({sites.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-none whitespace-nowrap shrink-0 tabular-nums sm:flex-initial ${
              activeTab === 'history'
                ? 'bg-white text-[#14213D] shadow-sm'
                : 'text-white hover:bg-white/15'
            }`}
          >
            <History className="h-3.5 w-3.5 shrink-0" />
            <span>History ({history.length})</span>
          </button>
        </div>
      </PageHero>

      {!loading && (
        <section
          aria-label="Publishing overview"
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => setActiveTab('sites')}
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
              <p className="text-xs font-bold text-white/95">Active Portals</p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/20 text-white shadow-inner backdrop-blur-md transition-transform duration-200 group-hover:scale-105">
                <Globe className="h-4 w-4" />
              </span>
            </div>
            <div className="relative mt-3">
              <p className="text-3xl font-black leading-none tracking-tight text-white tabular-nums">
                {overviewStats.activeCount}{' '}
                <span className="text-xs font-semibold tracking-normal text-white/80">
                  / {sites.length}
                </span>
              </p>
              <p className="mt-1.5 text-xs font-medium text-white/85 tabular-nums">
                {sites.length - overviewStats.activeCount > 0
                  ? `${sites.length - overviewStats.activeCount} paused · Click to manage`
                  : 'All portals active'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sites')}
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
              <p className="text-xs font-bold text-white/95">Healthy Connections</p>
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
                {sites.filter((s) => s.lastStatus === 'error').length > 0
                  ? `${sites.filter((s) => s.lastStatus === 'error').length} need attention`
                  : sites.length > 0
                    ? 'No API connection errors'
                    : 'Add sites to verify'}
              </p>
            </div>
          </button>

          <div className="group relative flex flex-col justify-between overflow-hidden rounded-[22px] border border-white/35 bg-gradient-to-br from-[#8B5CF6]/95 via-[#7C3AED]/95 to-[#5B21B6]/95 p-4 text-left text-white shadow-[0_14px_34px_-12px_rgba(124,58,237,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-12px_rgba(124,58,237,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)] sm:p-5">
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
              <p className="text-xs font-bold text-white/95">Synced Categories</p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/20 text-white shadow-inner backdrop-blur-md transition-transform duration-200 group-hover:scale-105">
                <Tags className="h-4 w-4" />
              </span>
            </div>
            <div className="relative mt-3">
              <p className="text-3xl font-black leading-none tracking-tight text-white tabular-nums">
                {overviewStats.uniqueCategoryCount}{' '}
                <span className="text-xs font-semibold tracking-normal text-white/85">
                  unique
                </span>
              </p>
              <p className="mt-1.5 text-xs font-medium text-white/85">
                Bangla categories only
              </p>
            </div>
          </div>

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
              <p className="text-xs font-bold text-white/95">Auto-Submitted Links</p>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/20 text-white shadow-inner backdrop-blur-md transition-transform duration-200 group-hover:scale-105">
                <Link2 className="h-4 w-4" />
              </span>
            </div>
            <div className="relative mt-3">
              <p className="text-3xl font-black leading-none tracking-tight text-white tabular-nums">
                {overviewStats.totalSubmittedLinks}
              </p>
              <p className="mt-1.5 text-xs font-medium text-white/85 tabular-nums">
                Across {history.length} broadcast{history.length === 1 ? '' : 's'}
              </p>
            </div>
          </button>
        </section>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-sm backdrop-blur-xl ${
            feedback.type === 'success'
              ? 'border-emerald-200/90 bg-emerald-50/90 text-emerald-900'
              : 'border-rose-200/90 bg-rose-50/90 text-rose-900'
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
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold transition hover:bg-black/5 whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-[22px] border border-slate-200/80 bg-white/75"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="h-[520px] animate-pulse rounded-[24px] border border-slate-200/80 bg-white/75 lg:col-span-7" />
            <div className="h-[520px] animate-pulse rounded-[24px] border border-slate-200/80 bg-white/75 lg:col-span-5" />
          </div>
        </div>
      ) : activeTab === 'compose' ? (
        <WordPressComposer
          sites={sites}
          workers={workers}
          currentUserId={user?.id}
          currentUserRole={user?.role}
          isAdminOrManager={isAdminOrManager}
          isSyncingCategories={isSyncingCategories}
          editingBroadcast={editingBroadcast}
          deletingBroadcastId={deletingBroadcastId}
          lastDeleteResult={lastDeleteResult}
          onCancelEdit={() => setEditingBroadcast(null)}
          onEditLatest={handleEditBroadcast}
          onDeleteLatest={handleRequestDelete}
          onSyncAllCategories={() => syncAllCategories()}
          onManageSites={() => setActiveTab('sites')}
          onBroadcastSuccess={handleBroadcastSuccess}
          onUpdateSuccess={handleUpdateSuccess}
          onFeedback={setFeedback}
        />
      ) : activeTab === 'sites' ? (
        <WordPressSitesManager
          sites={sites}
          newspapers={newspapers}
          isAdminOrManager={isAdminOrManager}
          isSyncingCategories={isSyncingCategories}
          onSyncAllCategories={() => syncAllCategories()}
          onRefresh={loadAll}
          onFeedback={setFeedback}
        />
      ) : (
        <WordPressHistoryList
          history={history}
          currentUserId={user?.id}
          currentUserRole={user?.role}
          deletingId={deletingBroadcastId}
          onEditBroadcast={handleEditBroadcast}
          onDeleteBroadcast={handleRequestDelete}
        />
      )}

      <DeleteBroadcastModal
        broadcast={pendingDeleteBroadcast}
        isDeleting={Boolean(
          pendingDeleteBroadcast && deletingBroadcastId === pendingDeleteBroadcast._id,
        )}
        onCancel={() => {
          if (!deletingBroadcastId) setPendingDeleteBroadcast(null);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
