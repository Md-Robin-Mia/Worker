'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ITargetMissAlertPoster, MissedTargetCategory } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { AlertTriangle, CheckCircle2, Newspaper, Video } from 'lucide-react';

const numberFormat = new Intl.NumberFormat();

function formatDhakaShortDate(dateStr: string): string {
  const parsed = new Date(`${dateStr}T00:00:00+06:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Dhaka',
  });
}

export function TargetMissPosterModal() {
  const { user } = useAuth();
  const t = useTranslations('missPoster');
  const [poster, setPoster] = useState<ITargetMissAlertPoster | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || user.role !== 'WORKER') {
      setPoster(null);
      return;
    }

    let active = true;
    const checkPoster = async () => {
      try {
        const res = await apiRequest<ITargetMissAlertPoster | null>('/targets/miss-poster/current');
        if (!active) return;
        if (res.success && res.data) {
          setPoster(res.data);
        } else {
          setPoster(null);
        }
      } catch {
        // Non-blocking background check
      }
    };

    void checkPoster();
    return () => {
      active = false;
    };
  }, [user?.id, user?.role]);

  if (!poster) return null;

  const formatMissedCategoriesLabel = (categories: MissedTargetCategory[]) => {
    const hasNews = categories.includes('news');
    const hasVideo = categories.includes('video');
    if (hasNews && hasVideo) return t('bothTargets');
    if (hasNews) return t('newsOnly');
    if (hasVideo) return t('videoOnly');
    return t('noTarget');
  };

  const handleAcknowledge = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest(`/targets/miss-poster/${poster._id}/acknowledge`, {
        method: 'POST',
      });
      if (res.success) {
        setPoster(null);
      } else {
        setError(res.message || 'Could not save confirmation. Please try again.');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not save confirmation. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const missedCategoryLabel = formatMissedCategoriesLabel(poster.missedCategories);
  const totalNewsDone = poster.missedDays.reduce((acc, d) => acc + (d.newsCount || 0), 0);
  const totalNewsReq = poster.missedDays.reduce((acc, d) => acc + (d.newsTarget || 0), 0);
  const totalVideoDone = poster.missedDays.reduce((acc, d) => acc + (d.videoCount || 0), 0);
  const totalVideoReq = poster.missedDays.reduce((acc, d) => acc + (d.videoTarget || 0), 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="target-miss-poster-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto rounded-[26px] border border-white bg-white shadow-[0_24px_60px_-20px_rgba(23,37,84,0.5)] ring-1 ring-slate-200/80">
        {/* NewsWork Navy-Indigo-Crimson Poster Header */}
        <div className="relative overflow-hidden border-b border-white/20 bg-gradient-to-br from-[#172554] via-[#2D49D8] to-[#E11D48] px-5 py-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)] sm:px-8 sm:py-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/15 blur-2xl"
          />
          <div className="relative flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
              <AlertTriangle className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-blue-100 tabular-nums">
                {t('eyebrow')} · {t('noticeNumber', { count: numberFormat.format(poster.totalAlertsReceived) })} · {formatDhakaShortDate(poster.alertDate)} ({t('bdTimeTag')})
              </p>
              <h2
                id="target-miss-poster-title"
                className="mt-1.5 text-xl font-extrabold leading-snug tracking-tight text-white [text-wrap:balance] sm:text-2xl"
              >
                {t('title')}
              </h2>
              <p className="mt-1.5 text-xs leading-5 text-blue-50/90 sm:text-sm">
                {t('subtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* Missed Target Summary & Breakdown */}
        <div className="space-y-4 px-5 py-4 sm:space-y-5 sm:px-8 sm:py-6">
          <div className="rounded-2xl border border-indigo-100 bg-[#F8FAFF] p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#2D49D8]/80">
              {t('missedHeading')}
            </p>
            <p className="mt-0.5 text-lg font-extrabold text-rose-600">
              {missedCategoryLabel}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium text-slate-700 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <Newspaper className="h-3.5 w-3.5 text-[#4E6BFF]" />
                <span>
                  {t('newsCol')}:{' '}
                  <strong className="text-slate-900">
                    {numberFormat.format(totalNewsDone)} / {numberFormat.format(totalNewsReq)}
                  </strong>
                  {poster.missedNewsDays > 0 && (
                    <span className="ml-1 font-semibold text-rose-600">
                      ({t('shortfall', { count: numberFormat.format(poster.totalNewsShortfall) })})
                    </span>
                  )}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Video className="h-3.5 w-3.5 text-rose-500" />
                <span>
                  {t('videoCol')}:{' '}
                  <strong className="text-slate-900">
                    {numberFormat.format(totalVideoDone)} / {numberFormat.format(totalVideoReq)}
                  </strong>
                  {poster.missedVideoDays > 0 && (
                    <span className="ml-1 font-semibold text-rose-600">
                      ({t('shortfall', { count: numberFormat.format(poster.totalVideoShortfall) })})
                    </span>
                  )}
                </span>
              </span>
            </div>
          </div>

          {/* 3-Day Hairline Ledger (Asia/Dhaka) */}
          <div>
            <div className="hidden grid-cols-[minmax(0,1fr)_9rem_9rem_9.5rem] gap-3 border-b border-indigo-100 pb-2 text-[11px] font-bold uppercase tracking-wider text-[#2D49D8]/80 sm:grid">
              <span>{t('dateCol')}</span>
              <span>{t('newsCol')}</span>
              <span>{t('videoCol')}</span>
              <span className="text-right">{t('missedCol')}</span>
            </div>

            <div className="divide-y divide-slate-100">
              {poster.missedDays.map((day) => {
                const newsShort = Math.max(0, day.newsTarget - day.newsCount);
                const videoShort = Math.max(0, day.videoTarget - day.videoCount);
                const newsMet = day.newsTarget === 0 || newsShort === 0;
                const videoMet = day.videoTarget === 0 || videoShort === 0;

                return (
                  <div
                    key={day.date}
                    className="grid grid-cols-1 items-center gap-1.5 py-2.5 text-xs sm:grid-cols-[minmax(0,1fr)_9rem_9rem_9.5rem] sm:gap-3 sm:py-3"
                  >
                    <span className="font-bold text-slate-900 tabular-nums">
                      {formatDhakaShortDate(day.date)}
                    </span>

                    <div className="flex items-baseline justify-between gap-2 tabular-nums sm:block">
                      <span className="font-medium text-slate-500 sm:hidden">{t('newsCol')}</span>
                      <div>
                        <span className="font-bold text-slate-900">
                          {numberFormat.format(day.newsCount)}
                        </span>
                        <span className="text-slate-400">
                          {' '}
                          / {numberFormat.format(day.newsTarget)}
                        </span>
                        {day.newsTarget > 0 && (
                          <span
                            className={`ml-2 text-[11px] font-semibold ${
                              newsMet ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {newsMet
                              ? t('met')
                              : t('shortfall', { count: numberFormat.format(newsShort) })}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 tabular-nums sm:block">
                      <span className="font-medium text-slate-500 sm:hidden">{t('videoCol')}</span>
                      <div>
                        <span className="font-bold text-slate-900">
                          {numberFormat.format(day.videoCount)}
                        </span>
                        <span className="text-slate-400">
                          {' '}
                          / {numberFormat.format(day.videoTarget)}
                        </span>
                        {day.videoTarget > 0 && (
                          <span
                            className={`ml-2 text-[11px] font-semibold ${
                              videoMet ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {videoMet
                              ? t('met')
                              : t('shortfall', { count: numberFormat.format(videoShort) })}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="text-left font-bold text-rose-600 sm:whitespace-nowrap sm:text-right">
                      {formatMissedCategoriesLabel(day.missedCategories)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-semibold text-rose-700">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[11px] font-medium text-slate-500">
              {t('footerNote')}
            </p>
            <button
              type="button"
              onClick={handleAcknowledge}
              disabled={submitting}
              className="inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-5 text-xs font-bold text-white whitespace-nowrap shadow-sm transition hover:from-[#233CC0] hover:to-[#3B55E6] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4E6BFF]/50"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{submitting ? t('acknowledging') : t('acknowledge')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
