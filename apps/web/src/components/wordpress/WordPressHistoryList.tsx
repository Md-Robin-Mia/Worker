'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { canUserEditWordPressBroadcast, type IWordPressBroadcast } from '@newswork/shared';
import { PaginationControls } from '@/components/ui/PaginationControls';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Pencil,
  Search,
  Trash2,
} from 'lucide-react';

const HISTORY_PAGE_SIZE = 10;

interface WordPressHistoryListProps {
  history: IWordPressBroadcast[];
  currentUserId?: string;
  currentUserRole?: string;
  deletingId?: string | null;
  onEditBroadcast?: (broadcast: IWordPressBroadcast) => void;
  onDeleteBroadcast?: (broadcast: IWordPressBroadcast) => void;
}

export function WordPressHistoryList({
  history,
  currentUserId,
  currentUserRole,
  deletingId,
  onEditBroadcast,
  onDeleteBroadcast,
}: WordPressHistoryListProps) {
  const [expandedId, setExpandedId] = useState<string | null>(
    history[0]?._id ?? null,
  );
  const [search, setSearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'edited' | 'partial' | 'failed'>('all');
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedUrlKey, setCopiedUrlKey] = useState<string | null>(null);

  const filterCounts = useMemo(() => {
    let edited = 0;
    let partial = 0;
    let failed = 0;
    for (const item of history) {
      if ((item.editCount || 0) > 0) edited += 1;
      if (item.publishedCount > 0 && item.publishedCount < item.totalSites) partial += 1;
      if (item.failedCount > 0 || item.publishedCount === 0) failed += 1;
    }
    return { edited, partial, failed };
  }, [history]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (historyFilter === 'edited' && !(item.editCount && item.editCount > 0)) return false;
      if (
        historyFilter === 'partial' &&
        !(item.publishedCount > 0 && item.publishedCount < item.totalSites)
      ) {
        return false;
      }
      if (historyFilter === 'failed' && !(item.failedCount > 0 || item.publishedCount === 0)) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.creditWorkerName || item.authorName || '').toLowerCase().includes(q)
      );
    });
  }, [history, search, historyFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredHistory.length / HISTORY_PAGE_SIZE));
  useEffect(() => {
    setPage(1);
  }, [search, historyFilter]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedHistory = useMemo(
    () =>
      filteredHistory.slice(
        (page - 1) * HISTORY_PAGE_SIZE,
        page * HISTORY_PAGE_SIZE,
      ),
    [filteredHistory, page],
  );

  const handleCopyLinks = async (item: IWordPressBroadcast) => {
    const links = item.results
      .map((r) => r.publishedUrl)
      .filter((url): url is string => Boolean(url));
    if (links.length === 0 || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(links.join('\n'));
      setCopiedId(item._id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === item._id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const handleCopySingleUrl = async (key: string, url: string) => {
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrlKey(key);
      setTimeout(() => {
        setCopiedUrlKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard blocked
    }
  };

  if (history.length === 0) {
    return (
      <div className="rounded-[24px] border border-slate-200/80 bg-white/90 px-6 py-14 text-center shadow-[0_16px_44px_-24px_rgba(30,64,175,0.16)] backdrop-blur-xl">
        <h3 className="text-base font-bold text-slate-900">
          No multi-site broadcasts yet
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
          When you publish an article from Compose &amp; Publish, every live link and NewsWork submission status will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-slate-200/80 bg-white/90 p-4 shadow-[0_12px_32px_-20px_rgba(30,64,175,0.16)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative min-w-[200px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search broadcast history"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search broadcasts by headline or category..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/90 bg-slate-100/90 p-1 text-[11px] font-semibold">
            {(
              [
                { id: 'all', label: `All (${history.length})` },
                { id: 'edited', label: `Edited (${filterCounts.edited})` },
                { id: 'partial', label: `Partial (${filterCounts.partial})` },
                { id: 'failed', label: `Has Errors (${filterCounts.failed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryFilter(tab.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 transition-colors whitespace-nowrap ${
                  historyFilter === tab.id
                    ? 'bg-white text-[#172554] shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <span className="text-xs font-semibold text-slate-500 tabular-nums">
          Showing {filteredHistory.length} of {history.length}
        </span>
      </div>

      {filteredHistory.length === 0 ? (
        <div className="rounded-[24px] border border-slate-200/80 bg-white/90 px-6 py-10 text-center shadow-[0_16px_44px_-24px_rgba(30,64,175,0.16)] backdrop-blur-xl">
          <p className="text-xs font-medium text-slate-500">
            No broadcasts match your current search or filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {paginatedHistory.map((item) => {
            const isExpanded = expandedId === item._id;
            const publishedLinksCount = item.results.filter((r) => Boolean(r.publishedUrl)).length;
            const ratio =
              item.totalSites > 0
                ? Math.round((item.publishedCount / item.totalSites) * 100)
                : 0;
            const barColor =
              ratio === 100
                ? 'bg-emerald-500'
                : ratio === 0
                  ? 'bg-rose-500'
                  : 'bg-[#4E6BFF]';

            return (
              <article
                key={item._id}
                className="overflow-hidden rounded-[22px] border border-slate-200/80 bg-white/90 shadow-[0_12px_32px_-22px_rgba(30,64,175,0.16)] backdrop-blur-xl transition hover:border-indigo-200/80"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedId(isExpanded ? null : item._id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-slate-50/70"
                >
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-sm font-bold text-slate-900">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums">
                      {item.category}
                      <span aria-hidden="true"> · </span>
                      {item.creditWorkerName || item.authorName || 'Team Member'}
                      <span aria-hidden="true"> · </span>
                      {new Date(item.createdAt).toLocaleString('en-US', {
                        timeZone: 'Asia/Dhaka',
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                      {(item.editCount || 0) > 0 && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span className="font-semibold text-[#2D49D8]">
                            Edited {item.editCount}×
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-4">
                    <div className="w-32 text-right text-xs tabular-nums">
                      <p className="font-bold text-slate-900">
                        {item.publishedCount}/{item.totalSites} published
                      </p>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${ratio}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[11px] font-medium text-emerald-700">
                        {item.submittedCount} auto-submitted
                      </p>
                    </div>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="border-t border-slate-200/70 bg-slate-50/50 px-5 py-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600 tabular-nums">
                        {publishedLinksCount} live URL(s) generated
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {onEditBroadcast &&
                          item.publishedCount > 0 &&
                          canUserEditWordPressBroadcast(
                            { id: currentUserId || '', role: currentUserRole || '' },
                            item,
                          ) && (
                            <button
                              type="button"
                              onClick={() => onEditBroadcast(item)}
                              disabled={deletingId === item._id}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit &amp; Update</span>
                            </button>
                          )}
                        {onDeleteBroadcast &&
                          canUserEditWordPressBroadcast(
                            { id: currentUserId || '', role: currentUserRole || '' },
                            item,
                          ) && (
                            <button
                              type="button"
                              onClick={() => onDeleteBroadcast(item)}
                              disabled={deletingId === item._id}
                              aria-label={`Delete "${item.title}" from WordPress sites`}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 shadow-xs transition hover:bg-rose-100 hover:border-rose-300 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{deletingId === item._id ? 'Deleting...' : 'Delete'}</span>
                            </button>
                          )}
                        {publishedLinksCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleCopyLinks(item)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 whitespace-nowrap"
                          >
                            {copiedId === item._id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span>Copied All Links</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 text-[#2D49D8]" />
                                <span>Copy All Links</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                            <th className="py-2.5 pl-4 pr-4">Website</th>
                            <th className="py-2.5 pr-4">WordPress Link</th>
                            <th className="py-2.5 pr-4">Submission Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {item.results.map((res) => {
                            const urlKey = `${item._id}-${res.siteId}`;
                            return (
                              <tr key={res.siteId} className="hover:bg-slate-50/70">
                                <td className="py-2.5 pl-4 pr-4 font-semibold text-slate-900">
                                  {res.siteName}
                                </td>
                                <td className="py-2.5 pr-4">
                                  {res.publishedUrl ? (
                                    <div className="flex items-center gap-2">
                                      <a
                                        href={res.publishedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex max-w-[320px] items-center gap-1 truncate font-medium text-[#2D49D8] hover:underline"
                                      >
                                        <span className="truncate">{res.publishedUrl}</span>
                                        <ExternalLink className="h-3 w-3 shrink-0" />
                                      </a>
                                      <button
                                        type="button"
                                        aria-label={`Copy link for ${res.siteName}`}
                                        onClick={() => void handleCopySingleUrl(urlKey, res.publishedUrl!)}
                                        className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                                      >
                                        {copiedUrlKey === urlKey ? (
                                          <Check className="h-3 w-3 text-emerald-600" />
                                        ) : (
                                          <Copy className="h-3 w-3" />
                                        )}
                                      </button>
                                    </div>
                                  ) : res.wpStatus === 'deleted' ? (
                                    <span className="font-medium text-slate-500">
                                      Removed from WordPress
                                    </span>
                                  ) : (
                                    <span className="text-rose-700">
                                      {res.publishError || 'Failed'}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 pr-4">
                                  <span
                                    className={
                                      res.submitSuccess
                                        ? 'font-semibold text-emerald-700'
                                        : 'text-slate-600'
                                    }
                                  >
                                    {res.submitMessage ||
                                      (res.submitSuccess ? 'Submitted' : 'Not submitted')}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {filteredHistory.length > HISTORY_PAGE_SIZE && (
        <div className="overflow-hidden rounded-[20px] border border-slate-200/80 bg-white/95 shadow-[0_12px_32px_-22px_rgba(30,64,175,0.16)]">
          <PaginationControls
            page={page}
            pageSize={HISTORY_PAGE_SIZE}
            totalItems={filteredHistory.length}
            onPageChange={setPage}
            className="border-t-0"
          />
        </div>
      )}
    </div>
  );
}
