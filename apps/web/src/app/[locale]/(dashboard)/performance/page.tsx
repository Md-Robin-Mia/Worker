'use client';

import React, { useEffect, useState } from 'react';
import type { IAdminDashboardStats } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import PageHero from '@/components/layout/PageHero';
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Crown,
  Medal,
  Newspaper,
  RefreshCw,
  Trophy,
  Video,
  Users,
} from 'lucide-react';

type Performer = IAdminDashboardStats['topPerformers'][number];

const numberFormat = new Intl.NumberFormat();

function getInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

function PerformerCard({ performer, leaderTotal }: { performer: Performer; leaderTotal: number }) {
  const rank = performer.rank;
  const total = performer.totalWorks ?? 0;
  const progress = leaderTotal > 0 ? Math.round((total / leaderTotal) * 100) : 0;
  const isFirst = rank === 1;
  const isSecond = rank === 2;
  const Icon = isFirst ? Crown : Medal;

  const rankLabel = isFirst ? 'Top Performer' : isSecond ? '2nd Place' : '3rd Place';

  if (isFirst) {
    return (
      <article className="order-1 md:order-2 md:-translate-y-2 relative flex min-h-[224px] flex-col overflow-hidden rounded-2xl border border-[#1E3158] bg-gradient-to-br from-[#14213D] via-[#1B2D59] to-[#26418A] p-5 text-white shadow-[0_16px_38px_-20px_rgba(20,33,61,0.75)] transition duration-200 hover:-translate-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-300">
            <Icon className="h-4 w-4 shrink-0" />
            {rankLabel}
          </span>
          <span className="text-[11px] font-bold tabular-nums text-blue-200/80">
            RANK {String(rank).padStart(2, '0')}
          </span>
        </div>

        <div className="mt-5 flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/20 bg-white/10 text-base font-extrabold text-white">
            {performer.avatarUrl ? (
              <img
                src={performer.avatarUrl}
                alt={performer.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              getInitials(performer.name)
            )}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-base font-extrabold tracking-tight text-white">
              {performer.name}
            </h2>
            <p className="mt-0.5 text-xs text-blue-100/75">Newsroom contributor</p>
          </div>
        </div>

        <div className="mt-auto border-t border-white/15 pt-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-blue-200/80">
                Total productivity
              </p>
              <p className="mt-1 text-3xl font-extrabold tracking-tight tabular-nums text-white">
                {numberFormat.format(total)}
                <span className="ml-1.5 text-xs font-semibold text-blue-200/80">works</span>
              </p>
            </div>
            <p className="mb-1 text-xs font-semibold tabular-nums text-blue-100/90">
              {numberFormat.format(performer.newsCount ?? 0)} news · {numberFormat.format(performer.videoCount ?? 0)} videos
            </p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-amber-300" style={{ width: `${progress}%` }} />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article
      className={`relative flex min-h-[224px] flex-col overflow-hidden rounded-[22px] border border-white/15 bg-gradient-to-br p-5 text-white shadow-lg transition duration-200 hover:-translate-y-0.5 ${
        isSecond
          ? 'order-2 md:order-1 from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20'
          : 'order-3 from-[#8B5CF6] via-[#7C3AED] to-[#6D28D9] shadow-purple-500/20'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white/95">
          <Icon className="h-4 w-4 shrink-0 text-amber-200" />
          {rankLabel}
        </span>
        <span className="text-[11px] font-bold tabular-nums text-white/80">
          RANK {String(rank).padStart(2, '0')}
        </span>
      </div>

      <div className="mt-5 flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/20 bg-white/15 text-base font-extrabold text-white">
          {performer.avatarUrl ? (
            <img
              src={performer.avatarUrl}
              alt={performer.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            getInitials(performer.name)
          )}
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-base font-extrabold tracking-tight text-white">
            {performer.name}
          </h2>
          <p className="mt-0.5 text-xs text-white/75">Newsroom contributor</p>
        </div>
      </div>

      <div className="mt-auto border-t border-white/15 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/75">
              Total productivity
            </p>
            <p className="mt-1 text-3xl font-black tracking-tight tabular-nums text-white">
              {numberFormat.format(total)}
              <span className="ml-1.5 text-xs font-semibold text-white/80">works</span>
            </p>
          </div>
          <p className="mb-1 text-xs font-semibold tabular-nums text-white/90">
            {numberFormat.format(performer.newsCount ?? 0)} news · {numberFormat.format(performer.videoCount ?? 0)} videos
          </p>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-white"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </article>
  );
}

export default function PerformancePage() {
  const [stats, setStats] = useState<IAdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    const loadPerformance = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await apiRequest<IAdminDashboardStats>('/dashboard/admin');
        if (!active) return;
        if (response.success && response.data) {
          setStats(response.data);
        } else {
          setError(response.message || 'Performance data could not be loaded.');
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Performance data could not be loaded.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadPerformance();
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const performers = stats?.topPerformers ?? [];
  const leaderTotal = performers[0]?.totalWorks ?? 0;
  const topFiveTotal = performers.reduce((sum, performer) => sum + (performer.totalWorks ?? 0), 0);
  const topFiveNews = performers.reduce((sum, performer) => sum + (performer.newsCount ?? 0), 0);
  const topFiveVideos = performers.reduce((sum, performer) => sum + (performer.videoCount ?? 0), 0);
  const leaderMargin =
    performers.length > 1
      ? Math.max(0, leaderTotal - (performers[1]?.totalWorks ?? 0))
      : leaderTotal;
  const podiumGridClass =
    performers.length === 1
      ? 'mx-auto max-w-sm grid-cols-1'
      : performers.length === 2
        ? 'mx-auto max-w-3xl grid-cols-1 md:grid-cols-2'
        : 'mx-auto max-w-5xl grid-cols-1 md:grid-cols-3';

  const summaryCards = [
    {
      label: 'Ranked Contributors',
      value: performers.length,
      detail: 'Top team performers',
      icon: Users,
      gradient: 'from-[#172554] via-[#24418C] to-[#4E6BFF] shadow-blue-900/15',
    },
    {
      label: 'Top 5 Productivity',
      value: topFiveTotal,
      detail: 'Combined eligible works',
      icon: CheckCircle2,
      gradient: 'from-[#10B981] via-[#059669] to-[#047857] shadow-emerald-500/20',
    },
    {
      label: 'News Published',
      value: topFiveNews,
      detail: 'From top contributors',
      icon: Newspaper,
      gradient: 'from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20',
    },
    {
      label: 'Videos Uploaded',
      value: topFiveVideos,
      detail: 'From top contributors',
      icon: Video,
      gradient: 'from-[#F43F5E] via-[#E11D48] to-[#BE123C] shadow-rose-500/20',
    },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Worker Performance & Leaderboard"
        description="Celebrate your top contributors and track newsroom output across approved and flagged work."
        eyebrow="Team leaderboard"
        icon={Trophy}
      />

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
            Try again
          </button>
        </div>
      )}

      <section aria-label="Leaderboard overview" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`relative overflow-hidden rounded-[22px] border border-white/15 bg-gradient-to-br p-4 text-white shadow-lg sm:p-5 ${card.gradient}`}
            >
              <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
              <div className="relative flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white/90">{card.label}</span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/15 text-white">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="relative mt-3 text-3xl font-black tracking-tight tabular-nums text-white">
                {loading ? '—' : numberFormat.format(card.value)}
              </p>
              <p className="relative mt-1 truncate text-[11px] font-medium text-white/75">{card.detail}</p>
            </div>
          );
        })}
      </section>

      <section aria-labelledby="podium-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
              Team highlights
            </p>
            <h2 id="podium-heading" className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900">
              Leaderboard podium
            </h2>
          </div>
          {performers.length > 0 && (
            <span className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
              <Award className="h-4 w-4 text-amber-600" />
              Leading by{' '}
              <strong className="tabular-nums">
                {numberFormat.format(leaderMargin)} {leaderMargin === 1 ? 'work' : 'works'}
              </strong>
            </span>
          )}
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-[224px] animate-pulse rounded-2xl border border-slate-200 bg-white p-5">
                <div className="h-4 w-28 rounded bg-slate-100" />
                <div className="mt-6 flex items-center gap-3">
                  <div className="h-12 w-12 rounded-xl bg-slate-100" />
                  <div className="space-y-2">
                    <div className="h-4 w-32 rounded bg-slate-100" />
                    <div className="h-3 w-24 rounded bg-slate-100" />
                  </div>
                </div>
                <div className="mt-9 h-8 w-24 rounded bg-slate-100" />
                <div className="mt-4 h-1.5 rounded-full bg-slate-100" />
              </div>
            ))}
          </div>
        ) : performers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center shadow-[0_2px_10px_-4px_rgba(20,33,61,0.06)]">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
              <Trophy className="h-6 w-6" />
            </span>
            <h3 className="mt-4 text-sm font-bold text-slate-900">Your leaderboard starts here</h3>
            <p className="mx-auto mt-1 max-w-md text-xs leading-6 text-slate-500">
              Worker rankings will appear once the team has approved or flagged news and video submissions.
            </p>
          </div>
        ) : (
          <div className={`grid items-stretch gap-4 ${podiumGridClass}`}>
            {performers.slice(0, 3).map((performer) => (
              <PerformerCard key={performer.workerId} performer={performer} leaderTotal={leaderTotal} />
            ))}
          </div>
        )}
      </section>

      <section
        aria-labelledby="ranking-heading"
        className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70"
      >
        <div className="flex flex-col gap-3 border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] p-5 text-white md:flex-row md:items-center md:justify-between md:p-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-white">
                <Award className="h-4 w-4" />
              </div>
              <h2 id="ranking-heading" className="text-base font-extrabold tracking-tight text-white">
                Organization leaderboard
              </h2>
            </div>
            <p className="mt-1 text-xs text-teal-50/85">
              Compare worker output and see the gap to the current leader.
            </p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-white/20 bg-white/15 px-3 py-1 text-xs font-semibold text-white">
            <Trophy className="h-3.5 w-3.5 text-amber-300" />
            Rankings use Asia/Dhaka timezone
          </span>
        </div>

        <div className="hidden grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(5rem,0.55fr))_minmax(8rem,0.85fr)] items-center gap-4 border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-white sm:grid">
          <span>Worker</span>
          <span className="text-right">News</span>
          <span className="text-right">Videos</span>
          <span className="text-right">Total Works</span>
          <span className="text-right">Vs. Leader</span>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="h-14 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : performers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            There are no worker rankings to display yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {performers.map((performer) => {
              const share = leaderTotal > 0 ? Math.round(((performer.totalWorks ?? 0) / leaderTotal) * 100) : 0;
              const rank = performer.rank;
              const isLeader = rank === 1;

              return (
                <div
                  key={performer.workerId}
                  className={`grid grid-cols-2 items-center gap-x-3 gap-y-3 px-4 py-3.5 transition-colors hover:bg-slate-50/70 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(5rem,0.55fr))_minmax(8rem,0.85fr)] sm:gap-4 sm:px-6 ${
                    isLeader ? 'bg-indigo-50/40' : ''
                  }`}
                >
                  <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${
                        rank === 1
                          ? 'bg-amber-100 text-amber-800'
                          : rank === 2
                            ? 'bg-indigo-100 text-[#4E6BFF]'
                            : rank === 3
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {rank <= 3 ? <Medal className="h-4 w-4" /> : `#${rank}`}
                    </span>
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold ${
                        rank === 1
                          ? 'bg-[#14213D] text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {performer.avatarUrl ? (
                        <img
                          src={performer.avatarUrl}
                          alt={performer.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full rounded-full object-cover"
                        />
                      ) : (
                        getInitials(performer.name)
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{performer.name}</p>
                      <p className="truncate text-[11px] text-slate-400">
                        {isLeader ? 'Top contributor' : 'Newsroom contributor'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-baseline justify-between sm:block sm:text-right">
                    <span className="text-[10px] font-medium text-slate-400 sm:hidden">News</span>
                    <span className="text-xs font-bold tabular-nums text-slate-700">
                      {numberFormat.format(performer.newsCount ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between sm:block sm:text-right">
                    <span className="text-[10px] font-medium text-slate-400 sm:hidden">Videos</span>
                    <span className="text-xs font-bold tabular-nums text-slate-700">
                      {numberFormat.format(performer.videoCount ?? 0)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between sm:block sm:text-right">
                    <span className="text-[10px] font-medium text-slate-400 sm:hidden">Total works</span>
                    <span className="text-sm font-extrabold tabular-nums text-slate-900">
                      {numberFormat.format(performer.totalWorks ?? 0)}
                    </span>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-slate-400 sm:hidden">Vs. leader</span>
                      <span
                        className={`ml-auto inline-flex items-center gap-1 text-[11px] font-bold tabular-nums ${
                          isLeader ? 'text-emerald-700' : 'text-slate-600'
                        }`}
                      >
                        {share}%
                        {isLeader && <ArrowUpRight className="h-3 w-3" />}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${isLeader ? 'bg-emerald-500' : 'bg-[#4E6BFF]'}`}
                        style={{ width: `${share}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-[11px] font-medium text-slate-500 sm:px-6">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          Only approved and flagged submissions count toward productivity.
        </div>
      </section>
    </div>
  );
}
