'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  mergeUniqueWordPressCategories,
  type IWordPressBroadcast,
  type IWordPressSite,
} from '@newswork/shared';
import PageHero from '@/components/layout/PageHero';
import { WordPressComposer } from '@/components/wordpress/WordPressComposer';
import { WordPressSitesManager } from '@/components/wordpress/WordPressSitesManager';
import { WordPressHistoryList } from '@/components/wordpress/WordPressHistoryList';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  History,
  Send,
  Share2,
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
        apiRequest<IWordPressBroadcast[]>('/wordpress/history?limit=25'),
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
    setHistory((prev) => [broadcast, ...prev]);
    void loadAll();
  };

  const overviewStats = useMemo(() => {
    const activeCount = sites.filter((s) => s.active).length;
    const connectedCount = sites.filter((s) => s.lastStatus === 'connected').length;
    const uniqueCategoryCount = mergeUniqueWordPressCategories(
      [],
      sites.map((s) => s.categories),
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
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
        >
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs font-medium text-slate-500">Connected Portals</p>
            <p className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums">
              {overviewStats.activeCount}{' '}
              <span className="text-xs font-semibold text-slate-500">
                / {sites.length} total
              </span>
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs font-medium text-slate-500">Healthy Connections</p>
            <p className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
              {overviewStats.connectedCount}{' '}
              <span className="text-xs font-semibold text-slate-500">verified</span>
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs font-medium text-slate-500">Synced Categories</p>
            <p className="mt-1 text-lg font-extrabold text-[#4E6BFF] tabular-nums">
              {overviewStats.uniqueCategoryCount}{' '}
              <span className="text-xs font-semibold text-slate-500">unique</span>
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
            <p className="text-xs font-medium text-slate-500">Auto-Submitted Links</p>
            <p className="mt-1 text-lg font-extrabold text-slate-900 tabular-nums">
              {overviewStats.totalSubmittedLinks}{' '}
              <span className="text-xs font-semibold text-slate-500">
                across {history.length} posts
              </span>
            </p>
          </div>
        </section>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-7" />
          <div className="h-96 animate-pulse rounded-2xl border border-slate-200 bg-white lg:col-span-5" />
        </div>
      ) : activeTab === 'compose' ? (
        <WordPressComposer
          sites={sites}
          workers={workers}
          isAdminOrManager={isAdminOrManager}
          isSyncingCategories={isSyncingCategories}
          onSyncAllCategories={() => syncAllCategories()}
          onManageSites={() => setActiveTab('sites')}
          onBroadcastSuccess={handleBroadcastSuccess}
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
        <WordPressHistoryList history={history} />
      )}
    </div>
  );
}
