'use client';

import React, { useMemo, useState } from 'react';
import {
  NEWS_SUBMISSION_CATEGORIES,
  type IWordPressBroadcast,
  type IWordPressSite,
} from '@newswork/shared';
import { Link } from '@/i18n/routing';
import { apiRequest } from '@/lib/api';
import {
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Search,
  Send,
  Settings2,
  XCircle,
} from 'lucide-react';

interface WorkerOption {
  _id?: string;
  id?: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

interface WordPressComposerProps {
  sites: IWordPressSite[];
  workers: WorkerOption[];
  isAdminOrManager: boolean;
  onManageSites: () => void;
  onBroadcastSuccess: (broadcast: IWordPressBroadcast) => void;
  onFeedback: (feedback: { type: 'success' | 'error'; message: string } | null) => void;
}

function formatHost(siteUrl: string): string {
  try {
    return new URL(siteUrl).hostname.replace(/^www\./i, '');
  } catch {
    return siteUrl;
  }
}

function formatHealthText(status?: string): string {
  if (status === 'connected') return 'Connected';
  if (status === 'error') return 'Attention';
  return 'Not tested';
}

export function WordPressComposer({
  sites,
  workers,
  isAdminOrManager,
  onManageSites,
  onBroadcastSuccess,
  onFeedback,
}: WordPressComposerProps) {
  const activeSites = useMemo(() => sites.filter((site) => site.active), [sites]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    activeSites.map((s) => s._id),
  );
  const [hasCustomizedSelection, setHasCustomizedSelection] = useState(false);

  const effectiveSelectedIds = useMemo(() => {
    if (!hasCustomizedSelection) {
      return activeSites.map((s) => s._id);
    }
    const activeSet = new Set(activeSites.map((s) => s._id));
    return selectedIds.filter((id) => activeSet.has(id));
  }, [activeSites, hasCustomizedSelection, selectedIds]);

  const [siteSearch, setSiteSearch] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('National');
  const [postStatus, setPostStatus] = useState<'publish' | 'draft'>('publish');
  const [tagsText, setTagsText] = useState('');
  const [featuredImageUrl, setFeaturedImageUrl] = useState('');
  const [imagePreviewError, setImagePreviewError] = useState(false);
  const [content, setContent] = useState('');
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [creditWorkerId, setCreditWorkerId] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [latestBroadcast, setLatestBroadcast] = useState<IWordPressBroadcast | null>(null);

  const filteredActiveSites = useMemo(() => {
    const q = siteSearch.trim().toLowerCase();
    if (!q) return activeSites;
    return activeSites.filter(
      (s) => s.name.toLowerCase().includes(q) || s.siteUrl.toLowerCase().includes(q),
    );
  }, [activeSites, siteSearch]);

  const wordCount = useMemo(() => {
    const stripped = content.replace(/<[^>]*>/g, ' ').trim();
    return stripped ? stripped.split(/\s+/).length : 0;
  }, [content]);

  const toggleSite = (siteId: string) => {
    const current = new Set(effectiveSelectedIds);
    if (current.has(siteId)) {
      current.delete(siteId);
    } else {
      current.add(siteId);
    }
    setHasCustomizedSelection(true);
    setSelectedIds(Array.from(current));
  };

  const selectAllActive = () => {
    setHasCustomizedSelection(true);
    setSelectedIds(activeSites.map((s) => s._id));
  };

  const clearSelection = () => {
    setHasCustomizedSelection(true);
    setSelectedIds([]);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);

    if (effectiveSelectedIds.length === 0) {
      onFeedback({
        type: 'error',
        message: 'Select at least one WordPress website before publishing.',
      });
      return;
    }

    setIsPublishing(true);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await apiRequest<IWordPressBroadcast>('/wordpress/publish', {
        method: 'POST',
        body: JSON.stringify({
          title,
          content,
          category,
          tags,
          featuredImageUrl: featuredImageUrl.trim(),
          status: postStatus,
          siteIds: effectiveSelectedIds,
          autoSubmit,
          creditWorkerId: creditWorkerId || null,
        }),
      });

      if (res.data) {
        setLatestBroadcast(res.data);
      }

      if (res.success && res.data) {
        onBroadcastSuccess(res.data);
        onFeedback({
          type: 'success',
          message:
            res.message ||
            `Published across ${res.data.publishedCount} WordPress sites.`,
        });
      } else {
        onFeedback({
          type: 'error',
          message: res.message || 'Broadcast failed. Check individual site errors below.',
        });
      }
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: err?.message || 'Unexpected error during broadcast',
      });
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handlePublish}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start"
      >
        {/* Left: Article Composer */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-7">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900">
                Single Post Multi-Site Composer
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Write once and broadcast to all checked WordPress websites simultaneously.
              </p>
            </div>
            <div className="flex w-fit shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPostStatus('publish')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  postStatus === 'publish'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Publish Live
              </button>
              <button
                type="button"
                onClick={() => setPostStatus('draft')}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  postStatus === 'draft'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Save as Draft
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="wp-post-title"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                News Headline / Post Title *
              </label>
              <input
                id="wp-post-title"
                type="text"
                required
                minLength={5}
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter the news article headline..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="wp-post-category"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Category *
                </label>
                <select
                  id="wp-post-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                >
                  {NEWS_SUBMISSION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="wp-post-tags"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Tags (Optional, comma separated)
                </label>
                <input
                  id="wp-post-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="Bangladesh, Breaking News, Dhaka"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="wp-featured-image"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Featured Image URL (Optional)
              </label>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <input
                  id="wp-featured-image"
                  type="url"
                  value={featuredImageUrl}
                  onChange={(e) => {
                    setFeaturedImageUrl(e.target.value);
                    setImagePreviewError(false);
                  }}
                  placeholder="https://example.com/images/news-cover.jpg"
                  className="w-full flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
                {featuredImageUrl.trim() && (
                  <div className="flex h-11 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    {!imagePreviewError ? (
                      <img
                        src={featuredImageUrl}
                        alt="Featured image preview"
                        referrerPolicy="no-referrer"
                        onError={() => setImagePreviewError(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="wp-post-content"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Article Content (Plain text or HTML) *
                </label>
                <span className="text-xs font-medium text-slate-500 tabular-nums">
                  {wordCount} words
                </span>
              </div>
              <textarea
                id="wp-post-content"
                required
                minLength={10}
                rows={10}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write or paste the news article body here..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-6 text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
              />
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <label
                htmlFor="wp-auto-submit"
                className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800"
              >
                <input
                  id="wp-auto-submit"
                  type="checkbox"
                  checked={autoSubmit}
                  onChange={(e) => setAutoSubmit(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#4E6BFF] focus:ring-[#4E6BFF]"
                />
                <span>
                  Auto-submit every published URL to NewsWork Submissions
                </span>
              </label>

              {isAdminOrManager && workers.length > 0 && autoSubmit && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="wp-credit-worker"
                    className="text-xs font-medium text-slate-600 whitespace-nowrap"
                  >
                    Credit Worker:
                  </label>
                  <select
                    id="wp-credit-worker"
                    value={creditWorkerId}
                    onChange={(e) => setCreditWorkerId(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-[#4E6BFF]"
                  >
                    <option value="">Myself</option>
                    {workers.map((w, idx) => {
                      const workerId = String(w.id || w._id || w.email || idx);
                      return (
                        <option key={workerId} value={w.id || w._id || ''}>
                          {w.name}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={isPublishing || effectiveSelectedIds.length === 0}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#4E6BFF] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#3D59E8] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>
                      Publishing across {effectiveSelectedIds.length} WordPress sites...
                    </span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 shrink-0" />
                    <span>
                      {postStatus === 'publish'
                        ? `Publish to ${effectiveSelectedIds.length} Sites${autoSubmit ? ' & Auto-Submit' : ''}`
                        : `Save Draft to ${effectiveSelectedIds.length} Sites`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Right: Target Websites Selector */}
        <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Target WordPress Websites
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {effectiveSelectedIds.length} of {activeSites.length} active sites selected
              </p>
            </div>
            {isAdminOrManager && (
              <button
                type="button"
                onClick={onManageSites}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Settings2 className="h-3.5 w-3.5 shrink-0" />
                <span>Manage Sites</span>
              </button>
            )}
          </div>

          {activeSites.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No active WordPress websites connected yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Add your 17 WordPress sites once (individually or via bulk import) to publish everywhere in one click.
              </p>
              {isAdminOrManager && (
                <button
                  type="button"
                  onClick={onManageSites}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#3D59E8] whitespace-nowrap"
                >
                  <span>Connect WordPress Sites</span>
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    aria-label="Filter target WordPress websites"
                    value={siteSearch}
                    onChange={(e) => setSiteSearch(e.target.value)}
                    placeholder="Filter websites..."
                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-[#4E6BFF]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllActive}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="max-h-[470px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {filteredActiveSites.map((site) => {
                  const checked = effectiveSelectedIds.includes(site._id);
                  const checkboxId = `target-wp-site-${site._id}`;
                  return (
                    <label
                      key={site._id}
                      htmlFor={checkboxId}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                        checked ? 'bg-blue-50/45' : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <input
                          id={checkboxId}
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSite(site._id)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#4E6BFF] focus:ring-[#4E6BFF]"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {site.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {formatHost(site.siteUrl)}
                            <span aria-hidden="true"> · </span>
                            <span
                              className={
                                site.lastStatus === 'connected'
                                  ? 'text-emerald-700 font-medium'
                                  : site.lastStatus === 'error'
                                    ? 'text-rose-700 font-medium'
                                    : 'text-slate-500'
                              }
                            >
                              {formatHealthText(site.lastStatus)}
                            </span>
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-slate-500">
                        {site.linkedNewspaperName || 'Auto portal'}
                      </span>
                    </label>
                  );
                })}
                {filteredActiveSites.length === 0 && (
                  <p className="px-4 py-6 text-center text-xs text-slate-500">
                    No websites match &ldquo;{siteSearch}&rdquo;.
                  </p>
                )}
              </div>
            </div>
          )}
        </aside>
      </form>

      {/* Latest Broadcast Results */}
      {latestBroadcast && (
        <section
          aria-label="Latest broadcast results"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Broadcast Results: {latestBroadcast.title}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                {latestBroadcast.publishedCount} of {latestBroadcast.totalSites} published
                <span aria-hidden="true"> · </span>
                {latestBroadcast.submittedCount} auto-submitted to NewsWork
                <span aria-hidden="true"> · </span>
                {latestBroadcast.failedCount} failed
              </p>
            </div>
            <Link
              href="/submissions/news"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <span>View News Submissions</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            </Link>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">WordPress Site</th>
                  <th className="py-2.5 pr-4 font-semibold">WordPress Status</th>
                  <th className="py-2.5 pr-4 font-semibold">Published Post Link</th>
                  <th className="py-2.5 font-semibold">NewsWork Auto-Submit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestBroadcast.results.map((item) => (
                  <tr key={item.siteId} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-semibold text-slate-900">
                      {item.siteName}
                    </td>
                    <td className="py-3 pr-4">
                      {item.publishSuccess ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Published</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.publishError || 'Failed'}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {item.publishedUrl ? (
                        <a
                          href={item.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-[320px] items-center gap-1 truncate font-medium text-[#4E6BFF] hover:underline"
                        >
                          <span className="truncate">{item.publishedUrl}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3">
                      {item.submitSuccess ? (
                        <span className="font-semibold text-emerald-700">
                          {item.submitMessage || 'Submitted'}
                        </span>
                      ) : (
                        <span className="text-slate-600">
                          {item.submitMessage || (item.publishSuccess ? 'Skipped' : 'Not submitted')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
