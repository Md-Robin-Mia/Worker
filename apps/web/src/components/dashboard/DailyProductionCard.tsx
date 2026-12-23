'use client';

import React from 'react';
import { Link } from '@/i18n/routing';
import { calculateTargetCompletion } from '@newswork/shared';
import {
  ArrowUpRight,
  CalendarOff,
  CheckCircle2,
  FileText,
  Plus,
  Target,
  Video,
} from 'lucide-react';

interface DailyProductionCardProps {
  newsCount: number;
  newsTarget: number;
  videoCount: number;
  videoTarget: number;
  isOffDay?: boolean;
  loading?: boolean;
}

const numberFormat = new Intl.NumberFormat();

export function DailyProductionCard({
  newsCount,
  newsTarget,
  videoCount,
  videoTarget,
  isOffDay = false,
  loading = false,
}: DailyProductionCardProps) {
  const safeNewsCount = Math.max(0, Number(newsCount) || 0);
  const safeNewsTarget = isOffDay ? 0 : Math.max(0, Number(newsTarget) || 0);
  const safeVideoCount = Math.max(0, Number(videoCount) || 0);
  const safeVideoTarget = isOffDay ? 0 : Math.max(0, Number(videoTarget) || 0);

  const progress = calculateTargetCompletion({
    newsCount: safeNewsCount,
    newsTarget: safeNewsTarget,
    videoCount: safeVideoCount,
    videoTarget: safeVideoTarget,
  });

  const newsPct = safeNewsTarget > 0 ? progress.newsCompletionPercentage : 0;
  const videoPct = safeVideoTarget > 0 ? progress.videoCompletionPercentage : 0;

  return (
    <section
      aria-labelledby="daily-production-heading"
      className="relative overflow-hidden rounded-[26px] border border-white/40 bg-gradient-to-br from-[#172554] via-[#24418C] to-[#4E6BFF] p-5 text-white shadow-[0_22px_50px_-20px_rgba(23,37,84,0.48),inset_0_1px_1px_rgba(255,255,255,0.42)]"
    >
      {/* Glossy top sheen & subtle ambient highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/18 via-white/[0.04] to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-sky-300/20 blur-2xl"
      />

      {/* Header */}
      <div className="relative flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/18 text-white shadow-inner backdrop-blur-md">
            <Target className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold leading-tight text-blue-100/90">
              Worker tools
            </p>
            <h3
              id="daily-production-heading"
              className="truncate text-lg font-extrabold leading-tight tracking-tight text-white"
            >
              Daily Production
            </h3>
          </div>
        </div>

        <div className="shrink-0 text-right">
          {loading ? (
            <div className="h-7 w-12 animate-pulse rounded-lg bg-white/20" />
          ) : isOffDay ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-200 whitespace-nowrap">
              <CalendarOff className="h-3.5 w-3.5 shrink-0" />
              <span>Offday</span>
            </span>
          ) : progress.targetMet ? (
            <div className="flex flex-col items-end">
              <span className="inline-flex items-center gap-1 text-xl font-black leading-none tabular-nums text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>100%</span>
              </span>
              <span className="mt-1 text-[10px] font-semibold text-emerald-200">
                Target met
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-end">
              <span className="text-2xl font-black leading-none tabular-nums text-white">
                {progress.completionPercentage}%
              </span>
              <span className="mt-1 text-[10px] font-semibold text-blue-100/80">
                {progress.hasTarget ? 'done today' : 'no target'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Progress Rows */}
      <div className="relative mt-4 space-y-3.5 border-t border-white/15 pt-4">
        {loading ? (
          <div className="space-y-3" aria-label="Loading daily production">
            <div className="h-8 animate-pulse rounded-lg bg-white/15" />
            <div className="h-8 animate-pulse rounded-lg bg-white/15" />
          </div>
        ) : (
          <>
            {/* News Articles */}
            <div>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-50">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-blue-200" />
                  <span>News Articles</span>
                </span>
                <span className="flex items-baseline gap-1.5 tabular-nums whitespace-nowrap">
                  <span className="text-sm font-extrabold text-white">
                    {numberFormat.format(safeNewsCount)}
                  </span>
                  <span className="text-[11px] font-medium text-blue-100/75">
                    / {numberFormat.format(safeNewsTarget)}
                  </span>
                  {safeNewsTarget > 0 && (
                    <span className="text-[11px] font-semibold text-blue-100/80">
                      ·{' '}
                      {progress.newsTargetMet ? (
                        <span className="text-emerald-300">Done</span>
                      ) : (
                        `${numberFormat.format(progress.remainingNews)} left`
                      )}
                    </span>
                  )}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Today's news target progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={newsPct}
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/18"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    safeNewsTarget > 0 && progress.newsTargetMet
                      ? 'bg-emerald-300'
                      : 'bg-white'
                  }`}
                  style={{ width: `${newsPct}%` }}
                />
              </div>
            </div>

            {/* Facebook Videos */}
            <div>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-50">
                  <Video className="h-3.5 w-3.5 shrink-0 text-sky-200" />
                  <span>Facebook Videos</span>
                </span>
                <span className="flex items-baseline gap-1.5 tabular-nums whitespace-nowrap">
                  <span className="text-sm font-extrabold text-white">
                    {numberFormat.format(safeVideoCount)}
                  </span>
                  <span className="text-[11px] font-medium text-blue-100/75">
                    / {numberFormat.format(safeVideoTarget)}
                  </span>
                  {safeVideoTarget > 0 && (
                    <span className="text-[11px] font-semibold text-blue-100/80">
                      ·{' '}
                      {progress.videoTargetMet ? (
                        <span className="text-emerald-300">Done</span>
                      ) : (
                        `${numberFormat.format(progress.remainingVideos)} left`
                      )}
                    </span>
                  )}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Today's video target progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={videoPct}
                className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/18"
              >
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    safeVideoTarget > 0 && progress.videoTargetMet
                      ? 'bg-emerald-300'
                      : 'bg-sky-200'
                  }`}
                  style={{ width: `${videoPct}%` }}
                />
              </div>
            </div>

            {isOffDay && (
              <p className="text-[11px] font-medium text-amber-100/95">
                Today is marked as your offday — no daily target assigned.
              </p>
            )}
          </>
        )}
      </div>

      {/* Primary & Secondary CTAs */}
      <div className="relative mt-5 flex flex-col gap-2">
        <Link
          href="/submissions/news?submit=1"
          className="group flex h-11 w-full items-center justify-between rounded-xl bg-white px-4 text-xs font-extrabold text-[#1E3A8A] shadow-[0_10px_24px_-12px_rgba(15,23,42,0.5)] whitespace-nowrap transition hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <span className="inline-flex items-center gap-2">
            <Plus className="h-4 w-4 shrink-0" />
            <span>Submit News Article</span>
          </span>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-[#4E6BFF] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>

        <Link
          href="/submissions/videos?submit=1"
          className="group flex h-11 w-full items-center justify-between rounded-xl border border-white/30 bg-white/12 px-4 text-xs font-bold text-white backdrop-blur-md whitespace-nowrap transition hover:bg-white/22 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
        >
          <span className="inline-flex items-center gap-2">
            <Plus className="h-4 w-4 shrink-0" />
            <span>Submit Facebook Video</span>
          </span>
          <ArrowUpRight className="h-4 w-4 shrink-0 text-blue-100 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </Link>
      </div>
    </section>
  );
}
