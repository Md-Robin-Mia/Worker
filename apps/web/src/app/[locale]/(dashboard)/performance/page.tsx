'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  calculateTargetCompletion,
  type IAdminDashboardStats,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import PageHero from '@/components/layout/PageHero';
import {
  AlertCircle,
  ArrowDownUp,
  ArrowUpRight,
  Award,
  BarChart3,
  CheckCircle2,
  Crown,
  Medal,
  Newspaper,
  RefreshCw,
  Search,
  Target,
  Trophy,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type Performer = IAdminDashboardStats['topPerformers'][number];

interface DailyWorkerProgress {
  workerId: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  departmentName?: string;
  todayNewsCount?: number;
  todayNewsTarget?: number;
  todayVideoCount?: number;
  todayVideoTarget?: number;
  targetCompletionPercentage?: number;
}

interface PerformanceDashboardPayload extends Partial<IAdminDashboardStats> {
  topPerformers?: Performer[];
  dailyWorkersProgress?: DailyWorkerProgress[];
}

type TableViewMode = 'leaderboard' | 'today';
type LeaderboardSortKey = 'total' | 'news' | 'videos';
type TodaySortKey = 'completion' | 'total' | 'news' | 'videos';

const numberFormat = new Intl.NumberFormat();

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

function getShortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return name.trim();
  return `${parts[0]} ${parts[1][0]}.`;
}

function PodiumMedallion({
  performer,
  leaderTotal,
  selected,
  onSelect,
}: {
  performer: Performer;
  leaderTotal: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const rank = performer.rank;
  const total = performer.totalWorks ?? 0;
  const news = performer.newsCount ?? 0;
  const videos = performer.videoCount ?? 0;
  const vsLeaderPct = leaderTotal > 0 ? Math.round((total / leaderTotal) * 100) : 0;
  const newsPct = total > 0 ? Math.round((news / total) * 100) : 50;
  const videoPct = total > 0 ? 100 - newsPct : 50;

  const isFirst = rank === 1;
  const isSecond = rank === 2;
  const Icon = isFirst ? Crown : Medal;
  const rankTitle = isFirst ? 'Champion' : isSecond ? 'Runner-up' : '3rd Place';

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative flex flex-col items-center overflow-hidden rounded-[22px] border px-4 pb-4 pt-5 text-center backdrop-blur-xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4E6BFF] ${
        isFirst
          ? 'order-1 md:order-2 md:-mt-3 border-white/30 bg-gradient-to-b from-[#172554] via-[#24418C] to-[#4E6BFF] text-white shadow-[0_22px_48px_-20px_rgba(23,37,84,0.72),inset_0_1px_1px_rgba(255,255,255,0.4)]'
          : isSecond
            ? 'order-2 md:order-1 border-white/90 bg-gradient-to-b from-[#EEF2FF]/90 to-white/85 text-slate-900 shadow-[0_14px_34px_-18px_rgba(45,73,216,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] hover:border-indigo-300'
            : 'order-3 border-white/90 bg-gradient-to-b from-[#F5F3FF]/90 to-white/85 text-slate-900 shadow-[0_14px_34px_-18px_rgba(124,58,237,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] hover:border-violet-300'
      } ${
        selected
          ? isFirst
            ? 'ring-2 ring-amber-300'
            : 'ring-2 ring-[#4E6BFF]'
          : 'hover:-translate-y-0.5'
      }`}
    >
      {isFirst && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
        />
      )}
      <div className="flex w-full items-center justify-between text-[11px] font-bold">
        <span
          className={`inline-flex items-center gap-1 ${
            isFirst ? 'text-amber-300' : isSecond ? 'text-[#3B55E6]' : 'text-violet-700'
          }`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
          {rankTitle}
        </span>
        <span
          className={`tabular-nums ${
            isFirst ? 'text-blue-200/80' : 'text-slate-400'
          }`}
        >
          #{rank}
        </span>
      </div>

      {/* Circular Medallion Avatar */}
      <div
        className={`relative mt-4 flex items-center justify-center rounded-full p-1 transition-transform duration-200 group-hover:scale-[1.03] ${
          isFirst
            ? 'h-20 w-20 bg-gradient-to-br from-amber-300 via-amber-400 to-yellow-200 shadow-lg shadow-amber-500/20'
            : isSecond
              ? 'h-16 w-16 bg-gradient-to-br from-[#4E6BFF] to-[#3B55E6]'
              : 'h-16 w-16 bg-gradient-to-br from-violet-500 to-purple-600'
        }`}
      >
        <div
          className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full text-base font-extrabold ${
            isFirst
              ? 'bg-[#14213D] text-white'
              : 'bg-white text-slate-800'
          }`}
        >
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
      </div>

      <h3
        className={`mt-3 w-full truncate text-sm font-extrabold tracking-tight ${
          isFirst ? 'text-white' : 'text-slate-900'
        }`}
      >
        {performer.name}
      </h3>

      <p
        className={`mt-1 flex items-baseline justify-center gap-1 leading-none tabular-nums ${
          isFirst ? 'text-white' : 'text-slate-900'
        }`}
      >
        <span className="text-2xl font-black tracking-tight">
          {numberFormat.format(total)}
        </span>
        <span
          className={`text-[11px] font-semibold ${
            isFirst ? 'text-blue-200/80' : 'text-slate-500'
          }`}
        >
          works
        </span>
      </p>

      <p
        className={`mt-1.5 text-[11px] font-medium tabular-nums ${
          isFirst ? 'text-blue-100/85' : 'text-slate-500'
        }`}
      >
        {numberFormat.format(news)} news · {numberFormat.format(videos)} videos
      </p>

      {/* Proportional News vs Video Split Bar */}
      <div className="mt-3.5 w-full space-y-1.5">
        <div
          className={`flex h-1.5 w-full overflow-hidden rounded-full ${
            isFirst ? 'bg-white/15' : 'bg-slate-200/80'
          }`}
          title={`${newsPct}% news · ${videoPct}% videos`}
        >
          <div
            className={isFirst ? 'h-full bg-amber-300' : 'h-full bg-[#4E6BFF]'}
            style={{ width: `${newsPct}%` }}
          />
          <div
            className="h-full bg-[#E11D48]"
            style={{ width: `${videoPct}%` }}
          />
        </div>
        <div
          className={`flex items-center justify-between text-[10px] font-semibold tabular-nums ${
            isFirst ? 'text-blue-200/80' : 'text-slate-400'
          }`}
        >
          <span>{newsPct}% news</span>
          <span>{vsLeaderPct}% of leader</span>
        </div>
      </div>
    </button>
  );
}

