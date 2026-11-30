'use client';

import React, { useEffect, useState } from 'react';
import type { IAdminDashboardStats } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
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

const podiumStyles: Record<number, { card: string; badge: string; icon: string; avatar: string; progress: string; label: string }> = {
  1: {
    card: 'bg-gradient-to-br from-[#101735] via-[#1B2860] to-[#3556E8] text-white shadow-[0_24px_54px_-28px_rgba(27,40,96,0.7)] ring-1 ring-white/20 md:-translate-y-3',
    badge: 'border border-amber-200/30 bg-white/10 text-amber-100',
    icon: 'bg-amber-300/15 text-amber-200 ring-amber-100/25',
    avatar: 'bg-white/15 text-white ring-white/25',
    progress: 'bg-gradient-to-r from-amber-300 via-blue-100 to-white',
    label: 'Top performer',
  },
  2: {
    card: 'bg-gradient-to-br from-[#2479E8] via-[#2F8FCF] to-[#36B6D8] text-white shadow-[0_18px_34px_-18px_rgba(36,121,232,0.5)] ring-1 ring-white/20',
    badge: 'border border-white/25 bg-white/15 text-white',
    icon: 'bg-white/15 text-sky-100 ring-white/20',
    avatar: 'bg-white/15 text-white ring-white/25',
    progress: 'bg-gradient-to-r from-cyan-100 to-white',
    label: 'Silver performer',
  },
  3: {
    card: 'bg-gradient-to-br from-[#6D5AE8] via-[#6846D4] to-[#4934A6] text-white shadow-[0_18px_34px_-18px_rgba(91,65,194,0.5)] ring-1 ring-white/20',
    badge: 'border border-white/25 bg-white/15 text-white',
    icon: 'bg-white/15 text-purple-100 ring-white/20',
    avatar: 'bg-white/15 text-white ring-white/25',
    progress: 'bg-gradient-to-r from-fuchsia-200 to-white',
    label: 'Bronze performer',
  },
};

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';
}

