'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest, getApiBaseUrl } from '@/lib/api';
import {
  BarChart3,
  Download,
  Printer,
  Newspaper,
  Facebook,
  FileCheck2,
  Ban,
  AlertCircle,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

interface CategoryItem {
  _id?: string | null;
  count?: number;
}

const DEFAULT_VISIBLE_CATEGORIES = 6;

function CategoryBreakdownCard({
  title,
  subtitle,
  icon: Icon,
  items,
  loading,
  emptyText,
  defaultLabel,
  unitLabel,
  countColorClass,
  barColorClass,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  items: CategoryItem[];
  loading: boolean;
  emptyText: string;
  defaultLabel: string;
  unitLabel: string;
  countColorClass: string;
  barColorClass: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const sortedItems = React.useMemo(
    () =>
      [...items].sort((a, b) => Number(b?.count || 0) - Number(a?.count || 0)),
    [items],
  );

  const maxCount = Math.max(
    1,
    ...sortedItems.map((item) => Number(item?.count || 0)),
  );
  const hasOverflow = sortedItems.length > DEFAULT_VISIBLE_CATEGORIES;
  const visibleItems =
    expanded || !hasOverflow
      ? sortedItems
      : sortedItems.slice(0, DEFAULT_VISIBLE_CATEGORIES);

  return (
    <section className="overflow-hidden rounded-[22px] border border-white/80 bg-white/75 shadow-[0_18px_40px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
      <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-4 py-3 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
        />
        <div className="relative flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-extrabold text-white">{title}</h2>
              <p className="truncate text-[11px] text-blue-100">{subtitle}</p>
            </div>
          </div>
          {!loading && sortedItems.length > 0 && (
            <span className="shrink-0 rounded-lg border border-white/25 bg-white/15 px-2 py-0.5 text-[11px] font-bold tabular-nums text-white backdrop-blur-md">
              {sortedItems.length}
            </span>
          )}
        </div>
      </div>

      <div className="bg-gradient-to-b from-[#EEF2FF]/75 via-white/85 to-[#EEF2FF]/50 p-3 text-xs backdrop-blur-xl">
        {loading ? (
          <div className="space-y-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-9 animate-pulse rounded-lg border border-white/80 bg-indigo-100/50"
              />
            ))}
          </div>
        ) : sortedItems.length === 0 ? (
          <p className="rounded-xl border border-dashed border-indigo-200 bg-white/75 p-5 text-center font-medium text-slate-500">
            {emptyText}
          </p>
        ) : (
          <>
            <div
              className={`space-y-1.5 ${
                expanded
                  ? 'max-h-[360px] overflow-y-auto pr-1 print:max-h-none print:overflow-visible'
                  : ''
              }`}
            >
              {visibleItems.map((item, idx) => {
                const count = Number(item.count || 0);
                const pct = Math.max(4, Math.round((count / maxCount) * 100));
                return (
                  <div
                    key={`${item._id || defaultLabel}-${idx}`}
                    className="rounded-lg border border-white/90 bg-white/90 px-3 py-2 shadow-[0_4px_14px_-10px_rgba(45,73,216,0.2)] backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-slate-800">
                        {item._id || defaultLabel}
                      </span>
                      <span
                        className={`shrink-0 font-extrabold tabular-nums ${countColorClass}`}
                      >
                        {count.toLocaleString()} {unitLabel}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-indigo-100/80">
                      <div
                        className={`h-full rounded-full ${barColorClass}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {hasOverflow && (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-indigo-200/80 bg-white/80 px-3 py-1.5 text-[11px] font-bold text-[#2D49D8] transition hover:bg-indigo-50/90 print:hidden"
              >
                {expanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" />
                    <span>Show less</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" />
                    <span>
                      Show all {sortedItems.length} categories (+
                      {sortedItems.length - DEFAULT_VISIBLE_CATEGORIES} more)
                    </span>
                  </>
                )}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export default function ReportsPage() {
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/reports')
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) setReportData(res.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadCSV = async () => {
    setExportError(null);
    setIsExporting(true);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const res = await fetch(`${getApiBaseUrl()}/reports/export`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) {
        setExportError(`Export failed (HTTP ${res.status}). Please try again.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'newswork-report.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setExportError(err?.message || 'Failed to download CSV report.');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const summary = reportData?.summary || {
    totalWorks: 0,
    totalNews: 0,
    totalVideos: 0,
    revokedCount: 0,
  };

  const summaryCards = [
    {
      label: 'Total Work Submissions',
      value: summary.totalWorks,
      icon: FileCheck2,
      gradient: 'from-[#172554] via-[#24418C] to-[#4E6BFF] shadow-blue-900/15',
    },
    {
      label: 'Total Approved News',
      value: summary.totalNews,
      icon: Newspaper,
      gradient: 'from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20',
    },
    {
      label: 'Total Approved Videos',
      value: summary.totalVideos,
      icon: Facebook,
      gradient: 'from-[#8B5CF6] via-[#7C3AED] to-[#6D28D9] shadow-purple-500/20',
    },
    {
      label: 'Revoked Submissions',
      value: summary.revokedCount,
      icon: Ban,
      gradient: 'from-[#F43F5E] via-[#E11D48] to-[#BE123C] shadow-rose-500/20',
    },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Reports & Analytics"
        description="Export organization productivity logs, department metrics, and audit summaries."
        eyebrow="Insights & exports"
        icon={BarChart3}
      >
        <button
          type="button"
          onClick={handleDownloadCSV}
          disabled={isExporting}
          className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 disabled:opacity-60 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>{isExporting ? 'Exporting...' : 'Export CSV'}</span>
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 whitespace-nowrap"
        >
          <Printer className="h-4 w-4" />
          <span>Print Report</span>
        </button>
      </PageHero>

      {exportError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            {exportError}
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setExportError(null)}
            className="rounded-lg p-1 hover:bg-rose-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`relative flex flex-col justify-between overflow-hidden rounded-[22px] border border-white/35 bg-gradient-to-br p-4 text-white shadow-[0_14px_32px_-12px_rgba(30,41,59,0.28),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl sm:p-5 ${card.gradient}`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 via-white/[0.04] to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-5 -top-5 h-24 w-24 rounded-full bg-white/15 blur-xl"
              />
              <div className="relative flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold leading-tight text-white/95 sm:text-xs">
                  {card.label}
                </span>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md sm:h-9 sm:w-9">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="relative mt-3 text-2xl font-black leading-none tracking-tight tabular-nums text-white sm:text-3xl">
                {loading ? '—' : Number(card.value || 0).toLocaleString()}
              </p>
            </div>
          );
        })}
      </div>

      {/* Breakdown Tables */}
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
        <CategoryBreakdownCard
          title="News Publications by Category"
          subtitle="Approved article count per beat"
          icon={Newspaper}
          items={Array.isArray(reportData?.newsByCategory) ? reportData.newsByCategory : []}
          loading={loading}
          emptyText="No published news data recorded yet."
          defaultLabel="General"
          unitLabel="Articles"
          countColorClass="text-[#2D49D8]"
          barColorClass="bg-gradient-to-r from-[#2D49D8] to-[#60A5FA]"
        />

        <CategoryBreakdownCard
          title="Facebook Videos by Category"
          subtitle="Approved video count per category"
          icon={Facebook}
          items={Array.isArray(reportData?.videosByCategory) ? reportData.videosByCategory : []}
          loading={loading}
          emptyText="No published video data recorded yet."
          defaultLabel="News"
          unitLabel="Videos"
          countColorClass="text-rose-600"
          barColorClass="bg-gradient-to-r from-rose-500 to-pink-400"
        />
      </div>
    </div>
  );
}
