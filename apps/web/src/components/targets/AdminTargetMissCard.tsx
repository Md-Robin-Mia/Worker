'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  IAdminTargetMissOverview,
  IAdminTargetMissWorkerSummary,
  MissedTargetCategory,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Clock } from 'lucide-react';

const numberFormat = new Intl.NumberFormat();

function formatShortDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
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

  return (
    <section
      aria-label={t('adminTitle')}
      className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white shadow-[0_2px_12px_-4px_rgba(20,33,61,0.06)]"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200/80 p-5 sm:flex-row sm:items-center sm:justify-between md:px-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-700">
            <AlertTriangle className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">
              {t('adminTitle')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t('adminSubtitle')}
            </p>
            <p className="mt-1 text-xs font-semibold text-slate-700 tabular-nums">
              {t('totalNotices', {
                notices: numberFormat.format(overview?.totalAlertsSent ?? 0),
              })}{' '}
              ·{' '}
              {t('affectedWorkers', {
                count: numberFormat.format(overview?.affectedWorkersCount ?? 0),
              })}
            </p>
          </div>
        </div>

        {/* Segmented Filter Control */}
        <div
          role="tablist"
          aria-label={t('adminTitle')}
          className="inline-flex self-start rounded-xl bg-slate-100 p-1 sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === 'all'}
            onClick={() => setFilterMode('all')}
            className={`h-8 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors ${
              filterMode === 'all'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('filterAll')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === 'flagged'}
            onClick={() => setFilterMode('flagged')}
            className={`h-8 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors ${
              filterMode === 'flagged'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t('filterFlagged')}
          </button>
        </div>
      </div>

      {/* Column Headers */}
      <div className="hidden grid-cols-[minmax(0,1.4fr)_8rem_10.5rem_14rem_5rem] items-center gap-4 border-b border-slate-200/80 bg-slate-50/70 px-6 py-3 text-[11px] font-bold tracking-wide text-slate-500 sm:grid">
        <span>{t('workerCol')}</span>
        <span>{t('sentCountCol')}</span>
        <span>{t('lastMissedCol')}</span>
        <span>{t('lastNoticeCol')}</span>
        <span className="text-right" />
      </div>

      {loading && !overview ? (
        <div className="px-6 py-10 text-center">
          <div className="mx-auto mb-2 h-6 w-6 animate-spin rounded-full border-2 border-[#4E6BFF] border-t-transparent" />
          <p className="text-xs font-medium text-slate-400">Loading notice summary...</p>
        </div>
      ) : visibleWorkers.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-emerald-500" />
          <p className="text-xs font-semibold text-slate-600">{t('emptyFlagged')}</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {visibleWorkers.map((worker: IAdminTargetMissWorkerSummary) => {
            const isExpanded = expandedWorkerId === worker.workerId;
            const hasAlerts = worker.alertCount > 0;

            return (
              <div key={worker.workerId} className="transition-colors hover:bg-slate-50/60">
                <div className="grid grid-cols-1 items-center gap-x-4 gap-y-2.5 px-5 py-3.5 sm:grid-cols-[minmax(0,1.4fr)_8rem_10.5rem_14rem_5rem] sm:px-6">
                  {/* Worker Identity */}
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200/80 bg-indigo-50 text-xs font-extrabold text-[#2D49D8]">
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

                  {/* Sent Count */}
                  <div className="flex items-center justify-between gap-2 sm:block">
                    <span className="text-xs font-medium text-slate-500 sm:hidden">
                      {t('sentCountCol')}
                    </span>
                    <span
                      className={`text-xs font-extrabold tabular-nums ${
                        worker.alertCount >= 3
                          ? 'text-rose-700'
                          : worker.alertCount > 0
                            ? 'text-amber-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {formatSentCount(worker.alertCount)}
                    </span>
                  </div>

                  {/* Missed Target Category */}
                  <div className="flex items-center justify-between gap-2 sm:block">
                    <span className="text-xs font-medium text-slate-500 sm:hidden">
                      {t('lastMissedCol')}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        hasAlerts ? 'text-rose-700' : 'text-slate-400'
                      }`}
                    >
                      {hasAlerts ? formatCategories(worker.lastMissedCategories) : '—'}
                    </span>
                  </div>

                  {/* Last Notice Date & Status */}
                  <div className="flex items-center justify-between gap-2 sm:block">
                    <span className="text-xs font-medium text-slate-500 sm:hidden">
                      {t('lastNoticeCol')}
                    </span>
                    {hasAlerts ? (
                      <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums sm:flex-nowrap">
                        <span className="font-semibold text-slate-700 whitespace-nowrap">
                          {formatShortDate(worker.lastAlertDate)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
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
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 whitespace-nowrap transition hover:bg-slate-50"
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
                  <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 sm:px-6">
                    <div className="divide-y divide-slate-200/60">
                      {worker.lastMissedDays.map((day) => (
                        <div
                          key={day.date}
                          className="grid grid-cols-1 gap-1.5 py-2 text-xs tabular-nums sm:grid-cols-[8.5rem_minmax(0,1fr)_9.5rem] sm:items-center sm:gap-4"
                        >
                          <span className="font-bold text-slate-700 whitespace-nowrap">
                            {formatShortDate(day.date)}
                          </span>
                          <span className="text-slate-600">
                            {t('newsCol')}:{' '}
                            <strong className="text-slate-900">
                              {numberFormat.format(day.newsCount)}/{numberFormat.format(day.newsTarget)}
                            </strong>
                            {' · '}
                            {t('videoCol')}:{' '}
                            <strong className="text-slate-900">
                              {numberFormat.format(day.videoCount)}/{numberFormat.format(day.videoTarget)}
                            </strong>
                          </span>
                          <span className="font-semibold text-rose-700 sm:whitespace-nowrap sm:text-right">
                            {formatCategories(day.missedCategories)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
