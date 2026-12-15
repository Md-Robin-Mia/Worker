'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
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
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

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
        setSites(sitesRes.data);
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
  }, [isAdminOrManager]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleBroadcastSuccess = (broadcast: IWordPressBroadcast) => {
    setHistory((prev) => [broadcast, ...prev]);
    void loadAll();
  };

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
          onManageSites={() => setActiveTab('sites')}
          onBroadcastSuccess={handleBroadcastSuccess}
          onFeedback={setFeedback}
        />
      ) : activeTab === 'sites' ? (
        <WordPressSitesManager
          sites={sites}
          newspapers={newspapers}
          isAdminOrManager={isAdminOrManager}
          onRefresh={loadAll}
          onFeedback={setFeedback}
        />
      ) : (
        <WordPressHistoryList history={history} />
      )}
    </div>
  );
}
