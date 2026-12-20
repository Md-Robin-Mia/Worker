'use client';

import React, { useMemo, useState } from 'react';
import { canUserEditWordPressBroadcast, type IWordPressBroadcast } from '@newswork/shared';
import { Check, ChevronDown, ChevronUp, Copy, ExternalLink, Pencil, Search } from 'lucide-react';

interface WordPressHistoryListProps {
  history: IWordPressBroadcast[];
  currentUserId?: string;
  currentUserRole?: string;
  onEditBroadcast?: (broadcast: IWordPressBroadcast) => void;
}

export function WordPressHistoryList({
  history,
  currentUserId,
  currentUserRole,
  onEditBroadcast,
}: WordPressHistoryListProps) {
  const [expandedId, setExpandedId] = useState<string | null>(
    history[0]?._id ?? null,
  );
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.creditWorkerName || item.authorName || '').toLowerCase().includes(q),
    );
  }, [history, search]);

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

  if (history.length === 0) {
    return (
      <div className="rounded-[26px] border border-white/80 bg-white/75 px-6 py-12 text-center shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
        <h3 className="text-base font-bold text-slate-900">
          No multi-site broadcasts yet
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          When you publish an article from Compose &amp; Publish, every live link and NewsWork submission status will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="relative flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-4 text-white shadow-[0_18px_38px_-18px_rgba(45,73,216,0.45),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
        />
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/75" />
          <input
            type="search"
            aria-label="Search broadcast history"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search broadcasts by headline or category..."
            className="w-full rounded-xl border border-white/30 bg-white/20 py-2 pl-9 pr-3 text-xs font-medium text-white placeholder:text-white/75 outline-none backdrop-blur-md transition focus:border-white focus:bg-white/30"
          />
        </div>
        <span className="relative text-xs font-semibold text-blue-100/90 tabular-nums">
          {filteredHistory.length} of {history.length} broadcasts
        </span>
      </div>

      {filteredHistory.length === 0 ? (
        <div className="rounded-[26px] border border-white/80 bg-white/75 px-6 py-10 text-center shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
          <p className="text-xs font-medium text-slate-500">
            No broadcasts match &ldquo;{search}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredHistory.map((item) => {
            const isExpanded = expandedId === item._id;
            const publishedLinksCount = item.results.filter((r) => Boolean(r.publishedUrl)).length;
            return (
              <article
                key={item._id}
                className="overflow-hidden rounded-[22px] border border-white/80 bg-white/75 shadow-[0_14px_34px_-20px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedId(isExpanded ? null : item._id)}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-indigo-50/40"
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
                    <div className="text-right text-xs tabular-nums">
                      <p className="font-bold text-slate-900">
                        {item.publishedCount}/{item.totalSites} published
                      </p>
                      <p className="text-[11px] font-medium text-emerald-700">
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
                  <div className="border-t border-indigo-100/80 bg-gradient-to-b from-[#EEF2FF]/70 via-white/80 to-[#EEF2FF]/45 px-5 py-4">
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
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#4E6BFF] px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#3D59E8] whitespace-nowrap"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>Edit &amp; Update</span>
                            </button>
                          )}
                        {publishedLinksCount > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleCopyLinks(item)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-100 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-indigo-50/50 whitespace-nowrap"
                          >
                            {copiedId === item._id ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                                <span>Copied All Links</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 text-[#4E6BFF]" />
                                <span>Copy All Links</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-indigo-100/80 bg-white/80">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] text-[11px] font-bold uppercase tracking-[0.06em] text-white">
                            <th className="py-2.5 pl-4 pr-4 font-semibold">Website</th>
                            <th className="py-2.5 pr-4 font-semibold">WordPress Link</th>
                            <th className="py-2.5 pr-4 font-semibold">Submission Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-indigo-100/70">
                          {item.results.map((res) => (
                            <tr key={res.siteId} className="hover:bg-indigo-50/35">
                              <td className="py-2.5 pl-4 pr-4 font-semibold text-slate-900">
                                {res.siteName}
                              </td>
                              <td className="py-2.5 pr-4">
                                {res.publishedUrl ? (
                                  <a
                                    href={res.publishedUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex max-w-[340px] items-center gap-1 truncate font-medium text-[#4E6BFF] hover:underline"
                                  >
                                    <span className="truncate">{res.publishedUrl}</span>
                                    <ExternalLink className="h-3 w-3 shrink-0" />
                                  </a>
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
                          ))}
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
    </div>
  );
}