export default function PerformancePage() {
  const [stats, setStats] = useState<PerformanceDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [viewMode, setViewMode] = useState<TableViewMode>('leaderboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [leaderboardSort, setLeaderboardSort] = useState<LeaderboardSortKey>('total');
  const [todaySort, setTodaySort] = useState<TodaySortKey>('completion');
  const [selectedWorkerId, setSelectedWorkerId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadPerformance = async () => {
      setLoading(true);
      setError(null);
      try {
        let response = await apiRequest<PerformanceDashboardPayload>('/dashboard/admin');
        if (!response.success || !response.data) {
          response = await apiRequest<PerformanceDashboardPayload>('/dashboard/stats');
        }
        if (!active) return;
        if (response.success && response.data) {
          setStats(response.data);
        } else {
          setError(response.message || 'Performance data could not be loaded.');
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error ? loadError.message : 'Performance data could not be loaded.'
          );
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

  const performers = useMemo(() => stats?.topPerformers ?? [], [stats?.topPerformers]);
  const dailyProgressList = useMemo(
    () => stats?.dailyWorkersProgress ?? [],
    [stats?.dailyWorkersProgress]
  );

  const dailyProgressById = useMemo(() => {
    const map = new Map<string, DailyWorkerProgress>();
    for (const worker of dailyProgressList) {
      map.set(worker.workerId, worker);
    }
    return map;
  }, [dailyProgressList]);

  const leaderTotal = performers[0]?.totalWorks ?? 0;
  const topTotal = performers.reduce((sum, p) => sum + (p.totalWorks ?? 0), 0);
  const topNews = performers.reduce((sum, p) => sum + (p.newsCount ?? 0), 0);
  const topVideos = performers.reduce((sum, p) => sum + (p.videoCount ?? 0), 0);
  const newsSharePct = topTotal > 0 ? Math.round((topNews / topTotal) * 100) : 0;
  const videoSharePct = topTotal > 0 ? 100 - newsSharePct : 0;
  const leaderMargin =
    performers.length > 1
      ? Math.max(0, leaderTotal - (performers[1]?.totalWorks ?? 0))
      : leaderTotal;

  const chartData = useMemo(
    () =>
      performers.map((p) => ({
        workerId: p.workerId,
        shortName: getShortName(p.name),
        fullName: p.name,
        news: p.newsCount ?? 0,
        videos: p.videoCount ?? 0,
        total: p.totalWorks ?? 0,
      })),
    [performers]
  );

  const filteredPerformers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = query
      ? performers.filter((p) => {
          const dept = dailyProgressById.get(p.workerId)?.departmentName || p.department || '';
          return (
            p.name.toLowerCase().includes(query) ||
            dept.toLowerCase().includes(query)
          );
        })
      : [...performers];

    list.sort((a, b) => {
      if (leaderboardSort === 'news') return (b.newsCount ?? 0) - (a.newsCount ?? 0);
      if (leaderboardSort === 'videos') return (b.videoCount ?? 0) - (a.videoCount ?? 0);
      return (b.totalWorks ?? 0) - (a.totalWorks ?? 0);
    });
    return list;
  }, [performers, searchQuery, leaderboardSort, dailyProgressById]);

  const filteredTodayWorkers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = query
      ? dailyProgressList.filter(
          (w) =>
            w.name.toLowerCase().includes(query) ||
            (w.departmentName || '').toLowerCase().includes(query)
        )
      : [...dailyProgressList];

    list.sort((a, b) => {
      const aTotal = (a.todayNewsCount ?? 0) + (a.todayVideoCount ?? 0);
      const bTotal = (b.todayNewsCount ?? 0) + (b.todayVideoCount ?? 0);
      if (todaySort === 'news') return (b.todayNewsCount ?? 0) - (a.todayNewsCount ?? 0);
      if (todaySort === 'videos') return (b.todayVideoCount ?? 0) - (a.todayVideoCount ?? 0);
      if (todaySort === 'total') return bTotal - aTotal;
      const aPct = calculateTargetCompletion({
        newsCount: a.todayNewsCount ?? 0,
        newsTarget: a.todayNewsTarget ?? 0,
        videoCount: a.todayVideoCount ?? 0,
        videoTarget: a.todayVideoTarget ?? 0,
      }).completionPercentage;
      const bPct = calculateTargetCompletion({
        newsCount: b.todayNewsCount ?? 0,
        newsTarget: b.todayNewsTarget ?? 0,
        videoCount: b.todayVideoCount ?? 0,
        videoTarget: b.todayVideoTarget ?? 0,
      }).completionPercentage;
      const pctDiff = bPct - aPct;
      return pctDiff !== 0 ? pctDiff : bTotal - aTotal;
    });
    return list;
  }, [dailyProgressList, searchQuery, todaySort]);

  const selectedPerformer = useMemo(() => {
    if (!selectedWorkerId) return null;
    return performers.find((p) => p.workerId === selectedWorkerId) ?? null;
  }, [performers, selectedWorkerId]);

  const selectedDailyProgress = useMemo(() => {
    if (!selectedWorkerId) return null;
    return dailyProgressById.get(selectedWorkerId) ?? null;
  }, [dailyProgressById, selectedWorkerId]);

  const podiumGridClass =
    performers.length === 1
      ? 'mx-auto max-w-xs grid-cols-1'
      : performers.length === 2
        ? 'mx-auto max-w-2xl grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 md:grid-cols-3';

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Worker Performance & Leaderboard"
        description="Compare contributor rankings, news-to-video output balance, and daily target pace across your newsroom."
        eyebrow="Team performance"
        icon={Trophy}
      >
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          disabled={loading}
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-white/25 bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/25 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh rankings</span>
        </button>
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
            className="inline-flex shrink-0 items-center gap-2 self-start whitespace-nowrap rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Try again
          </button>
        </div>
      )}

      {/* 4-COLUMN KPI STRIP */}
      <section aria-label="Leaderboard summary" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#172554] via-[#24418C] to-[#4E6BFF] p-4 text-white shadow-[0_18px_36px_-18px_rgba(23,37,84,0.55),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
          <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/90">Ranked Contributors</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="relative mt-3 text-3xl font-black tracking-tight tabular-nums text-white">
            {loading ? '—' : numberFormat.format(performers.length)}
          </p>
          <p className="relative mt-1 truncate text-[11px] font-medium text-white/80 tabular-nums">
            {stats?.activeWorkers ? `${numberFormat.format(stats.activeWorkers)} active staff` : 'Top leaderboard tiers'}
          </p>
        </div>

        <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#10B981] via-[#059669] to-[#047857] p-4 text-white shadow-[0_18px_36px_-18px_rgba(5,150,105,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
          <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/90">Leaderboard Output</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="relative mt-3 text-3xl font-black tracking-tight tabular-nums text-white">
            {loading ? '—' : numberFormat.format(topTotal)}
          </p>
          <p className="relative mt-1 truncate text-[11px] font-medium text-white/80 tabular-nums">
            {numberFormat.format(topNews)} news · {numberFormat.format(topVideos)} videos
          </p>
        </div>

        <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] p-4 text-white shadow-[0_18px_36px_-18px_rgba(63,93,247,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
          <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/90">Articles Published</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
              <Newspaper className="h-4 w-4" />
            </span>
          </div>
          <p className="relative mt-3 text-3xl font-black tracking-tight tabular-nums text-white">
            {loading ? '—' : numberFormat.format(topNews)}
          </p>
          <p className="relative mt-1 truncate text-[11px] font-medium text-white/80 tabular-nums">
            {newsSharePct}% of ranked output
          </p>
        </div>

        <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#F43F5E] via-[#E11D48] to-[#BE123C] p-4 text-white shadow-[0_18px_36px_-18px_rgba(225,29,72,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
          <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/90">Videos Uploaded</span>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
              <Video className="h-4 w-4" />
            </span>
          </div>
          <p className="relative mt-3 text-3xl font-black tracking-tight tabular-nums text-white">
            {loading ? '—' : numberFormat.format(topVideos)}
          </p>
          <p className="relative mt-1 truncate text-[11px] font-medium text-white/80 tabular-nums">
            {videoSharePct}% of ranked output
          </p>
        </div>
      </section>

      {/* CHAMPIONS PODIUM + OUTPUT MIX CHART SPLIT */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 xl:items-stretch">
        {/* LEFT: CHAMPIONS PODIUM */}
        <section
          aria-labelledby="podium-heading"
          className="flex flex-col justify-between rounded-[26px] border border-white/80 bg-white/75 p-5 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl sm:p-6 xl:col-span-7"
        >
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                Top 3 contributors
              </p>
              <h2 id="podium-heading" className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900">
                Leaderboard podium
              </h2>
            </div>
            {performers.length > 0 && (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 tabular-nums">
                <Award className="h-4 w-4 text-amber-500" />
                <span>
                  Leading by{' '}
                  <strong className="font-extrabold text-slate-900">
                    {numberFormat.format(leaderMargin)} {leaderMargin === 1 ? 'work' : 'works'}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="text-slate-400">Click card to inspect</span>
              </p>
            )}
          </div>

          {loading ? (
            <div className="grid gap-4 md:grid-cols-3">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-[246px] animate-pulse rounded-[22px] bg-slate-100" />
              ))}
            </div>
          ) : performers.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-12 text-center">
              <Trophy className="h-8 w-8 text-[#4E6BFF]" />
              <h3 className="mt-3 text-sm font-bold text-slate-900">Your leaderboard starts here</h3>
              <p className="mt-1 max-w-md text-xs leading-6 text-slate-500">
                Worker rankings will appear once the team has approved or flagged news and video submissions.
              </p>
            </div>
          ) : (
            <div className={`grid items-end gap-3.5 pt-2 ${podiumGridClass}`}>
              {performers.slice(0, 3).map((performer) => (
                <PodiumMedallion
                  key={performer.workerId}
                  performer={performer}
                  leaderTotal={leaderTotal}
                  selected={selectedWorkerId === performer.workerId}
                  onSelect={() =>
                    setSelectedWorkerId((prev) =>
                      prev === performer.workerId ? null : performer.workerId
                    )
                  }
                />
              ))}
            </div>
          )}
        </section>

        {/* RIGHT: CONTRIBUTOR OUTPUT COMPARISON CHART */}
        <section
          aria-labelledby="output-mix-heading"
          className="flex flex-col justify-between rounded-[26px] border border-white/80 bg-white/75 p-5 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl sm:p-6 xl:col-span-5"
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                Output comparison
              </p>
              <h2 id="output-mix-heading" className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900">
                News vs. Video mix
              </h2>
            </div>
            <BarChart3 className="h-5 w-5 shrink-0 text-[#4E6BFF]" />
          </div>

          <div className="h-60 w-full sm:h-64">
            {loading ? (
              <div className="flex h-full w-full animate-pulse items-center justify-center rounded-xl bg-slate-50 text-xs font-semibold text-slate-400">
                Loading productivity chart...
              </div>
            ) : chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-500">
                No contributor chart data available yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barCategoryGap="24%">
                  <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#F1F5F9" />
                  <XAxis
                    dataKey="shortName"
                    stroke="#CBD5E1"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: '#475569', fontWeight: 600 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    stroke="#CBD5E1"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: '#94A3B8' }}
                  />
                  <Tooltip
                    cursor={{ fill: '#F8FAFC', radius: 8 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0]?.payload as (typeof chartData)[number] | undefined;
                      if (!row) return null;
                      return (
                        <div className="min-w-[170px] rounded-xl border border-slate-700 bg-[#14213D] px-3.5 py-2.5 text-xs text-white shadow-xl">
                          <p className="mb-1.5 border-b border-white/10 pb-1 font-bold text-white">
                            {row.fullName}
                          </p>
                          <div className="space-y-1 tabular-nums">
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-300">News</span>
                              <span className="font-bold text-blue-300">{numberFormat.format(row.news)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-300">Videos</span>
                              <span className="font-bold text-rose-300">{numberFormat.format(row.videos)}</span>
                            </div>
                            <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-1">
                              <span className="text-slate-200">Total</span>
                              <span className="font-extrabold text-white">{numberFormat.format(row.total)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="news"
                    stackId="output"
                    fill="#4E6BFF"
                    radius={[0, 0, 4, 4]}
                    maxBarSize={30}
                    name="News Published"
                  />
                  <Bar
                    dataKey="videos"
                    stackId="output"
                    fill="#E11D48"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={30}
                    name="Videos Uploaded"
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs text-slate-500">
            <div className="flex items-center gap-4 font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#4E6BFF]" />
                News
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#E11D48]" />
                Videos
              </span>
            </div>
            <span className="text-[11px] font-medium text-slate-400">
              Stacked approved output
            </span>
          </div>
        </section>
      </div>

      {/* SELECTED CONTRIBUTOR SPOTLIGHT (WHEN CLICKED) */}
      {selectedPerformer && (
        <section
          aria-label="Selected contributor details"
          className="rounded-[26px] border border-white/85 bg-gradient-to-r from-[#EEF2FF]/90 via-white/80 to-white/75 p-5 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.24),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#14213D] text-sm font-extrabold text-white">
                {selectedPerformer.avatarUrl ? (
                  <img
                    src={selectedPerformer.avatarUrl}
                    alt={selectedPerformer.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  getInitials(selectedPerformer.name)
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-bold text-[#4E6BFF]">Rank #{selectedPerformer.rank}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {selectedDailyProgress?.departmentName ||
                      selectedPerformer.department ||
                      'Newsroom contributor'}
                  </span>
                </div>
                <h3 className="mt-0.5 text-lg font-extrabold tracking-tight text-slate-900">
                  {selectedPerformer.name}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedWorkerId(null)}
              aria-label="Close contributor spotlight"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-200/70 pt-4 sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-semibold text-slate-500">Total Works</p>
              <p className="mt-1 text-xl font-black tabular-nums text-slate-900">
                {numberFormat.format(selectedPerformer.totalWorks ?? 0)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500">News / Video Split</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-800">
                {numberFormat.format(selectedPerformer.newsCount ?? 0)} news ·{' '}
                {numberFormat.format(selectedPerformer.videoCount ?? 0)} videos
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500">Gap to #1 Leader</p>
              <p className="mt-1 text-sm font-bold tabular-nums text-slate-800">
                {selectedPerformer.rank === 1
                  ? 'Current Leader'
                  : `-${numberFormat.format(
                      Math.max(0, leaderTotal - (selectedPerformer.totalWorks ?? 0))
                    )} works`}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-500">Today&apos;s Target Progress</p>
              {selectedDailyProgress ? (
                <p className="mt-1 text-sm font-bold tabular-nums text-slate-800">
                  {selectedDailyProgress.todayNewsCount ?? 0}/{selectedDailyProgress.todayNewsTarget ?? 0} news ·{' '}
                  {selectedDailyProgress.todayVideoCount ?? 0}/{selectedDailyProgress.todayVideoTarget ?? 0} videos
                </p>
              ) : (
                <p className="mt-1 text-sm font-medium text-slate-400">Not available</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ORGANIZATION LEADERBOARD & TODAY'S PACE TABLE */}
      <section
        aria-labelledby="ranking-heading"
        className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl"
      >
        <div className="relative flex flex-col gap-4 overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl lg:flex-row lg:items-center lg:justify-between lg:px-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div className="relative">
            <h2 id="ranking-heading" className="text-base font-extrabold tracking-tight text-white">
              {viewMode === 'leaderboard' ? 'Organization leaderboard' : "Today's target pace"}
            </h2>
            <p className="mt-0.5 text-xs text-blue-100/90 tabular-nums">
              {viewMode === 'leaderboard'
                ? `${numberFormat.format(filteredPerformers.length)} ranked contributors · Asia/Dhaka timezone`
                : `${numberFormat.format(filteredTodayWorkers.length)} active staff · Daily progress vs. assigned targets`}
            </p>
          </div>

          <div className="relative flex flex-wrap items-center gap-2.5">
            {dailyProgressList.length > 0 && (
              <div
                role="tablist"
                aria-label="Performance view mode"
                className="inline-flex rounded-xl border border-white/25 bg-white/15 p-1 backdrop-blur-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'leaderboard'}
                  onClick={() => setViewMode('leaderboard')}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    viewMode === 'leaderboard'
                      ? 'bg-white text-[#172554] shadow-sm'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  All-Time Ranking
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'today'}
                  onClick={() => setViewMode('today')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    viewMode === 'today'
                      ? 'bg-white text-[#172554] shadow-sm'
                      : 'text-white/85 hover:text-white'
                  }`}
                >
                  <Target className={`h-3.5 w-3.5 ${viewMode === 'today' ? 'text-[#2D49D8]' : 'text-blue-100'}`} />
                  Today&apos;s Pace
                </button>
              </div>
            )}

            <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/75" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search contributor..."
                aria-label="Search contributor"
                className="w-full rounded-xl border border-white/30 bg-white/20 py-2 pl-8 pr-3 text-xs font-medium text-white placeholder:text-white/75 backdrop-blur-md focus:border-white focus:bg-white/30 focus:outline-none"
              />
            </div>

            <div className="inline-flex items-center gap-1 rounded-xl border border-white/25 bg-white/15 p-1 backdrop-blur-md">
              <ArrowDownUp className="ml-1.5 h-3.5 w-3.5 text-blue-100" />
              {viewMode === 'leaderboard'
                ? (
                    [
                      { key: 'total', label: 'Total' },
                      { key: 'news', label: 'News' },
                      { key: 'videos', label: 'Videos' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setLeaderboardSort(option.key)}
                      className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        leaderboardSort === option.key
                          ? 'bg-white text-[#172554] shadow-sm'
                          : 'text-white/85 hover:text-white'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))
                : (
                    [
                      { key: 'completion', label: 'Goal %' },
                      { key: 'total', label: 'Total' },
                      { key: 'news', label: 'News' },
                      { key: 'videos', label: 'Videos' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setTodaySort(option.key)}
                      className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        todaySort === option.key
                          ? 'bg-white text-[#172554] shadow-sm'
                          : 'text-white/85 hover:text-white'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
            </div>
          </div>
        </div>

        <div className="bg-gradient-to-b from-[#EEF2FF]/75 via-white/85 to-[#EEF2FF]/50 backdrop-blur-xl">
        {viewMode === 'leaderboard' ? (
          <>
            <div className="hidden grid-cols-[3.25rem_minmax(0,1.5fr)_minmax(4.5rem,0.5fr)_minmax(4.5rem,0.5fr)_minmax(8rem,0.85fr)_minmax(5.5rem,0.6fr)_minmax(8rem,0.85fr)] items-center gap-4 bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_16px_-6px_rgba(70,100,249,0.4)] sm:grid">
              <span>Rank</span>
              <span>Contributor</span>
              <span className="text-right">News</span>
              <span className="text-right">Videos</span>
              <span>Output Mix</span>
              <span className="text-right">Total Works</span>
              <span className="text-right">Vs. Leader</span>
            </div>

            {loading ? (
              <div className="space-y-2.5 p-5">
                {[0, 1, 2, 3, 4].map((item) => (
                  <div key={item} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : filteredPerformers.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-semibold text-slate-600">
                  {searchQuery.trim()
                    ? `No contributor matched "${searchQuery.trim()}".`
                    : 'There are no worker rankings to display yet.'}
                </p>
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredPerformers.map((performer) => {
                  const total = performer.totalWorks ?? 0;
                  const news = performer.newsCount ?? 0;
                  const videos = performer.videoCount ?? 0;
                  const share = leaderTotal > 0 ? Math.round((total / leaderTotal) * 100) : 0;
                  const newsMix = total > 0 ? Math.round((news / total) * 100) : 0;
                  const rank = performer.rank;
                  const isLeader = rank === 1;
                  const isSelected = selectedWorkerId === performer.workerId;
                  const dailyMatch = dailyProgressById.get(performer.workerId);
                  const gapFromLeader = Math.max(0, leaderTotal - total);

                  return (
                    <button
                      key={performer.workerId}
                      type="button"
                      onClick={() =>
                        setSelectedWorkerId((prev) =>
                          prev === performer.workerId ? null : performer.workerId
                        )
                      }
                      className={`grid w-full grid-cols-2 items-center gap-x-3 gap-y-2.5 px-4 py-3 text-left transition-colors sm:grid-cols-[3.25rem_minmax(0,1.5fr)_minmax(4.5rem,0.5fr)_minmax(4.5rem,0.5fr)_minmax(8rem,0.85fr)_minmax(5.5rem,0.6fr)_minmax(8rem,0.85fr)] sm:gap-4 sm:px-6 ${
                        isSelected
                          ? 'bg-indigo-50/70'
                          : isLeader
                            ? 'bg-slate-50/50 hover:bg-slate-50'
                            : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="col-span-2 flex items-center gap-3 sm:col-span-1">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold tabular-nums ${
                            rank === 1
                              ? 'bg-amber-100 text-amber-800'
                              : rank === 2
                                ? 'bg-indigo-100 text-[#4E6BFF]'
                                : rank === 3
                                  ? 'bg-violet-100 text-violet-700'
                                  : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {rank <= 3 ? <Medal className="h-4 w-4" /> : `#${rank}`}
                        </span>
                        <span className="text-xs font-bold text-slate-700 sm:hidden">
                          {performer.name}
                        </span>
                      </div>

                      <div className="hidden min-w-0 items-center gap-3 sm:flex">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold ${
                            isLeader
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
                          <p className="truncate text-sm font-bold text-slate-900">
                            {performer.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {dailyMatch?.departmentName ||
                              performer.department ||
                              (isLeader ? 'Top contributor' : 'Newsroom contributor')}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between sm:block sm:text-right">
                        <span className="text-[10px] font-medium text-slate-400 sm:hidden">News</span>
                        <span className="text-xs font-bold tabular-nums text-slate-700">
                          {numberFormat.format(news)}
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between sm:block sm:text-right">
                        <span className="text-[10px] font-medium text-slate-400 sm:hidden">Videos</span>
                        <span className="text-xs font-bold tabular-nums text-slate-700">
                          {numberFormat.format(videos)}
                        </span>
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500 tabular-nums">
                          <span>{newsMix}% news</span>
                          <span>{100 - newsMix}% video</span>
                        </div>
                        <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full bg-[#4E6BFF]" style={{ width: `${newsMix}%` }} />
                          <div className="h-full bg-[#E11D48]" style={{ width: `${100 - newsMix}%` }} />
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between sm:block sm:text-right">
                        <span className="text-[10px] font-medium text-slate-400 sm:hidden">Total works</span>
                        <span className="text-sm font-extrabold tabular-nums text-slate-900">
                          {numberFormat.format(total)}
                        </span>
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                            {isLeader ? 'Leader' : `-${numberFormat.format(gapFromLeader)}`}
                          </span>
                          <span
                            className={`inline-flex items-center gap-0.5 text-[11px] font-bold tabular-nums ${
                              isLeader ? 'text-emerald-700' : 'text-slate-700'
                            }`}
                          >
                            {share}%
                            {isLeader && <ArrowUpRight className="h-3 w-3" />}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${isLeader ? 'bg-emerald-500' : 'bg-[#4E6BFF]'}`}
                            style={{ width: `${share}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(7rem,0.8fr)_minmax(7rem,0.8fr)_minmax(5.5rem,0.6fr)_minmax(9rem,1fr)] items-center gap-4 bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] px-6 py-3 text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_16px_-6px_rgba(70,100,249,0.4)] sm:grid">
              <span>Contributor</span>
              <span className="text-right">Today&apos;s News</span>
              <span className="text-right">Today&apos;s Videos</span>
              <span className="text-right">Today Total</span>
              <span className="text-right">Target Attainment</span>
            </div>

            {filteredTodayWorkers.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-semibold text-slate-600">
                  {searchQuery.trim()
                    ? `No worker matched "${searchQuery.trim()}".`
                    : 'No daily target records available yet.'}
                </p>
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredTodayWorkers.map((worker) => {
                  const nCount = worker.todayNewsCount ?? 0;
                  const nTarget = worker.todayNewsTarget ?? 0;
                  const vCount = worker.todayVideoCount ?? 0;
                  const vTarget = worker.todayVideoTarget ?? 0;
                  const progress = calculateTargetCompletion({
                    newsCount: nCount,
                    newsTarget: nTarget,
                    videoCount: vCount,
                    videoTarget: vTarget,
                  });
                  const todayTotal = progress.totalDone;
                  const pct = progress.completionPercentage;
                  const hasTarget = progress.hasTarget;
                  const targetMet = progress.targetMet;

                  return (
                    <div
                      key={worker.workerId}
                      className="grid grid-cols-2 items-center gap-x-3 gap-y-2.5 px-4 py-3 transition-colors hover:bg-slate-50/70 sm:grid-cols-[minmax(0,1.5fr)_minmax(7rem,0.8fr)_minmax(7rem,0.8fr)_minmax(5.5rem,0.6fr)_minmax(9rem,1fr)] sm:gap-4 sm:px-6"
                    >
                      <div className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                          {worker.avatarUrl ? (
                            <img
                              src={worker.avatarUrl}
                              alt={worker.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full rounded-full object-cover"
                            />
                          ) : (
                            getInitials(worker.name)
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">{worker.name}</p>
                          <p className="truncate text-[11px] text-slate-400">
                            {worker.departmentName || 'General'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between sm:block sm:text-right">
                        <span className="text-[10px] font-medium text-slate-400 sm:hidden">News</span>
                        <span className="text-xs font-bold tabular-nums text-slate-800">
                          {numberFormat.format(nCount)}
                          <span className="font-medium text-slate-400">
                            {' '}/ {numberFormat.format(nTarget)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between sm:block sm:text-right">
                        <span className="text-[10px] font-medium text-slate-400 sm:hidden">Videos</span>
                        <span className="text-xs font-bold tabular-nums text-slate-800">
                          {numberFormat.format(vCount)}
                          <span className="font-medium text-slate-400">
                            {' '}/ {numberFormat.format(vTarget)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-baseline justify-between sm:block sm:text-right">
                        <span className="text-[10px] font-medium text-slate-400 sm:hidden">Today Total</span>
                        <span className="text-sm font-extrabold tabular-nums text-slate-900">
                          {numberFormat.format(todayTotal)}
                        </span>
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold tabular-nums">
                          <span className={targetMet ? 'text-emerald-700' : 'text-slate-500'}>
                            {!hasTarget ? 'No target' : targetMet ? 'Target Met' : 'In Progress'}
                          </span>
                          <span className={targetMet ? 'text-emerald-700' : 'text-slate-800'}>
                            {hasTarget ? `${pct}%` : '—'}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full ${
                              targetMet ? 'bg-emerald-500' : 'bg-[#4E6BFF]'
                            }`}
                            style={{ width: `${hasTarget ? pct : 0}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100/80 bg-white/60 px-5 py-3 text-[11px] font-medium text-slate-500 sm:px-6">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            Only approved and flagged submissions count toward productivity.
          </span>
          <span className="text-slate-500">Timezone: Asia/Dhaka</span>
        </div>
        </div>
      </section>
    </div>
  );
}