function PerformerCard({ performer, leaderTotal }: { performer: Performer; leaderTotal: number }) {
  const rank = performer.rank;
  const style = podiumStyles[rank];
  const total = performer.totalWorks ?? 0;
  const progress = leaderTotal > 0 ? Math.round((total / leaderTotal) * 100) : 0;
  const Icon = rank === 1 ? Crown : Medal;

  return (
    <article
      className={`relative flex min-h-[218px] flex-col overflow-hidden rounded-2xl p-4 transition duration-200 hover:-translate-y-0.5 sm:p-5 ${style.card} ${
        rank === 1 ? 'order-1 md:order-2' : rank === 2 ? 'order-2 md:order-1' : 'order-3'
      }`}
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex items-center justify-between">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] ${style.badge}`}>
          <Icon className={`h-3.5 w-3.5 rounded-full p-0.5 ring-1 ${style.icon}`} />
          {style.label}
        </span>
        <span className="text-[10px] font-extrabold text-white/75">
          RANK {String(rank).padStart(2, '0')}
        </span>
      </div>

      <div className="relative mt-4 flex items-center gap-3">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl text-base font-extrabold ring-1 ${style.avatar}`}>
          {performer.avatarUrl ? (
            <img src={performer.avatarUrl} alt="" className="h-full w-full rounded-xl object-cover" />
          ) : (
            getInitials(performer.name)
          )}
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-base font-extrabold tracking-tight text-white">
            {performer.name}
          </h2>
          <p className="mt-0.5 text-xs text-white/75">
            Newsroom contributor
          </p>
        </div>
      </div>

      <div className="relative mt-auto border-t border-white/20 pt-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/75">
              Total productivity
            </p>
            <p className="mt-1 text-2xl font-black tracking-tight text-white">
              {numberFormat.format(total)}
              <span className="ml-1.5 text-xs font-semibold text-white/75">works</span>
            </p>
          </div>
          <span className="mb-1 rounded-lg border border-white/20 bg-white/15 px-2 py-1 text-[10px] font-bold text-white">
            {performer.newsCount ?? 0} news · {performer.videoCount ?? 0} videos
          </span>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20">
          <div
            className={`h-full rounded-full ${style.progress}`}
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
  const leaderMargin = performers.length > 1
    ? Math.max(0, leaderTotal - (performers[1]?.totalWorks ?? 0))
    : leaderTotal;
  const podiumGridClass = performers.length === 1
    ? 'mx-auto max-w-sm grid-cols-1'
    : performers.length === 2
      ? 'mx-auto max-w-3xl grid-cols-1 md:grid-cols-2'
      : 'mx-auto max-w-5xl grid-cols-1 md:grid-cols-3';

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <section className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#101735] via-[#1B2860] to-[#3556E8] px-6 py-6 text-white shadow-[0_24px_70px_-34px_rgba(27,40,96,0.65)] sm:px-8 sm:py-7">
        <div className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-[#90A2FF]/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-[-120px] right-[22%] h-56 w-56 rounded-full bg-[#7C3AED]/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-100 backdrop-blur">
              <Trophy className="h-3.5 w-3.5 text-amber-300" />
              Team leaderboard
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
              Worker Performance &amp; Leaderboard
            </h1>
            <p className="mt-2 text-sm leading-6 text-indigo-100/80">
              Celebrate your top contributors and track newsroom output across approved and flagged work.
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white/90 backdrop-blur sm:self-auto">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
            </span>
            Live team rankings
          </span>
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
            Try again
          </button>
        </div>
      )}

      <section aria-label="Leaderboard overview" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[
          { label: 'Ranked contributors', value: performers.length, detail: 'Top team performers', icon: Users, gradient: 'from-[#343182] via-[#4B55B9] to-[#5574FF]', badge: 'Team' },
          { label: 'Top 5 productivity', value: topFiveTotal, detail: 'Combined eligible works', icon: CheckCircle2, gradient: 'from-[#2479E8] via-[#2F8FCF] to-[#36B6D8]', badge: 'Total' },
          { label: 'News published', value: topFiveNews, detail: 'From top contributors', icon: Newspaper, gradient: 'from-[#9865FF] via-[#7C3AED] to-[#6424D3]', badge: 'News' },
          { label: 'Videos uploaded', value: topFiveVideos, detail: 'From top contributors', icon: Video, gradient: 'from-[#FB4568] via-[#E11D48] to-[#BE123C]', badge: 'Video' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`group relative isolate overflow-hidden rounded-[22px] bg-gradient-to-br p-4 text-white shadow-[0_16px_30px_-18px_rgba(35,32,104,0.55)] ring-1 ring-white/15 transition duration-200 hover:-translate-y-1 sm:p-5 ${card.gradient}`}
            >
              <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-white/15 blur-2xl transition-colors group-hover:bg-white/20" />
              <div className="relative flex items-center justify-between gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/15 shadow-inner">
                  <Icon className="h-4 w-4 text-white" />
                </div>
                <span className="rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[9px] font-bold text-white/85">
                  {card.badge}
                </span>
              </div>
              <div className="relative mt-4">
                <p className="text-[11px] font-semibold text-white/75">{card.label}</p>
                <p className="mt-1 text-3xl font-black leading-none tracking-tight tabular-nums">
                  {loading ? '—' : numberFormat.format(card.value)}
                </p>
                <p className="mt-2 truncate text-[10px] font-medium text-white/70">{card.detail}</p>
              </div>
            </div>
          );
        })}
      </section>

      <section aria-labelledby="podium-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">Team highlights</p>
            <h2 id="podium-heading" className="mt-1 text-xl font-extrabold tracking-tight text-slate-900">Leaderboard podium</h2>
          </div>
          {performers.length > 0 && (
            <span className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
              <Award className="h-4 w-4 text-amber-600" />
              Leading by <strong>{numberFormat.format(leaderMargin)} {leaderMargin === 1 ? 'work' : 'works'}</strong>
            </span>
          )}
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-[250px] animate-pulse rounded-[26px] border border-slate-200 bg-white p-5">
                <div className="h-5 w-28 rounded-full bg-slate-100" />
                <div className="mt-7 flex items-center gap-3">
                  <div className="h-14 w-14 rounded-2xl bg-slate-100" />
                  <div className="space-y-2"><div className="h-4 w-32 rounded bg-slate-100" /><div className="h-3 w-24 rounded bg-slate-100" /></div>
                </div>
                <div className="mt-9 h-10 w-24 rounded bg-slate-100" />
                <div className="mt-5 h-1.5 rounded-full bg-slate-100" />
              </div>
            ))}
          </div>
        ) : performers.length === 0 ? (
          <div className="rounded-[26px] border border-dashed border-slate-300 bg-white px-6 py-12 text-center shadow-sm">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-500 via-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25">
              <Trophy className="h-6 w-6" />
            </span>
            <h3 className="mt-4 font-bold text-slate-900">Your leaderboard starts here</h3>
            <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">
              Worker rankings will appear once the team has approved or flagged news and video submissions.
            </p>
          </div>
        ) : (
          <div className={`grid items-stretch gap-3 ${podiumGridClass}`}>
            {performers.slice(0, 3).map((performer) => (
              <PerformerCard key={performer.workerId} performer={performer} leaderTotal={leaderTotal} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="ranking-heading" className="overflow-hidden rounded-[26px] border border-white bg-white/95 shadow-[0_18px_52px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center md:justify-between md:p-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
                <Award className="h-4 w-4" />
              </div>
              <h2 id="ranking-heading" className="text-base font-extrabold tracking-tight text-slate-900">Organization leaderboard</h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">Compare worker output and see the gap to the current leader.</p>
          </div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1.5 text-[10px] font-bold text-emerald-700">
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
            Rankings use Dhaka timezone
          </span>
        </div>

        <div className="hidden grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(5rem,0.55fr))_minmax(7rem,0.8fr)] items-center gap-4 bg-slate-50/80 px-6 py-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 sm:grid">
          <span>Worker</span>
          <span className="text-center">News</span>
          <span className="text-center">Videos</span>
          <span className="text-center">Total works</span>
          <span className="text-right">To leader</span>
        </div>

        {loading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((item) => <div key={item} className="h-14 animate-pulse rounded-xl bg-slate-50" />)}
          </div>
        ) : performers.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">There are no worker rankings to display yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {performers.map((performer) => {
              const share = leaderTotal > 0 ? Math.round(((performer.totalWorks ?? 0) / leaderTotal) * 100) : 0;
              const rank = performer.rank;
              const isLeader = rank === 1;

              return (
                <div
                  key={performer.workerId}
                  className={`grid grid-cols-2 items-center gap-x-3 gap-y-3 px-4 py-4 transition-colors hover:bg-slate-50/80 sm:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(5rem,0.55fr))_minmax(7rem,0.8fr)] sm:gap-4 sm:px-6 ${
                    isLeader ? 'bg-gradient-to-r from-blue-50/90 via-indigo-50/50 to-white' : ''
                  }`}
                >
                  <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold ${
                      rank === 1 ? 'bg-gradient-to-br from-amber-300 to-orange-400 text-white shadow-sm shadow-amber-300/40' : rank === 2 ? 'bg-gradient-to-br from-sky-100 to-blue-200 text-blue-800' : rank === 3 ? 'bg-gradient-to-br from-orange-100 to-rose-200 text-rose-800' : 'bg-slate-50 text-slate-500'
                    }`}>
                      {rank <= 3 ? <Medal className="h-4 w-4" /> : `#${rank}`}
                    </span>
                    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      rank === 1 ? 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-md shadow-blue-500/20' : rank === 2 ? 'bg-gradient-to-br from-sky-100 to-cyan-200 text-cyan-900' : rank === 3 ? 'bg-gradient-to-br from-rose-100 to-orange-200 text-rose-800' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {performer.avatarUrl ? (
                        <img src={performer.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
                      ) : getInitials(performer.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{performer.name}</p>
                      <p className="truncate text-[11px] text-slate-400">Newsroom contributor</p>
                    </div>
                    {isLeader && <span className="ml-auto hidden shrink-0 rounded-full bg-blue-100 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-blue-700 lg:inline-flex">Leader</span>}
                  </div>

                  <div className="flex items-baseline justify-between sm:block sm:text-center">
                    <span className="text-[10px] font-medium text-slate-400 sm:hidden">News</span>
                    <span className="inline-flex min-w-9 justify-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-100">{numberFormat.format(performer.newsCount ?? 0)}</span>
                  </div>
                  <div className="flex items-baseline justify-between sm:block sm:text-center">
                    <span className="text-[10px] font-medium text-slate-400 sm:hidden">Videos</span>
                    <span className="inline-flex min-w-9 justify-center rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-bold text-cyan-700 ring-1 ring-cyan-100">{numberFormat.format(performer.videoCount ?? 0)}</span>
                  </div>
                  <div className="flex items-baseline justify-between sm:block sm:text-center">
                    <span className="text-[10px] font-medium text-slate-400 sm:hidden">Total works</span>
                    <span className="inline-flex min-w-9 justify-center rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-extrabold text-indigo-800 ring-1 ring-indigo-100">{numberFormat.format(performer.totalWorks ?? 0)}</span>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-slate-400 sm:hidden">Compared to leader</span>
                      <span className={`inline-flex items-center gap-1 text-[11px] font-bold ${isLeader ? 'text-emerald-700' : rank === 2 ? 'text-cyan-700' : rank === 3 ? 'text-orange-700' : 'text-blue-700'}`}>
                        {share}%
                        {isLeader && <ArrowUpRight className="h-3 w-3" />}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div className={`h-full rounded-full ${
                        isLeader ? 'bg-gradient-to-r from-emerald-400 via-cyan-500 to-blue-600' : rank === 2 ? 'bg-gradient-to-r from-cyan-400 to-blue-500' : rank === 3 ? 'bg-gradient-to-r from-amber-400 to-rose-500' : 'bg-gradient-to-r from-blue-300 to-violet-400'
                      }`} style={{ width: `${share}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex items-center gap-2 border-t border-blue-100 bg-gradient-to-r from-blue-50/70 via-violet-50/40 to-white px-5 py-3 text-[11px] text-slate-600 sm:px-6">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          Only approved and flagged submissions count toward productivity.
        </div>
      </section>
    </div>
  );
}
