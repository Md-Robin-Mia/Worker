'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  IAdminTargetMissOverview,
  IAdminTargetMissWorkerSummary,
  MissedTargetCategory,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Newspaper,
  Video,
} from 'lucide-react';

const numberFormat = new Intl.NumberFormat();

function formatDhakaCalendarDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00+06:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Dhaka',
  });
}

function formatDhakaClockTime(isoTimestamp?: string | null): string | null {
  if (!isoTimestamp) return null;
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  });
}

function getCurrentDhakaDateLabel(dhakaDate?: string): string {
  if (dhakaDate) return formatDhakaCalendarDate(dhakaDate);
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Dhaka',
  });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'W';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

interface AdminTargetMissCardProps {
  initialOverview?: IAdminTargetMissOverview | null;
  loading?: boolean;
}

export function AdminTargetMissCard({
  initialOverview,
  loading = false,
}: AdminTargetMissCardProps) {
  const t = useTranslations('missPoster');
  const [overview, setOverview] = useState<IAdminTargetMissOverview | null>(
    initialOverview ?? null,
  );
  const [filterMode, setFilterMode] = useState<'all' | 'flagged'>('all');
  const [expandedWorkerId, setExpandedWorkerId] = useState<string | null>(null);

  useEffect(() => {
    if (initialOverview !== undefined) {
      setOverview(initialOverview);
    }
  }, [initialOverview]);

  useEffect(() => {
    if (loading || initialOverview !== undefined) return;
    let active = true;
    const fetchSummary = async () => {
      try {
        const res = await apiRequest<IAdminTargetMissOverview>('/targets/miss-alerts/summary');
        if (active && res.success && res.data) {
          setOverview(res.data);
        }
      } catch {
        // Ignore silent background load error
      }
    };
    void fetchSummary();
    return () => {
      active = false;
    };
  }, [initialOverview, loading]);

  const workers = overview?.workers ?? [];
  const visibleWorkers =
    filterMode === 'flagged' ? workers.filter((w) => w.alertCount > 0) : workers;

  const formatCategories = (categories: MissedTargetCategory[]) => {
    const hasNews = categories.includes('news');
    const hasVideo = categories.includes('video');
    if (hasNews && hasVideo) return t('bothTargets');
    if (hasNews) return t('newsOnly');
    if (hasVideo) return t('videoOnly');
    return '—';
  };

  const formatSentCount = (count: number) => {
    if (count === 1) return t('oneTime');
    return t('timesCount', { count: numberFormat.format(count) });
  };

  const bdTodayLabel = getCurrentDhakaDateLabel(overview?.dhakaDate);

  return (
    <section
      aria-label={t('adminTitle')}
      className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl"
    >
      {/* NewsWork Gradient Header Banner */}
      <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl md:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-white/10 blur-2xl"
        />

        <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
              <AlertTriangle className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold tracking-tight text-white">
                {t('adminTitle')}
              </h2>
              <p className="mt-0.5 text-xs text-blue-50/90">
                {t('adminSubtitle')}
              </p>
              <p className="mt-1.5 text-xs font-semibold text-blue-100 tabular-nums">
                {t('totalNotices', {
                  notices: numberFormat.format(overview?.totalAlertsSent ?? 0),
                })}{' '}
                ·{' '}
                {t('affectedWorkers', {
                  count: numberFormat.format(overview?.affectedWorkersCount ?? 0),
                })}{' '}
                · {t('bdTimeTag')} ({bdTodayLabel})
              </p>
            </div>
          </div>

          {/* Frosted Segmented Filter Control */}
          <div
            role="tablist"
            aria-label={t('adminTitle')}
            className="inline-flex self-start rounded-xl border border-white/25 bg-white/15 p-1 backdrop-blur-md lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'all'}
              onClick={() => setFilterMode('all')}
              className={`h-8 cursor-pointer rounded-lg px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
                filterMode === 'all'
                  ? 'bg-white text-[#2D49D8] shadow-sm'
                  : 'text-white/90 hover:text-white'
              }`}
            >
              {t('filterAll')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'flagged'}
              onClick={() => setFilterMode('flagged')}
              className={`h-8 cursor-pointer rounded-lg px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
                filterMode === 'flagged'
                  ? 'bg-white text-[#2D49D8] shadow-sm'
                  : 'text-white/90 hover:text-white'
              }`}
            >
              {t('filterFlagged')}
            </button>
          </div>
        </div>
      </div>

      {/* Table Canvas */}
      <div className="bg-gradient-to-b from-[#EEF2FF]/65 via-white to-[#EEF2FF]/35">
        {/* Column Headers (NewsWork Royal Blue Strip) */}
        <div className="px-3 pt-3 sm:px-5">
          <div className="hidden grid-cols-[minmax(0,1.25fr)_13.5rem_7rem_10rem_13.5rem_5.5rem] items-center gap-3 rounded-xl bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] px-4 py-3 text-[11px] font-bold uppercase tracking-[0.06em] text-white shadow-[0_6px_16px_-6px_rgba(70,100,249,0.45)] lg:grid">
            <span>{t('workerCol')}</span>
            <span>{t('completedTodayCol')}</span>
            <span>{t('sentCountCol')}</span>
            <span>{t('lastMissedCol')}</span>
            <span>{t('lastNoticeCol')}</span>
            <span className="text-right" />
          </div>
        </div>

        {loading && !overview ? (
          <div className="px-6 py-10 text-center">
            <div className="mx-auto mb-2 h-6 w-6 animate-spin rounded-full border-2 border-[#4E6BFF] border-t-transparent" />
            <p className="text-xs font-medium text-slate-500">Loading notice summary...</p>
          </div>
        ) : visibleWorkers.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-emerald-500" />
            <p className="text-xs font-semibold text-slate-600">{t('emptyFlagged')}</p>
          </div>
        ) : (
          <div className="divide-y divide-indigo-100/70 px-3 pb-3 sm:px-5">
            {visibleWorkers.map((worker: IAdminTargetMissWorkerSummary) => {
              const isExpanded = expandedWorkerId === worker.workerId;
              const hasAlerts = worker.alertCount > 0;
              const newsCount = worker.todayNewsCount ?? 0;
              const newsTarget = worker.todayNewsTarget ?? 0;
              const videoCount = worker.todayVideoCount ?? 0;
              const videoTarget = worker.todayVideoTarget ?? 0;
              const newsMet = newsTarget > 0 && newsCount >= newsTarget;
              const videoMet = videoTarget > 0 && videoCount >= videoTarget;
              const dhakaClock = formatDhakaClockTime(worker.lastDeliveredAt);

              const total3DayNewsDone = worker.lastMissedDays.reduce(
                (acc, d) => acc + (d.newsCount || 0),
                0,
              );
              const total3DayNewsTarget = worker.lastMissedDays.reduce(
                (acc, d) => acc + (d.newsTarget || 0),
                0,
              );
              const total3DayVideoDone = worker.lastMissedDays.reduce(
                (acc, d) => acc + (d.videoCount || 0),
                0,
              );
              const total3DayVideoTarget = worker.lastMissedDays.reduce(
                (acc, d) => acc + (d.videoTarget || 0),
                0,
              );

              return (
                <div
                  key={worker.workerId}
                  className="bg-white/90 transition-colors first:mt-2 first:rounded-t-2xl last:rounded-b-2xl hover:bg-[#F8FAFF]"
                >
                  <div className="grid grid-cols-1 items-center gap-x-3 gap-y-2.5 px-4 py-3.5 lg:grid-cols-[minmax(0,1.25fr)_13.5rem_7rem_10rem_13.5rem_5.5rem]">
                    {/* Worker Identity */}
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-indigo-200 bg-indigo-50 text-xs font-extrabold text-[#2D49D8]">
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
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{worker.name}</p>
                        <p className="truncate text-xs text-slate-500">{worker.departmentName}</p>
                      </div>
                    </div>

                    {/* Completed Today (Bangladesh Time) */}
                    <div className="flex items-start justify-between gap-2 lg:block">
                      <span className="text-xs font-medium text-slate-500 lg:hidden">
                        {t('completedTodayCol')}
                      </span>
                      <div className="flex flex-col gap-0.5 text-xs tabular-nums">
                        <span className="inline-flex items-center gap-1.5 text-slate-700 whitespace-nowrap">
                          <Newspaper className="h-3.5 w-3.5 shrink-0 text-[#4E6BFF]" />
                          <span className="font-medium text-slate-500">{t('newsCol')}:</span>
                          <strong className={newsMet ? 'text-emerald-700' : 'text-slate-900'}>
                            {numberFormat.format(newsCount)}
                            {newsTarget > 0 ? `/${numberFormat.format(newsTarget)}` : ''}
                          </strong>
                          {newsMet && <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-slate-700 whitespace-nowrap">
                          <Video className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                          <span className="font-medium text-slate-500">{t('videoCol')}:</span>
                          <strong className={videoMet ? 'text-emerald-700' : 'text-slate-900'}>
                            {numberFormat.format(videoCount)}
                            {videoTarget > 0 ? `/${numberFormat.format(videoTarget)}` : ''}
                          </strong>
                          {videoMet && <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />}
                        </span>
                      </div>
                    </div>

                    {/* Sent Count */}
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <span className="text-xs font-medium text-slate-500 lg:hidden">
                        {t('sentCountCol')}
                      </span>
                      <span
                        className={`text-xs font-extrabold tabular-nums whitespace-nowrap ${
                          worker.alertCount >= 3
                            ? 'text-rose-600'
                            : worker.alertCount > 0
                              ? 'text-[#2D49D8]'
                              : 'text-slate-400'
                        }`}
                      >
                        {formatSentCount(worker.alertCount)}
                      </span>
                    </div>

                    {/* Missed Target Category */}
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <span className="text-xs font-medium text-slate-500 lg:hidden">
                        {t('lastMissedCol')}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          hasAlerts ? 'text-rose-600' : 'text-slate-400'
                        }`}
                      >
                        {hasAlerts ? formatCategories(worker.lastMissedCategories) : '—'}
                      </span>
                    </div>

                    {/* Last Notice Date & Bangladesh Time Status */}
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <span className="text-xs font-medium text-slate-500 lg:hidden">
                        {t('lastNoticeCol')}
                      </span>
                      {hasAlerts ? (
                        <div className="flex flex-col items-end gap-0.5 text-xs tabular-nums lg:items-start">
                          <span className="font-semibold text-slate-800 whitespace-nowrap">
                            {formatDhakaCalendarDate(worker.lastAlertDate)}
                            {dhakaClock ? ` · ${dhakaClock}` : ''}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                              worker.lastAcknowledgedAt ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {worker.lastAcknowledgedAt ? (
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0" />
                            )}
                            {worker.lastAcknowledgedAt ? t('acknowledged') : t('pendingRead')}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">{t('neverFlagged')}</span>
                      )}
                    </div>

                    {/* Expand Details Button */}
                    <div className="flex justify-end">
                      {hasAlerts && worker.lastMissedDays.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedWorkerId(isExpanded ? null : worker.workerId)
                          }
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/75 px-2.5 text-[11px] font-bold text-[#2D49D8] whitespace-nowrap transition hover:bg-indigo-100/80"
                        >
                          <span>{isExpanded ? t('hideDetails') : t('details')}</span>
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && worker.lastMissedDays.length > 0 && (
                    <div className="border-t border-indigo-100 bg-[#F8FAFF] px-4 py-3.5 sm:px-5">
                      <div className="divide-y divide-indigo-100/80">
                        {worker.lastMissedDays.map((day) => {
                          const newsShort = Math.max(0, day.newsTarget - day.newsCount);
                          const videoShort = Math.max(0, day.videoTarget - day.videoCount);
                          const dayNewsMet = day.newsTarget > 0 && newsShort === 0;
                          const dayVideoMet = day.videoTarget > 0 && videoShort === 0;

                          return (
                            <div
                              key={day.date}
                              className="grid grid-cols-1 gap-1.5 py-2 text-xs tabular-nums sm:grid-cols-[8.5rem_minmax(0,1fr)_9.5rem] sm:items-center sm:gap-4"
                            >
                              <span className="font-bold text-slate-800 whitespace-nowrap">
                                {formatDhakaCalendarDate(day.date)}
                              </span>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-600">
                                <span>
                                  {t('newsCol')}:{' '}
                                  <strong className="text-slate-900">
                                    {numberFormat.format(day.newsCount)}/
                                    {numberFormat.format(day.newsTarget)}
                                  </strong>{' '}
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      dayNewsMet ? 'text-emerald-700' : 'text-rose-600'
                                    }`}
                                  >
                                    ({dayNewsMet
                                      ? t('met')
                                      : t('shortfall', { count: numberFormat.format(newsShort) })}
                                    )
                                  </span>
                                </span>
                                <span>
                                  {t('videoCol')}:{' '}
                                  <strong className="text-slate-900">
                                    {numberFormat.format(day.videoCount)}/
                                    {numberFormat.format(day.videoTarget)}
                                  </strong>{' '}
                                  <span
                                    className={`text-[11px] font-semibold ${
                                      dayVideoMet ? 'text-emerald-700' : 'text-rose-600'
                                    }`}
                                  >
                                    ({dayVideoMet
                                      ? t('met')
                                      : t('shortfall', { count: numberFormat.format(videoShort) })}
                                    )
                                  </span>
                                </span>
                              </div>
                              <span className="font-semibold text-rose-600 sm:whitespace-nowrap sm:text-right">
                                {formatCategories(day.missedCategories)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-200/70 pt-2.5 text-[11px] font-semibold text-slate-600 tabular-nums">
                        <span className="text-[#2D49D8]">
                          {t('threeDayTotals')} ({t('bdTimeTag')})
                        </span>
                        <span>
                          {t('newsCol')}:{' '}
                          <strong className="text-slate-900">
                            {numberFormat.format(total3DayNewsDone)} /{' '}
                            {numberFormat.format(total3DayNewsTarget)}
                          </strong>
                          {' · '}
                          {t('videoCol')}:{' '}
                          <strong className="text-slate-900">
                            {numberFormat.format(total3DayVideoDone)} /{' '}
                            {numberFormat.format(total3DayVideoTarget)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
