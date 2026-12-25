'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  detectNewsCategory,
  formatDateTimeLocalInBangladesh,
  matchNewspaperByUrl,
  parseDateTimeInBangladesh,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Link } from '@/i18n/routing';
import {
  FileText,
  Plus,
  Share2,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  Search,
  ShieldAlert,
  Eye,
  Flag,
  Ban,
  X,
  Sparkles,
  Loader2,
} from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { PaginationControls } from '@/components/ui/PaginationControls';

const NEWS_PAGE_SIZE = 10;

function normalizeCandidateUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withProto);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname || !url.hostname.includes('.')) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function formatStatusLabel(status: string): string {
  if (status === 'AUTO_APPROVED') return 'Approved';
  if (status === 'FLAGGED') return 'Flagged';
  if (status === 'REVOKED') return 'Revoked';
  return status;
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
  const [page, setPage] = useState(1);
  const [totalNews, setTotalNews] = useState(0);

  // Submit News form state
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isAutoFilled, setIsAutoFilled] = useState(false);
  const [isPortalAutoSelected, setIsPortalAutoSelected] = useState(false);
  const [isCategoryAutoSelected, setIsCategoryAutoSelected] = useState(false);
  const [isPortalManual, setIsPortalManual] = useState(false);
  const [isCategoryManual, setIsCategoryManual] = useState(false);
  const [metadataError, setMetadataError] = useState('');
  const [newspaperId, setNewspaperId] = useState('');
  const [title, setTitle] = useState('');
  const [newsUrl, setNewsUrl] = useState('');
  const metadataTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const metadataRequestId = useRef(0);
  const portalManualRef = useRef(false);
  const categoryManualRef = useRef(false);
  const [category, setCategory] = useState('National');
  const [publishedAt, setPublishedAt] = useState(() => formatDateTimeLocalInBangladesh(new Date()));
  const [notes, setNotes] = useState('');

  // Review modal state for Admin / Manager
  const [actionModal, setActionModal] = useState<{ id: string; mode: 'flag' | 'revoke'; title: string } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchData = async (targetPage = page) => {
    try {
      let query = `?page=${targetPage}&limit=${NEWS_PAGE_SIZE}&search=${encodeURIComponent(search)}`;
      if (statusFilter) query += `&status=${encodeURIComponent(statusFilter)}`;
      if (categoryFilter) query += `&category=${encodeURIComponent(categoryFilter)}`;

      const [nRes, npRes] = await Promise.all([
        apiRequest(`/submissions/news${query}`),
        apiRequest('/newspapers?activeOnly=true'),
      ]);

      if (nRes.success && nRes.data) {
        const items = nRes.data.items || [];
        setNewsList(items);
        setTotalNews(typeof nRes.data.total === 'number' ? nRes.data.total : items.length);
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
    void fetchData(page);
  }, [search, statusFilter, categoryFilter, page]);

  useEffect(() => {
    const onProfileUpdated = () => void fetchData(page);
    window.addEventListener('newswork:profile-updated', onProfileUpdated);
    return () => window.removeEventListener('newswork:profile-updated', onProfileUpdated);
  }, [search, statusFilter, categoryFilter, page]);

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

  useEffect(() => {
    if (!isSubmitOpen && !actionModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSubmitOpen(false);
        setActionModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSubmitOpen, actionModal]);

  // Re-run portal matching if newspapers finish loading while a URL is already entered
  useEffect(() => {
    const normalized = normalizeCandidateUrl(newsUrl);
    if (!normalized || portalManualRef.current || newspapers.length === 0) return;
    const matched = matchNewspaperByUrl(normalized, newspapers);
    if (matched) {
      setNewspaperId(matched._id);
      setIsPortalAutoSelected(true);
    }
  }, [newspapers, newsUrl]);

  const handleOpenSubmit = () => {
    metadataRequestId.current += 1;
    if (metadataTimer.current) clearTimeout(metadataTimer.current);
    portalManualRef.current = false;
    categoryManualRef.current = false;
    setIsSubmitOpen(true);
    setTitle('');
    setNewsUrl('');
    setCategory('National');
    setIsAutoFilled(false);
    setIsPortalAutoSelected(false);
    setIsCategoryAutoSelected(false);
    setIsPortalManual(false);
    setIsCategoryManual(false);
    setMetadataError('');
    setIsExtracting(false);
    if (newspapers.length > 0 && !newspaperId) {
      setNewspaperId(newspapers[0]._id);
    }
    setPublishedAt(formatDateTimeLocalInBangladesh(new Date()));
  };

  const applyAutoSelections = (
    targetUrl: string,
    extra?: {
      title?: string;
      section?: string;
      description?: string;
      category?: string;
      siteName?: string;
      canonicalUrl?: string;
    },
  ) => {
    if (!portalManualRef.current) {
      const matched = matchNewspaperByUrl(targetUrl, newspapers, {
        canonicalUrl: extra?.canonicalUrl,
        siteName: extra?.siteName,
        title: extra?.title,
      });
      if (matched) {
        setNewspaperId(matched._id);
        setIsPortalAutoSelected(true);
      }
    }

    if (!categoryManualRef.current) {
      const detected = detectNewsCategory({
        url: targetUrl,
        title: extra?.title,
        section: extra?.section,
        description: extra?.description,
      });
      if (extra?.category && !detected.detected) {
        setCategory(extra.category);
        setIsCategoryAutoSelected(true);
      } else if (detected.detected) {
        setCategory(detected.category);
        setIsCategoryAutoSelected(true);
      }
    }
  };

  const fetchMetadata = async (targetUrl: string, requestId: number) => {
    const normalizedUrl = normalizeCandidateUrl(targetUrl);
    if (!normalizedUrl) return;
    setIsExtracting(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await apiRequest(`/submissions/metadata?url=${encodeURIComponent(normalizedUrl)}`, {
        signal: controller.signal,
      });
      if (requestId !== metadataRequestId.current) return;

      const resolvedUrl = res.data?.finalUrl || normalizedUrl;
      const fetchedTitle = res.data?.title?.trim() || '';

      applyAutoSelections(resolvedUrl, {
        title: fetchedTitle,
        section: res.data?.section,
        description: res.data?.description,
        category: res.data?.category,
        siteName: res.data?.siteName,
        canonicalUrl: res.data?.canonicalUrl,
      });

      if (res.success && fetchedTitle) {
        setTitle(fetchedTitle);
        setIsAutoFilled(true);
        setMetadataError('');
        if (res.data.publishedAt) {
          setPublishedAt(formatDateTimeLocalInBangladesh(res.data.publishedAt));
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
    portalManualRef.current = false;
    categoryManualRef.current = false;
    setIsPortalManual(false);
    setIsCategoryManual(false);

    if (isAutoFilled) {
      setTitle('');
      setIsAutoFilled(false);
    }

    const normalizedUrl = normalizeCandidateUrl(value);
    if (!normalizedUrl) {
      setIsPortalAutoSelected(false);
      setIsCategoryAutoSelected(false);
      setIsExtracting(false);
      return;
    }

    // Immediately auto-select Newspaper Portal & URL-based Category without waiting for remote fetch
    setIsPortalAutoSelected(false);
    setIsCategoryAutoSelected(false);
    applyAutoSelections(normalizedUrl);

    setIsExtracting(true);
    metadataTimer.current = setTimeout(() => {
      void fetchMetadata(normalizedUrl, requestId);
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
          message: 'News submitted and instantly approved! Daily target progress has been updated.',
        });
        setIsSubmitOpen(false);
        setTitle('');
        setNewsUrl('');
        setCategory('National');
        setIsAutoFilled(false);
        setIsPortalAutoSelected(false);
        setIsCategoryAutoSelected(false);
        setIsPortalManual(false);
        setIsCategoryManual(false);
        portalManualRef.current = false;
        categoryManualRef.current = false;
        setNotes('');
        setPage(1);
        void fetchData(1);
        window.dispatchEvent(new Event('newswork:notifications-updated'));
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

  const filteredNews = newsList;

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="News Submissions"
        description="Instant automatic approval system — all valid submissions are immediately counted."
        eyebrow="News workflow"
        icon={FileText}
      >
        <Link
          href="/wordpress-publisher"
          className="flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/25 whitespace-nowrap shrink-0"
        >
          <Share2 className="h-4 w-4 shrink-0" />
          <span>WordPress Auto-Post</span>
        </Link>
        {isWorker ? (
          <button
            type="button"
            onClick={handleOpenSubmit}
            className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Submit News Article</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-blue-100 whitespace-nowrap shrink-0">
            <Eye className="h-3.5 w-3.5 text-white shrink-0" />
            <span>Review &amp; Monitoring Mode</span>
          </div>
        )}
      </PageHero>

      <div className="flex items-center gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 text-xs font-medium text-slate-700">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4E6BFF] text-white">
          <CheckCircle2 className="h-4 w-4" />
        </span>
        <div>
          <strong className="font-bold text-slate-900">Instant Automatic Approval is Active:</strong> Valid news submissions immediately count toward daily targets and productivity metrics.
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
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
            aria-label="Dismiss notification"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Submit Form Modal - Workers Only */}
      {isWorker && isSubmitOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-news-title"
          onClick={() => setIsSubmitOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[26px] border border-white/80 bg-white/95 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
          >
            <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-6 py-4 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
              />
              <div className="relative flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                    <FileText className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 id="submit-news-title" className="text-base font-extrabold text-white">
                      Submit News Article
                    </h3>
                    <p className="mt-0.5 text-[11px] text-blue-100/90">
                      Share a published article for instant approval.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setIsSubmitOpen(false)}
                  className="rounded-lg border border-white/25 bg-white/15 p-1.5 text-white transition hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-6">

            <form onSubmit={handleSubmitNews} className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    News Article URL
                  </label>
                  {isExtracting && (
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-[#4E6BFF]">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Auto-fetching title &amp; date...
                    </span>
                  )}
                  {!isExtracting && isAutoFilled && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <Sparkles className="h-3 w-3" />
                      Auto-filled
                    </span>
                  )}
                </div>
                <input
                  type="url"
                  required
                  value={newsUrl}
                  onChange={(e) => handleNewsUrlChange(e.target.value)}
                  onBlur={() => {
                    const normalized = normalizeCandidateUrl(newsUrl);
                    if (normalized && !/^https?:\/\//i.test(newsUrl.trim())) {
                      setNewsUrl(normalized);
                    }
                  }}
                  placeholder="Paste article URL e.g. https://www.prothomalo.com/bangladesh/..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
                <p className={`mt-1 text-[11px] ${metadataError ? 'text-amber-700' : 'text-slate-400'}`}>
                  {metadataError || 'Paste the link to automatically select Portal, Category, Headline, and Published Date & Time.'}
                </p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Newspaper Portal
                  </label>
                  {isPortalAutoSelected && !isPortalManual && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                      <Sparkles className="h-3 w-3" />
                      Auto-selected
                    </span>
                  )}
                </div>
                <select
                  required
                  value={newspaperId}
                  onChange={(e) => {
                    setNewspaperId(e.target.value);
                    portalManualRef.current = true;
                    setIsPortalManual(true);
                    setIsPortalAutoSelected(false);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                >
                  {newspapers.map((np) => (
                    <option key={np._id} value={np._id}>
                      {np.name} ({np.websiteUrl})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    News Article Title
                  </label>
                  {isAutoFilled && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                      Auto-filled
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    setTitle(nextTitle);
                    setIsAutoFilled(false);
                    setMetadataError('');
                    if (!categoryManualRef.current) {
                      const detected = detectNewsCategory({
                        url: newsUrl.trim(),
                        title: nextTitle,
                      });
                      if (detected.detected) {
                        setCategory(detected.category);
                        setIsCategoryAutoSelected(true);
                      }
                    }
                  }}
                  placeholder="Headline of the published news article"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Category
                    </label>
                    {isCategoryAutoSelected && !isCategoryManual && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600">
                        <Sparkles className="h-3 w-3" />
                        Auto-selected
                      </span>
                    )}
                  </div>
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      categoryManualRef.current = true;
                      setIsCategoryManual(true);
                      setIsCategoryAutoSelected(false);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                  >
                    <option value="National">National</option>
                    <option value="Politics">Politics</option>
                    <option value="Economy & Business">Economy &amp; Business</option>
                    <option value="International">International</option>
                    <option value="Sports">Sports</option>
                    <option value="Entertainment">Entertainment</option>
                    <option value="Technology">Technology</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Published Date &amp; Time
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={publishedAt}
                    onChange={(e) => setPublishedAt(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Notes / Context (Optional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any additional notes or byline details"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSubmitOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="cursor-pointer rounded-xl bg-[#4E6BFF] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#3B55E6] disabled:opacity-50"
                >
                  {isSubmitting ? 'Submitting...' : 'Submit & Auto-Approve'}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* Flag / Revoke Action Modal for Admin & Manager */}
      {actionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-news-title"
          onClick={() => setActionModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[24px] border border-white/80 bg-white/95 p-6 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
          >
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border ${
                    actionModal.mode === 'flag'
                      ? 'border-amber-200 bg-amber-50 text-amber-600'
                      : 'border-rose-200 bg-rose-50 text-rose-600'
                  }`}
                >
                  <ShieldAlert className="h-5 w-5" />
                </span>
                <h3 id="review-news-title" className="text-sm font-bold text-slate-900">
                  {actionModal.mode === 'flag' ? 'Flag News for Investigation' : 'Revoke News Submission'}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setActionModal(null)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-2 text-xs font-medium text-slate-600">
              Article: <span className="font-bold text-slate-900">&quot;{actionModal.title}&quot;</span>
            </p>
            <p className="mb-4 text-xs text-slate-400">
              {actionModal.mode === 'flag'
                ? 'Flagged news remains in active statistics pending review.'
                : 'Revoking immediately removes this news from worker productivity and targets.'}
            </p>
            <form onSubmit={handleReviewAction} className="space-y-3">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Reason (Required)
                </label>
                <textarea
                  rows={3}
                  required
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Explain why this article is being flagged or revoked..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActionModal(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isActionLoading}
                  className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition disabled:opacity-50 ${
                    actionModal.mode === 'flag'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {isActionLoading
                    ? 'Processing...'
                    : `Confirm ${actionModal.mode === 'flag' ? 'Flag' : 'Revocation'}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Filter and Table Card */}
      <div className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-4 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl md:p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div className="relative flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div className="relative w-full md:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/75" />
              <input
                type="search"
                aria-label="Search by news title"
                placeholder="Search by news title..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="h-10 w-full rounded-xl border border-white/30 bg-white/15 pl-9 pr-4 text-xs font-medium text-white placeholder:text-white/75 outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 cursor-pointer rounded-xl border border-white/30 bg-white/15 px-3 text-xs font-semibold text-white outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25 [&_option]:text-slate-900"
              >
                <option value="">All Categories</option>
                <option value="National">National</option>
                <option value="Politics">Politics</option>
                <option value="Economy & Business">Economy &amp; Business</option>
                <option value="International">International</option>
                <option value="Sports">Sports</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Technology">Technology</option>
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 cursor-pointer rounded-xl border border-white/30 bg-white/15 px-3 text-xs font-semibold text-white outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25 [&_option]:text-slate-900"
              >
                <option value="">All Statuses</option>
                <option value="AUTO_APPROVED">Approved</option>
                <option value="FLAGGED">Flagged</option>
                <option value="REVOKED">Revoked</option>
              </select>

              <span className="text-xs font-semibold tabular-nums text-blue-100">
                {totalNews.toLocaleString()} Records
              </span>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto bg-gradient-to-b from-[#EEF2FF]/75 via-white/85 to-[#EEF2FF]/50 backdrop-blur-xl">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] text-[11px] font-bold uppercase tracking-[0.06em] text-white">
                <th className="py-3.5 px-5">Headline &amp; Link</th>
                <th className="py-3.5 px-4">Portal &amp; Category</th>
                <th className="py-3.5 px-4">Worker</th>
                <th className="py-3.5 px-4">Published At (BD)</th>
                <th className="py-3.5 px-4">Status</th>
                {canReview && <th className="py-3.5 px-5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-indigo-100/70">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={canReview ? 6 : 5} className="px-5 py-3.5">
                      <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : filteredNews.length === 0 ? (
                <tr>
                  <td colSpan={canReview ? 6 : 5} className="p-12 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center text-slate-500">
                      <FileText className="mb-2 h-8 w-8 text-slate-300" />
                      <span className="text-xs font-semibold">No news submissions found.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredNews.map((item) => {
                  let statusTextClass = 'text-emerald-700';
                  let StatusIcon = CheckCircle2;
                  if (item.status === 'FLAGGED') {
                    statusTextClass = 'text-amber-700';
                    StatusIcon = Flag;
                  } else if (item.status === 'REVOKED') {
                    statusTextClass = 'text-rose-600';
                    StatusIcon = Ban;
                  }

                  return (
                    <tr key={item._id} className="bg-white/75 transition-colors hover:bg-white">
                      <td className="max-w-sm py-3.5 px-5">
                        <p className="line-clamp-1 font-bold text-slate-900">{item.title}</p>
                        <a
                          href={item.newsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#2D49D8] hover:underline"
                        >
                          <span className="max-w-[230px] truncate">{item.newsUrl}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="block font-bold text-slate-900">
                          {item.newspaperId?.name || 'Newspaper'}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          {item.category || 'General'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar
                            src={item.workerId?.avatarUrl}
                            name={item.workerId?.name || 'Worker'}
                            className="h-8 w-8 text-[11px]"
                          />
                          <div className="min-w-0">
                            <span className="block truncate font-semibold text-slate-800">{item.workerId?.name || 'Worker'}</span>
                            <p className="truncate text-[11px] text-slate-400">{item.workerId?.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-[11px] tabular-nums text-slate-500">
                        {(() => {
                          const raw = item.publishedAt || item.submittedAt || item.createdAt;
                          const d = raw ? new Date(raw) : null;
                          return d && !Number.isNaN(d.getTime())
                            ? d.toLocaleString([], {
                                timeZone: 'Asia/Dhaka',
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : '—';
                        })()}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${statusTextClass}`}
                        >
                          <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                          {formatStatusLabel(item.status)}
                        </span>
                      </td>
                      {canReview && (
                        <td className="py-3.5 px-5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {item.status !== 'REVOKED' ? (
                              <>
                                {item.status !== 'FLAGGED' && (
                                  <button
                                    type="button"
                                    onClick={() => setActionModal({ id: item._id, mode: 'flag', title: item.title })}
                                    className="cursor-pointer rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-700 transition hover:bg-amber-100 whitespace-nowrap"
                                  >
                                    Flag
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setActionModal({ id: item._id, mode: 'revoke', title: item.title })}
                                  className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 whitespace-nowrap"
                                >
                                  Revoke
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] font-medium text-slate-400">—</span>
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
        {!loading && (
          <PaginationControls
            page={page}
            pageSize={NEWS_PAGE_SIZE}
            totalItems={totalNews}
            onPageChange={setPage}
          />
        )}
      </div>
    </div>
  );
}
