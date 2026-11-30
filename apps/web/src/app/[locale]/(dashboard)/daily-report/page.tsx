'use client';

import React, { useEffect, useState } from 'react';
import type { IDailyWorkerPerformanceReport } from '@newswork/shared';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api';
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

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <section className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#101735] via-[#1B2860] to-[#3556E8] px-6 py-6 text-white shadow-[0_24px_70px_-34px_rgba(27,40,96,0.65)] sm:px-8 sm:py-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-[#90A2FF]/20 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute bottom-[-120px] right-[22%] h-56 w-56 rounded-full bg-[#7C3AED]/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-100 backdrop-blur">
              <CalendarDays className="h-3.5 w-3.5 text-amber-300" />
              {t('reportDate')}
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">{t('title')}</h1>
            <p className="mt-2 text-sm leading-6 text-indigo-100/80">{t('description')}</p>
          </div>
          <label className="flex shrink-0 flex-col gap-1.5 text-xs font-semibold text-indigo-100">
            <span>{t('reportDate')}</span>
            <input
              aria-label={t('reportDate')}
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm font-bold text-white outline-none [color-scheme:dark] focus-visible:ring-2 focus-visible:ring-white/70"
            />
          </label>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="inline-flex items-center gap-2 self-start rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('retry')}
          </button>
        </div>
      )}

      <section aria-label={t('title')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[
          { label: t('workers'), value: workers.length, icon: Users, color: 'from-[#343182] via-[#4B55B9] to-[#5574FF]' },
          { label: t('newsSubmitted'), value: totals.news, icon: Newspaper, color: 'from-[#9865FF] via-[#7C3AED] to-[#6424D3]' },
          { label: t('videosUploaded'), value: totals.videos, icon: Video, color: 'from-[#2479E8] via-[#2F8FCF] to-[#36B6D8]' },
          { label: t('targetsMet'), value: totals.targetsMet, icon: CheckCircle2, color: 'from-[#059669] via-[#0D9488] to-[#14B8A6]' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className={`relative overflow-hidden rounded-[22px] bg-gradient-to-br p-4 text-white shadow-[0_16px_30px_-18px_rgba(35,32,104,0.45)] sm:p-5 ${card.color}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-white/80">{card.label}</p>
                <Icon className="h-4 w-4 text-white/90" />
              </div>
              <p className="mt-3 text-3xl font-black leading-none tabular-nums">
                {loading ? '—' : numberFormat.format(card.value)}
              </p>
            </div>
          );
        })}
      </section>

      <section className="overflow-hidden rounded-[26px] border border-white bg-white/95 shadow-[0_18px_52px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70">
        <div className="flex flex-col gap-2 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 className="text-base font-extrabold tracking-tight text-slate-900">{t('title')}</h2>
            {report && <p className="mt-1 text-xs text-slate-500">{report.date}</p>}
          </div>
          {loading && <span className="text-xs font-medium text-slate-500">{t('loading')}</span>}
        </div>

        <div className="hidden grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(7rem,0.8fr))_minmax(10rem,1fr)] items-center gap-4 bg-slate-50/80 px-6 py-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 sm:grid">
          <span>{t('worker')}</span>
          <span>{t('newsTarget')}</span>
          <span>{t('videoTarget')}</span>
          <span>{t('targetStatus')}</span>
        </div>

        {loading && workers.length === 0 ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-slate-50" />)}
          </div>
        ) : workers.length === 0 ? (
          <div className="px-5 py-12 text-center text-sm text-slate-500">{t('noWorkers')}</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {workers.map((worker) => (
              <div
                key={worker.workerId}
                className="grid grid-cols-2 items-center gap-x-4 gap-y-3 px-4 py-4 sm:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(7rem,0.8fr))_minmax(10rem,1fr)] sm:gap-4 sm:px-6"
              >
                <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-indigo-50 text-xs font-bold text-indigo-700">
                    {worker.avatarUrl ? (
                      <img src={worker.avatarUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      worker.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('')
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{worker.name}</p>
                    <p className="truncate text-[11px] text-slate-500">{worker.departmentName}</p>
                  </div>
                </div>

                <div className="flex items-baseline justify-between sm:block">
                  <span className="text-[10px] font-medium text-slate-400 sm:hidden">{t('newsTarget')}</span>
                  <span className="inline-flex min-w-16 justify-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-100">
                    {numberFormat.format(worker.newsCount)} / {numberFormat.format(worker.newsTarget)}
                  </span>
                </div>

                <div className="flex items-baseline justify-between sm:block">
                  <span className="text-[10px] font-medium text-slate-400 sm:hidden">{t('videoTarget')}</span>
                  <span className="inline-flex min-w-16 justify-center rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-bold text-cyan-700 ring-1 ring-cyan-100">
                    {numberFormat.format(worker.videoCount)} / {numberFormat.format(worker.videoTarget)}
                  </span>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  {worker.hasTargets ? (
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      worker.targetMet ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100' : 'bg-amber-50 text-amber-700 ring-1 ring-amber-100'
                    }`}>
                      {worker.targetMet ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleDashed className="h-3.5 w-3.5" />}
                      {worker.targetMet ? t('targetMet') : t('inProgress')}
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-slate-500">{t('noTarget')}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] text-slate-500 sm:px-6">
          {t('timeNote')}
        </div>
      </section>
    </div>
  );
}
