'use client';

import React, { useEffect, useState } from 'react';
import type { IDailyWorkerPerformanceReport } from '@newswork/shared';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api';
import PageHero from '@/components/layout/PageHero';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  CircleDashed,
  Newspaper,
  RefreshCw,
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

export default function DailyReportPage() {
  const t = useTranslations('dailyReport');
  const [selectedDate, setSelectedDate] = useState(getDhakaDateInputValue);
  const [report, setReport] = useState<IDailyWorkerPerformanceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    const loadReport = async () => {
      setLoading(true);
      setError(null);
      setReport(null);
      try {
        const response = await apiRequest<IDailyWorkerPerformanceReport>(
          `/reports/daily-performance?date=${encodeURIComponent(selectedDate)}`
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

  const workers = report?.workers ?? [];
  const totals = workers.reduce(
    (summary, worker) => ({
      news: summary.news + worker.newsCount,
      videos: summary.videos + worker.videoCount,
      targetsMet: summary.targetsMet + Number(worker.hasTargets && worker.targetMet),
    }),
    { news: 0, videos: 0, targetsMet: 0 }
  );

  const summaryCards = [
    {
      label: t('workers'),
      value: workers.length,
      icon: Users,
      gradient: 'from-[#172554] via-[#24418C] to-[#4E6BFF] shadow-blue-900/15',
    },
    {
      label: t('newsSubmitted'),
      value: totals.news,
      icon: Newspaper,
      gradient: 'from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20',
    },
    {
      label: t('videosUploaded'),
      value: totals.videos,
      icon: Video,
      gradient: 'from-[#F43F5E] via-[#E11D48] to-[#BE123C] shadow-rose-500/20',
    },
    {
      label: t('targetsMet'),
      value: totals.targetsMet,
      icon: CheckCircle2,
      gradient: 'from-[#10B981] via-[#059669] to-[#047857] shadow-emerald-500/20',
    },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title={t('title')}
        description={t('description')}
        eyebrow={t('reportDate')}
        icon={CalendarDays}
      >
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-blue-100">
          <span>{t('reportDate')}</span>
          <input
            aria-label={t('reportDate')}
            type="date"
            value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)}
            className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white outline-none [color-scheme:dark] focus-visible:ring-2 focus-visible:ring-white/70"
          />
        </label>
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
            className="inline-flex items-center gap-2 self-start rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('retry')}
          </button>
        </div>
      )}

      <section aria-label={t('title')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`relative overflow-hidden rounded-[22px] border border-white/15 bg-gradient-to-br p-4 text-white shadow-lg sm:p-5 ${card.gradient}`}
            >
              <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
              <div className="relative flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white/90">{card.label}</p>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/15 text-white">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="relative mt-3 text-3xl font-black leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : numberFormat.format(card.value)}
              </p>
            </div>
          );
        })}
      </section>

      <section className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
        <div className="flex flex-col gap-2 border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-white">{t('title')}</h2>
            {report && (
              <p className="mt-0.5 text-xs font-medium tabular-nums text-teal-50/85">{report.date}</p>
            )}
          </div>
          {loading && <span className="text-xs font-medium text-teal-100">{t('loading')}</span>}
        </div>

        <div className="hidden grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(7rem,0.8fr))_minmax(10rem,1fr)] items-center gap-4 border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-white sm:grid">
          <span>{t('worker')}</span>
          <span>{t('newsTarget')}</span>
          <span>{t('videoTarget')}</span>
          <span>{t('targetStatus')}</span>
        </div>

        {loading && workers.length === 0 ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : workers.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500">{t('noWorkers')}</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {workers.map((worker) => (
              <div
                key={worker.workerId}
                className="grid grid-cols-2 items-center gap-x-4 gap-y-3 px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(7rem,0.8fr))_minmax(10rem,1fr)] sm:gap-4 sm:px-6"
              >
                <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-indigo-100 bg-indigo-50 text-xs font-bold text-[#4E6BFF]">
                    {worker.avatarUrl ? (
                      <img
                        src={worker.avatarUrl}
                        alt={worker.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      worker.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase() ?? '')
                        .join('')
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{worker.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{worker.departmentName}</p>
                  </div>
                </div>

                <div className="flex items-baseline justify-between sm:block">
                  <span className="text-[10px] font-medium text-slate-400 sm:hidden">{t('newsTarget')}</span>
                  <span className="text-xs font-bold tabular-nums text-slate-900">
                    {numberFormat.format(worker.newsCount)}{' '}
                    <span className="font-medium text-slate-400">
                      / {numberFormat.format(worker.newsTarget)}
                    </span>
                  </span>
                </div>

                <div className="flex items-baseline justify-between sm:block">
                  <span className="text-[10px] font-medium text-slate-400 sm:hidden">{t('videoTarget')}</span>
                  <span className="text-xs font-bold tabular-nums text-slate-900">
                    {numberFormat.format(worker.videoCount)}{' '}
                    <span className="font-medium text-slate-400">
                      / {numberFormat.format(worker.videoTarget)}
                    </span>
                  </span>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  {worker.hasTargets ? (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        worker.targetMet
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70'
                          : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70'
                      }`}
                    >
                      {worker.targetMet ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <CircleDashed className="h-3.5 w-3.5 shrink-0" />
                      )}
                      {worker.targetMet ? t('targetMet') : t('inProgress')}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-slate-400">{t('noTarget')}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] font-medium text-slate-500 sm:px-6">
          {t('timeNote')}
        </div>
      </section>
    </div>
  );
}
