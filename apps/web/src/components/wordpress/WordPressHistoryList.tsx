'use client';

import React, { useMemo, useState } from 'react';
import { type IWordPressBroadcast } from '@newswork/shared';
import { Check, ChevronDown, ChevronUp, Copy, ExternalLink, Search } from 'lucide-react';

interface WordPressHistoryListProps {
  history: IWordPressBroadcast[];
}

export function WordPressHistoryList({ history }: WordPressHistoryListProps) {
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
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Search broadcast history"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search broadcasts by headline or category..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-[#4E6BFF]"
          />
        </div>
        <span className="text-xs font-medium text-slate-500 tabular-nums">
          {filteredHistory.length} of {history.length} broadcasts
        </span>
      </div>

      {filteredHistory.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center shadow-sm">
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
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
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
                      {new Date(item.createdAt).toLocaleString()}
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
                  <div className="border-t border-slate-100 bg-slate-50/40 px-5 py-4">
                    {publishedLinksCount > 0 && (
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-600 tabular-nums">
                          {publishedLinksCount} live URL(s) generated
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyLinks(item)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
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
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-4 font-semibold">Website</th>
                            <th className="py-2 pr-4 font-semibold">WordPress Link</th>
                            <th className="py-2 font-semibold">Submission Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {item.results.map((res) => (
                            <tr key={res.siteId}>
                              <td className="py-2.5 pr-4 font-semibold text-slate-900">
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
                              <td className="py-2.5">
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
