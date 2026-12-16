'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { IDailyWorkerPerformanceReport } from '@newswork/shared';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api';
import PageHero from '@/components/layout/PageHero';
import {
  buildDailyReportCsv,
  computeDailyReportSummary,
  enrichDailyReportWorkers,
  filterAndSortDailyReportRows,
  shiftIsoDateString,
  type DailyReportSortKey,
  type DailyReportStatusFilter,
} from '@/lib/daily-report-utils';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Minus,
  Newspaper,
  RefreshCw,
  Search,
  Users,
  Video,
} from 'lucide-react';

const numberFormat = new Intl.NumberFormat();

function getDhakaDateInputValue(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'W';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function formatReadableDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export default function DailyReportPage() {
  const t = useTranslations('dailyReport');
  const todayDhaka = useMemo(() => getDhakaDateInputValue(), []);
  const [selectedDate, setSelectedDate] = useState(todayDhaka);
  const [report, setReport] = useState<IDailyWorkerPerformanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<DailyReportStatusFilter>('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [sortKey, setSortKey] = useState<DailyReportSortKey>('completion');

  useEffect(() => {
    let active = true;

    const loadReport = async () => {
      setLoading(true);
      setError(null);
      setReport(null);
      try {
        const response = await apiRequest<IDailyWorkerPerformanceReport>(
          `/reports/daily-performance?date=${encodeURIComponent(selectedDate)}`,
        );
        if (!active) return;
        if (response.success && response.data) {
          setReport(response.data);
        } else {
          setError(response.message || t('loadError'));
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : t('loadError'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadReport();
    return () => {
      active = false;
    };
  }, [selectedDate, reloadKey, t]);

  const enrichedWorkers = useMemo(
    () => enrichDailyReportWorkers(report?.workers ?? []),
    [report?.workers],
  );

  const summary = useMemo(
    () => computeDailyReportSummary(enrichedWorkers),
    [enrichedWorkers],
  );

  const departments = useMemo(() => {
    const unique = new Set<string>();
    enrichedWorkers.forEach((w) => {
      if (w.departmentName) unique.add(w.departmentName);
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [enrichedWorkers]);

  const visibleWorkers = useMemo(
    () =>
      filterAndSortDailyReportRows(enrichedWorkers, {
        searchQuery,
        statusFilter,
        departmentFilter,
        sortKey,
      }),
    [enrichedWorkers, searchQuery, statusFilter, departmentFilter, sortKey],
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' || statusFilter !== 'all' || departmentFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setDepartmentFilter('all');
  };

  const handleExportCsv = () => {
    if (visibleWorkers.length === 0) return;
    const csv = buildDailyReportCsv(report?.date || selectedDate, visibleWorkers);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `daily-worker-report-${report?.date || selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const summaryCards = [
    {
      label: t('workers'),
      value: numberFormat.format(summary.totalWorkers),
      subtext: t('assignedSubtext', {
        assigned: numberFormat.format(summary.assignedWorkers),
      }),
      icon: Users,
      gradient: 'from-[#172554] via-[#24418C] to-[#4E6BFF] shadow-blue-900/15',
    },
    {
      label: t('newsSubmitted'),
      value: numberFormat.format(summary.totalNews),
      subtext:
        summary.totalNewsTarget > 0
          ? t('targetFraction', {
              target: numberFormat.format(summary.totalNewsTarget),
            })
          : t('noTarget'),
      icon: Newspaper,
      gradient: 'from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20',
    },
    {
      label: t('videosUploaded'),
      value: numberFormat.format(summary.totalVideos),
      subtext:
        summary.totalVideoTarget > 0
          ? t('targetFraction', {
              target: numberFormat.format(summary.totalVideoTarget),
            })
          : t('noTarget'),
      icon: Video,
      gradient: 'from-[#F43F5E] via-[#E11D48] to-[#BE123C] shadow-rose-500/20',
    },
    {
      label: t('targetsMet'),
      value: `${numberFormat.format(summary.targetsMetCount)}/${numberFormat.format(summary.assignedWorkers)}`,
      subtext:
        summary.assignedWorkers > 0
          ? t('overallRate', { rate: summary.overallCompletionPercentage })
          : t('noTarget'),
      icon: CheckCircle2,
      gradient: 'from-[#10B981] via-[#059669] to-[#047857] shadow-emerald-500/20',
    },
  ];

  const statusTabs: Array<{
    key: DailyReportStatusFilter;
    label: string;
    count: number;
  }> = [
    { key: 'all', label: t('allStatuses'), count: summary.totalWorkers },
    { key: 'met', label: t('targetMet'), count: summary.targetsMetCount },
    { key: 'in_progress', label: t('inProgress'), count: summary.inProgressCount },
    { key: 'no_target', label: t('noTarget'), count: summary.noTargetCount },
  ];

  const isTodaySelected = selectedDate >= todayDhaka;

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title={t('title')}
        description={t('description')}
        eyebrow={formatReadableDate(selectedDate)}
        icon={CalendarDays}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-white/25 bg-white/10 p-1 backdrop-blur-md">
            <button
              type="button"
              onClick={() => setSelectedDate((prev) => shiftIsoDateString(prev, -1))}
              aria-label={t('previousDay')}
              title={t('previousDay')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              aria-label={t('reportDate')}
              type="date"
              max={todayDhaka}
              value={selectedDate}
              onChange={(event) => {
                if (event.target.value) setSelectedDate(event.target.value);
              }}
              className="h-9 bg-transparent px-2 text-xs font-bold tabular-nums text-white outline-none [color-scheme:dark]"
            />
            <button
              type="button"
              onClick={() =>
                setSelectedDate((prev) => {
                  const next = shiftIsoDateString(prev, 1);
                  return next > todayDhaka ? todayDhaka : next;
                })
              }
              disabled={isTodaySelected}
              aria-label={t('nextDay')}
              title={t('nextDay')}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {!isTodaySelected && (
            <button
              type="button"
              onClick={() => setSelectedDate(todayDhaka)}
              className="inline-flex h-11 shrink-0 items-center rounded-xl border border-white/25 bg-white/15 px-3.5 text-xs font-bold text-white whitespace-nowrap transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
            >
              {t('today')}
            </button>
          )}

          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            disabled={loading}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-white/25 bg-white/15 px-3.5 text-xs font-bold text-white whitespace-nowrap transition hover:bg-white/25 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('refresh')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || visibleWorkers.length === 0}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-xs font-bold text-[#14213D] shadow-sm whitespace-nowrap transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{t('exportCsv')}</span>
          </button>
        </div>
      </PageHero>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 whitespace-nowrap transition hover:bg-rose-100 sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('retry')}
          </button>
        </div>
      )}

      {/* 4-COLUMN VIBRANT KPI STRIP */}
      <section aria-label={t('title')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`relative flex flex-col justify-between overflow-hidden rounded-[22px] border border-white/20 bg-gradient-to-br p-4 text-white shadow-lg sm:p-5 ${card.gradient}`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl"
              />
              <div className="relative flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold leading-tight text-white/90 sm:text-xs">
                  {card.label}
                </p>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/15 text-white sm:h-9 sm:w-9">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="relative mt-3">
                <p className="text-2xl font-black leading-none tracking-tight tabular-nums text-white sm:text-3xl">
                  {loading ? '—' : card.value}
                </p>
                <p className="mt-2 truncate text-[11px] font-medium tabular-nums text-white/80">
                  {loading ? '—' : card.subtext}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {/* WORKER DAILY REPORT LEDGER */}
      <section className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white shadow-[0_2px_12px_-4px_rgba(20,33,61,0.06)]">
        {/* Toolbar Header */}
        <div className="flex flex-col gap-4 border-b border-slate-200/80 p-5 lg:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                {t('title')}
              </h2>
              <p className="mt-0.5 text-xs font-medium tabular-nums text-slate-500">
                {formatReadableDate(report?.date || selectedDate)} ·{' '}
                {t('showingCount', {
                  shown: numberFormat.format(visibleWorkers.length),
                  total: numberFormat.format(enrichedWorkers.length),
                })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  aria-label={t('searchPlaceholder')}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/15"
                />
              </div>

              {departments.length > 1 && (
                <select
                  aria-label={t('allDepartments')}
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-[#4E6BFF] focus:bg-white"
                >
                  <option value="all">{t('allDepartments')}</option>
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label={t('sortCompletion')}
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as DailyReportSortKey)}
                className="h-10 rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold text-slate-700 outline-none transition focus:border-[#4E6BFF] focus:bg-white"
              >
                <option value="completion">{t('sortCompletion')}</option>
                <option value="news">{t('sortNews')}</option>
                <option value="videos">{t('sortVideos')}</option>
                <option value="name">{t('sortName')}</option>
              </select>
            </div>
          </div>

          {/* Segmented Status Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label={t('targetStatus')}
              className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1"
            >
              {statusTabs.map((tab) => {
                const isActive = statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`tabular-nums text-[11px] ${
                        isActive ? 'text-[#4E6BFF]' : 'text-slate-400'
                      }`}
                    >
                      {numberFormat.format(tab.count)}
                    </span>
                  </button>
                );
              })}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-bold text-[#4E6BFF] whitespace-nowrap transition hover:text-[#2D49D8]"
              >
                {t('clearFilters')}
              </button>
            )}
          </div>
        </div>

        {/* Column Headers (Desktop) */}
        <div className="hidden grid-cols-[minmax(0,1.45fr)_minmax(11rem,1fr)_minmax(11rem,1fr)_minmax(12rem,1.05fr)] items-center gap-5 border-b border-slate-200/80 bg-slate-50/70 px-6 py-3 text-[11px] font-bold tracking-wide text-slate-500 sm:grid">
          <span>{t('worker')}</span>
          <span>{t('newsTarget')}</span>
          <span>{t('videoTarget')}</span>
          <span className="text-right">{t('targetStatus')}</span>
        </div>

        {/* Table Body */}
        {loading && enrichedWorkers.length === 0 ? (
          <div className="space-y-3 p-5 sm:px-6">
            {[0, 1, 2, 3, 4].map((item) => (
              <div key={item} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : enrichedWorkers.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Users className="mx-auto mb-2.5 h-8 w-8 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">{t('noWorkers')}</p>
          </div>
        ) : visibleWorkers.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Search className="mx-auto mb-2.5 h-7 w-7 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">{t('noMatches')}</p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-3 inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              {t('clearFilters')}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visibleWorkers.map((worker) => {
              const newsBarWidth =
                worker.newsTarget > 0 ? Math.min(100, worker.newsCompletionPercentage) : 0;
              const videoBarWidth =
                worker.videoTarget > 0 ? Math.min(100, worker.videoCompletionPercentage) : 0;

              return (
                <div
                  key={worker.workerId}
                  className="grid grid-cols-1 items-center gap-x-5 gap-y-3.5 px-4 py-4 transition-colors hover:bg-slate-50/70 sm:grid-cols-[minmax(0,1.45fr)_minmax(11rem,1fr)_minmax(11rem,1fr)_minmax(12rem,1.05fr)] sm:px-6"
                >
                  {/* Worker Identity */}
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200/80 bg-indigo-50 text-xs font-extrabold text-[#2D49D8]">
                      {worker.avatarUrl ? (
                        <img
                          src={worker.avatarUrl}
                          alt={worker.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        getInitials(worker.name)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        {worker.name}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {worker.departmentName || 'General Desk'}
                      </p>
                    </div>
                  </div>

                  {/* News Target Progress */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                      <span className="font-medium text-slate-500 sm:hidden">
                        {t('newsTarget')}
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {numberFormat.format(worker.newsCount)}
                        <span className="font-medium text-slate-400">
                          {' '}
                          / {numberFormat.format(worker.newsTarget)}
                        </span>
                      </span>
                      {worker.newsTarget > 0 && (
                        <span
                          className={`text-[11px] font-semibold ${
                            worker.newsTargetMet ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {worker.newsTargetMet
                            ? t('categoryDone')
                            : t('remainingCount', {
                                count: numberFormat.format(worker.remainingNews),
                              })}
                        </span>
                      )}
                    </div>
                    {worker.newsTarget > 0 && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            worker.newsTargetMet ? 'bg-emerald-500' : 'bg-[#4E6BFF]'
                          }`}
                          style={{ width: `${newsBarWidth}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Video Target Progress */}
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                      <span className="font-medium text-slate-500 sm:hidden">
                        {t('videoTarget')}
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {numberFormat.format(worker.videoCount)}
                        <span className="font-medium text-slate-400">
                          {' '}
                          / {numberFormat.format(worker.videoTarget)}
                        </span>
                      </span>
                      {worker.videoTarget > 0 && (
                        <span
                          className={`text-[11px] font-semibold ${
                            worker.videoTargetMet ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {worker.videoTargetMet
                            ? t('categoryDone')
                            : t('remainingCount', {
                                count: numberFormat.format(worker.remainingVideos),
                              })}
                        </span>
                      )}
                    </div>
                    {worker.videoTarget > 0 && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${
                            worker.videoTargetMet ? 'bg-emerald-500' : 'bg-[#E11D48]'
                          }`}
                          style={{ width: `${videoBarWidth}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Overall Dual-Target Fulfillment */}
                  <div className="flex flex-col gap-1.5 sm:items-end">
                    {worker.hasTargets ? (
                      <>
                        <div className="flex w-full items-center justify-between gap-3 sm:justify-end">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${
                              worker.targetMet ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {worker.targetMet ? (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                            )}
                            {worker.targetMet ? t('targetMet') : t('inProgress')}
                          </span>
                          <span
                            className={`text-xs font-extrabold tabular-nums ${
                              worker.targetMet ? 'text-emerald-700' : 'text-slate-900'
                            }`}
                          >
                            {worker.completionPercentage}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 sm:max-w-[160px]">
                          <div
                            className={`h-full rounded-full transition-all duration-200 ${
                              worker.targetMet ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${worker.completionPercentage}%` }}
                          />
                        </div>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                        <Minus className="h-3.5 w-3.5 shrink-0" />
                        {t('noTarget')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] font-medium text-slate-500 sm:px-6">
          <span>{t('timeNote')}</span>
          <span className="tabular-nums text-slate-400">Asia/Dhaka</span>
        </div>
      </section>
    </div>
  );
}
