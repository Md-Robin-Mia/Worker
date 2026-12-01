'use client';

import React, { useState, useEffect, useRef } from 'react';
import { formatDateTimeLocalInBangladesh, parseDateTimeInBangladesh } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  FileText,
  Plus,
  ExternalLink,
  CheckCircle,
  AlertCircle,
  Clock,
  Search,
  CheckSquare,
  ShieldAlert,
  Eye,
  Flag,
  Ban,
  X,
  Filter,
  Sparkles,
  Loader2,
} from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export default function AllNewsPage() {
  const { user } = useAuth();
  const isWorker = user?.role === 'WORKER';
  const canReview = user?.role === 'SUPER_ADMIN' || user?.role === 'MANAGER';

  const [newsList, setNewsList] = useState<any[]>([]);
  const [newspapers, setNewspapers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Submit News form state
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isAutoFilled, setIsAutoFilled] = useState(false);
  const [metadataError, setMetadataError] = useState('');
  const [newspaperId, setNewspaperId] = useState('');
  const [title, setTitle] = useState('');
  const [newsUrl, setNewsUrl] = useState('');
  const metadataTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const metadataRequestId = useRef(0);
  const [category, setCategory] = useState('National');
  const [publishedAt, setPublishedAt] = useState(() => formatDateTimeLocalInBangladesh(new Date()));
  const [notes, setNotes] = useState('');

  // Review modal state for Admin / Manager
  const [actionModal, setActionModal] = useState<{ id: string; mode: 'flag' | 'revoke'; title: string } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchData = async () => {
    try {
      let query = `?search=${encodeURIComponent(search)}`;
      if (statusFilter) query += `&status=${statusFilter}`;

      const [nRes, npRes] = await Promise.all([
        apiRequest(`/submissions/news${query}`),
        apiRequest('/newspapers?activeOnly=true'),
      ]);

      if (nRes.success && nRes.data) {
        setNewsList(nRes.data.items || []);
      }
      if (npRes.success) {
        setNewspapers(npRes.data || []);
        if (npRes.data?.length > 0 && !newspaperId) {
          setNewspaperId(npRes.data[0]._id);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [search, statusFilter]);

  useEffect(() => () => {
    if (metadataTimer.current) clearTimeout(metadataTimer.current);
    metadataRequestId.current += 1;
  }, []);

  useEffect(() => {
    if (!isWorker) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('submit') !== '1') return;

    setIsSubmitOpen(true);
    params.delete('submit');
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }, [isWorker]);

  const handleOpenSubmit = () => {
    metadataRequestId.current += 1;
    if (metadataTimer.current) clearTimeout(metadataTimer.current);
    setIsSubmitOpen(true);
    setTitle('');
    setNewsUrl('');
    setIsAutoFilled(false);
    setMetadataError('');
    setIsExtracting(false);
    setPublishedAt(formatDateTimeLocalInBangladesh(new Date()));
  };

  const fetchMetadata = async (targetUrl: string, requestId: number) => {
    if (!isHttpUrl(targetUrl)) return;
    setIsExtracting(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await apiRequest(`/submissions/metadata?url=${encodeURIComponent(targetUrl)}`, {
        signal: controller.signal,
      });
      if (requestId !== metadataRequestId.current) return;
      if (res.success && res.data?.title?.trim()) {
        setTitle(res.data.title.trim());
        setIsAutoFilled(true);
        setMetadataError('');
        if (res.data.publishedAt) {
          setPublishedAt(formatDateTimeLocalInBangladesh(res.data.publishedAt));
        }
        // Auto-match newspaper portal if websiteUrl matches
        try {
          const parsed = new URL(targetUrl);
          const matched = newspapers.find((np) => {
            if (!np.websiteUrl) return false;
            const npHost = (np.websiteUrl.startsWith('http') ? new URL(np.websiteUrl).hostname : np.websiteUrl).toLowerCase().replace(/^www\./, '');
            return parsed.hostname.toLowerCase().includes(npHost);
          });
          if (matched) {
            setNewspaperId(matched._id);
          }
        } catch {
          // Ignore URL parsing errors
        }
      } else {
        setIsAutoFilled(false);
        setMetadataError('Could not read the real article title. Check that the link is public or enter the title manually.');
      }
    } catch (err) {
      if (requestId !== metadataRequestId.current) return;
      console.error('Metadata auto-fill error:', err);
      setIsAutoFilled(false);
      setMetadataError('Could not fetch the article title. Check the link and try again.');
    } finally {
      clearTimeout(timeout);
      if (requestId === metadataRequestId.current) setIsExtracting(false);
    }
  };

  const handleNewsUrlChange = (value: string) => {
    setNewsUrl(value);
    setMetadataError('');
    if (metadataTimer.current) clearTimeout(metadataTimer.current);

    const requestId = ++metadataRequestId.current;
    if (isAutoFilled) {
      setTitle('');
      setIsAutoFilled(false);
    }

    const targetUrl = value.trim();
    if (!isHttpUrl(targetUrl)) {
      setIsExtracting(false);
      return;
    }

    setIsExtracting(true);
    metadataTimer.current = setTimeout(() => {
      void fetchMetadata(targetUrl, requestId);
    }, 600);
  };

  const handleSubmitNews = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setIsSubmitting(true);

    try {
      const publishedDate = parseDateTimeInBangladesh(publishedAt);
      if (!publishedDate) throw new Error('Enter a valid Published Date & Time.');

      const res = await apiRequest('/submissions/news', {
        method: 'POST',
        body: JSON.stringify({
          newspaperId,
          title,
          newsUrl,
          category,
          publishedAt: publishedDate.toISOString(),
          notes,
        }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'News submitted and INSTANTLY AUTO-APPROVED! Daily target progress has been updated.',
        });
        setIsSubmitOpen(false);
        setTitle('');
        setNewsUrl('');
        setIsAutoFilled(false);
        setNotes('');
        fetchData();
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Submission failed. Please check inputs or duplicate URL.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An unexpected error occurred.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReviewAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setIsActionLoading(true);

    try {
      const endpoint = `/submissions/news/${actionModal.id}/${actionModal.mode}`;
      const res = await apiRequest(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ reason: actionReason }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `Submission ${actionModal.mode === 'flag' ? 'flagged' : 'revoked'} successfully.`,
        });
        setActionModal(null);
        setActionReason('');
        fetchData();
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Action failed. Please try again.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Action failed',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const filteredNews = newsList.filter((item) => {
    if (categoryFilter && item.category !== categoryFilter) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="News Submissions"
        description="Instant automatic approval system — all valid submissions are immediately counted."
        eyebrow="News workflow"
        icon={FileText}
      >
        {isWorker ? (
          <button
            onClick={handleOpenSubmit}
            className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#134E4A] shadow-sm transition-all hover:bg-indigo-50 active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Submit News Article</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-indigo-100">
            <Eye className="h-3.5 w-3.5 text-white" />
            <span>Review & Monitoring Mode</span>
          </div>
        )}
      </PageHero>

      {/* Alert banner about Instant Approval */}
      <div className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-blue-50 to-white p-4 text-xs font-medium text-indigo-900 shadow-sm">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#134E4A] to-[#14B8A6] text-white shadow-md shadow-indigo-500/20">
          <CheckCircle className="h-5 w-5" />
        </span>
        <div>
          <strong className="font-bold">Instant Automatic Approval is Active:</strong> There is no manual waiting queue.
          When submitted, records are marked as <span className="underline font-bold">AUTO_APPROVED</span> and immediately
          reflect on worker productivity and targets.
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-2xl border p-4 text-xs font-semibold shadow-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-800'
              : 'border-rose-200 bg-gradient-to-r from-rose-50 to-red-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-70"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Submit Form Modal - Workers Only */}
      {isWorker && isSubmitOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] ring-1 ring-slate-200/70">
            <div className="mb-5 flex items-center justify-between border-b border-indigo-100 pb-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#134E4A] to-[#14B8A6] text-white shadow-md shadow-indigo-500/20">
                  <FileText className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Submit News Article</h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">Share a published article for instant approval.</p>
                </div>
              </div>
              <button onClick={() => setIsSubmitOpen(false)} className="rounded-xl bg-slate-100 p-2 text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitNews} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">News Article URL</label>
                  {isExtracting && (
                    <span className="flex items-center gap-1 text-[11px] text-[#0D9488] font-semibold animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Auto-fetching title & date...
                    </span>
                  )}
                  {!isExtracting && isAutoFilled && (
                    <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <Sparkles className="w-3 h-3" />
                      Auto-filled
                    </span>
                  )}
                </div>
                <input
                  type="url"
                  required
                  value={newsUrl}
                  onChange={(e) => handleNewsUrlChange(e.target.value)}
                  placeholder="Paste article URL e.g. https://www.prothomalo.com/bangladesh/..."
                  className="w-full rounded-xl border border-indigo-100 bg-[#F8FAFC] px-3 py-2.5 text-xs outline-none transition focus:border-[#0D9488] focus:bg-white focus:ring-4 focus:ring-indigo-100"
                />
                <p className={`mt-1 text-[11px] ${metadataError ? 'text-amber-700' : 'text-slate-400'}`}>
                  {metadataError || 'Paste the link to automatically extract Headline and Published Date & Time.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Newspaper Portal</label>
                <select
                  required
                  value={newspaperId}
                  onChange={(e) => setNewspaperId(e.target.value)}
                  className="w-full rounded-xl border border-indigo-100 bg-white px-3 py-2.5 text-xs outline-none transition focus:border-[#0D9488] focus:ring-4 focus:ring-indigo-100"
                >
                  {newspapers.map((np) => (
                    <option key={np._id} value={np._id}>
                      {np.name} ({np.websiteUrl})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">News Article Title</label>
                  {isAutoFilled && (
                    <span className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider">Auto-filled</span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setIsAutoFilled(false);
                    setMetadataError('');
                  }}
                  placeholder="Headline of the published news article (auto-filled from URL)"
                  className="w-full rounded-xl border border-indigo-100 bg-indigo-50/50 px-3 py-2.5 text-xs outline-none transition focus:border-[#0D9488] focus:bg-white focus:ring-4 focus:ring-indigo-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-indigo-100 bg-white px-3 py-2.5 text-xs outline-none transition focus:border-[#0D9488] focus:ring-4 focus:ring-indigo-100"
                  >
                    <option value="National">National</option>
                    <option value="Politics">Politics</option>
                    <option value="Economy & Business">Economy & Business</option>
                    <option value="International">International</option>
                    <option value="Sports">Sports</option>
                    <option value="Entertainment">Entertainment</option>
                    <option value="Technology">Technology</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 uppercase">Published Date & Time</label>
                    <span className="text-[10px] text-[#0D9488] font-bold uppercase tracking-wider">Auto-filled</span>
                  </div>
                  <input
                    type="datetime-local"
                    required
                    value={publishedAt}
                    onChange={(e) => setPublishedAt(e.target.value)}
                    className="w-full rounded-xl border border-indigo-100 bg-[#F8FAFC] px-3 py-2.5 text-xs outline-none transition focus:border-[#0D9488] focus:bg-white focus:ring-4 focus:ring-indigo-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Notes / Context (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any additional notes or byline details"
                  className="w-full rounded-xl border border-indigo-100 bg-[#F8FAFC] px-3 py-2.5 text-xs outline-none transition focus:border-[#0D9488] focus:bg-white focus:ring-4 focus:ring-indigo-100"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#134E4A] to-[#14B8A6] py-3 text-xs font-bold text-white shadow-lg shadow-indigo-500/20 transition-all hover:brightness-110 disabled:opacity-50"
              >
                {isSubmitting ? 'Submitting & Approving...' : 'Submit & Instant Auto-Approve'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Flag / Revoke Action Modal for Admin & Manager */}
      {actionModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] ring-1 ring-slate-200/70">
            <div className="mb-5 flex items-center justify-between border-b border-amber-100 pb-4">
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-2xl text-white shadow-md ${
                  actionModal.mode === 'flag'
                    ? 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/20'
                    : 'bg-gradient-to-br from-[#FB4568] to-[#D62F67] shadow-rose-500/20'
                }`}>
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  {actionModal.mode === 'flag' ? 'Flag News for Investigation' : 'Revoke News Submission'}
                </h3>
              </div>
              <button onClick={() => setActionModal(null)} className="rounded-xl bg-slate-100 p-2 text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-600">✕</button>
            </div>
            <p className="text-xs text-slate-500 mb-2 font-medium">
              Article: <span className="font-bold text-slate-800">"{actionModal.title}"</span>
            </p>
            <p className="text-xs text-slate-400 mb-4">
              {actionModal.mode === 'flag'
                ? 'Flagged news remains in active statistics pending review.'
                : 'Revoking immediately removes this news from worker productivity and targets.'}
            </p>
            <form onSubmit={handleReviewAction} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Reason (Required)</label>
                <textarea
                  rows={3}
                  required
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Explain why this article is being flagged or revoked..."
                  className="w-full rounded-xl border border-amber-100 bg-[#F8FAFC] px-3 py-2.5 text-xs outline-none transition focus:border-[#0D9488] focus:bg-white focus:ring-4 focus:ring-indigo-100"
                />
              </div>
              <button
                type="submit"
                disabled={isActionLoading}
                className={`w-full rounded-xl py-3 text-xs font-bold text-white shadow-md transition-all hover:brightness-110 disabled:opacity-50 ${
                  actionModal.mode === 'flag'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 shadow-amber-500/20'
                    : 'bg-gradient-to-r from-[#FB4568] to-[#D62F67] shadow-rose-500/20'
                }`}
              >
                {isActionLoading ? 'Processing...' : `Confirm ${actionModal.mode === 'flag' ? 'Flag' : 'Revocation'}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Filter and Table Card */}
      <div className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
        <div className="flex flex-col items-center justify-between gap-4 border-b border-indigo-100 bg-gradient-to-r from-indigo-50/80 via-white to-blue-50/70 p-4 md:flex-row">
          <div className="relative max-w-md w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by news title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-indigo-100 bg-white py-2.5 pl-9 pr-4 text-xs outline-none transition-all focus:border-[#0D9488] focus:ring-4 focus:ring-indigo-100"
            />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            {/* Category filter */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="cursor-pointer rounded-xl border border-indigo-100 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none shadow-sm focus:border-[#0D9488] focus:ring-4 focus:ring-indigo-100"
            >
              <option value="">All Categories</option>
              <option value="National">National</option>
              <option value="Politics">Politics</option>
              <option value="Economy & Business">Economy & Business</option>
              <option value="International">International</option>
              <option value="Sports">Sports</option>
              <option value="Entertainment">Entertainment</option>
              <option value="Technology">Technology</option>
            </select>

            {/* Status filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="cursor-pointer rounded-xl border border-indigo-100 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none shadow-sm focus:border-[#0D9488] focus:ring-4 focus:ring-indigo-100"
            >
              <option value="">All Statuses</option>
              <option value="AUTO_APPROVED">Auto Approved</option>
              <option value="FLAGGED">Flagged</option>
              <option value="REVOKED">Revoked</option>
            </select>

            <span className="whitespace-nowrap rounded-full bg-gradient-to-r from-[#134E4A] to-[#14B8A6] px-3 py-2 text-xs font-bold text-white shadow-sm">
              {filteredNews.length} Records
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] text-[11px] font-bold uppercase tracking-wider text-white">
                <th className="py-3 px-4">Headline & Link</th>
                <th className="py-3 px-4">Portal & Category</th>
                <th className="py-3 px-4">Worker</th>
                <th className="py-3 px-4">Published At</th>
                <th className="py-3 px-4">Status</th>
                {canReview && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading || filteredNews.length === 0 ? (
                <tr>
                  <td colSpan={canReview ? 6 : 5} className="p-8 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-6 text-indigo-700">
                      {loading ? <Loader2 className="mb-2 h-6 w-6 animate-spin" /> : <FileText className="mb-2 h-6 w-6" />}
                      <span className="text-xs font-semibold">
                        {loading ? 'Loading news submissions...' : 'No news submissions found.'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredNews.map((item) => {
                  let badgeClass = 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-transparent';
                  if (item.status === 'FLAGGED') badgeClass = 'bg-gradient-to-r from-amber-400 to-orange-500 text-white border-transparent';
                  if (item.status === 'REVOKED') badgeClass = 'bg-gradient-to-r from-[#FB4568] to-[#D62F67] text-white border-transparent';

                  return (
                    <tr key={item._id} className="transition-colors hover:bg-gradient-to-r hover:from-indigo-50/70 hover:to-blue-50/30">
                      <td className="py-3 px-4 max-w-sm">
                        <p className="font-bold text-slate-800 line-clamp-1">{item.title}</p>
                        <a
                          href={item.newsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-[#0D9488] hover:underline flex items-center gap-1 mt-0.5"
                        >
                          <span className="truncate max-w-[220px]">{item.newsUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-800 block">{item.newspaperId?.name || 'Newspaper'}</span>
                        <span className="text-[10px] text-slate-400 font-semibold">{item.category || 'General'}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-800">{item.workerId?.name || 'Worker'}</span>
                        <p className="text-[10px] text-slate-400">{item.workerId?.email}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-[11px]">
                        {new Date(item.publishedAt).toLocaleString([], {
                          timeZone: 'Asia/Dhaka',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm ${badgeClass}`}>
                          {item.status}
                        </span>
                      </td>
                      {canReview && (
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {item.status !== 'REVOKED' && (
                              <>
                                {item.status !== 'FLAGGED' && (
                                  <button
                                    onClick={() => setActionModal({ id: item._id, mode: 'flag', title: item.title })}
                                    className="cursor-pointer rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:brightness-110"
                                    title="Flag submission"
                                  >
                                    Flag
                                  </button>
                                )}
                                <button
                                  onClick={() => setActionModal({ id: item._id, mode: 'revoke', title: item.title })}
                                  className="cursor-pointer rounded-lg bg-gradient-to-r from-[#FB4568] to-[#D62F67] px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:brightness-110"
                                  title="Revoke submission"
                                >
                                  Revoke
                                </button>
                              </>
                            )}
                            {item.status === 'REVOKED' && (
                              <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[10px] font-bold text-rose-700">Revoked</span>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

