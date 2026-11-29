'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { Trophy, TrendingUp, Target, Award, Users } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';

export default function PerformancePage() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/dashboard/admin').then((res) => {
      if (res.success && res.data) setStats(res.data);
      setLoading(false);
    });
  }, []);

  const performers = stats?.topPerformers || [];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Worker Performance & Leaderboard"
        description="Real-time productivity rankings based strictly on active AUTO_APPROVED & FLAGGED work."
        eyebrow="Team leaderboard"
        icon={Trophy}
      />

      {/* Top 3 Podium Cards */}
      {performers.length === 0 ? (
        <div className="rounded-[26px] border border-white bg-white p-12 text-center shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
          <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="font-bold text-slate-800 text-base">No Performance Data Yet</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Rankings and podium positions are calculated automatically when workers submit approved news articles and videos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Rank 2 */}
          <div className="order-2 flex flex-col items-center rounded-[26px] border border-white/30 bg-gradient-to-br from-[#14B8A6] to-[#134E4A] p-6 text-center text-white shadow-lg shadow-indigo-500/20 md:order-1">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-white/15 text-sm font-extrabold text-white">
              2
            </div>
            <h3 className="text-base font-bold text-white">{performers[1]?.name || 'N/A'}</h3>
            <p className="mt-0.5 text-xs text-blue-100">Silver Performer</p>
            <div className="mt-4 w-full rounded-xl bg-white/15 px-4 py-2">
              <span className="text-2xl font-extrabold text-white">{performers[1]?.totalWorks || 0}</span>
              <span className="block text-xs text-blue-100">Total Approved Works</span>
            </div>
          </div>

          {/* Rank 1 (Gold) */}
          <div className="order-1 flex flex-col items-center rounded-[26px] border border-white/30 bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 p-6 text-center text-white shadow-xl shadow-orange-500/25 md:order-2">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-lg font-extrabold text-white shadow-md shadow-orange-900/10">
              <Trophy className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-white">{performers[0]?.name || 'N/A'}</h3>
            <p className="mt-0.5 text-xs font-semibold text-amber-50">Top Performer</p>
            <div className="mt-4 w-full rounded-xl bg-white/20 px-4 py-2">
              <span className="text-3xl font-extrabold text-white">{performers[0]?.totalWorks || 0}</span>
              <span className="block text-xs text-amber-50">Total Approved Works</span>
            </div>
          </div>

          {/* Rank 3 */}
          <div className="order-3 flex flex-col items-center rounded-[26px] border border-white/30 bg-gradient-to-br from-[#FB4568] to-[#A63894] p-6 text-center text-white shadow-lg shadow-rose-500/20">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-white/30 bg-white/15 text-sm font-extrabold text-white">
              3
            </div>
            <h3 className="text-base font-bold text-white">{performers[2]?.name || 'N/A'}</h3>
            <p className="mt-0.5 text-xs text-rose-100">Bronze Performer</p>
            <div className="mt-4 w-full rounded-xl bg-white/15 px-4 py-2">
              <span className="text-2xl font-extrabold text-white">{performers[2]?.totalWorks || 0}</span>
              <span className="block text-xs text-rose-100">Total Approved Works</span>
            </div>
          </div>
        </div>
      )}

      {/* Leaderboard Table */}
      <div className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
        <div className="flex items-center justify-between border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] p-4">
          <h3 className="text-sm font-bold text-white">Full Organization Worker Ranking</h3>
          <span className="rounded-full border border-white/20 bg-white/15 px-3 py-1 text-[11px] font-semibold text-indigo-50">
            Calculated in Asia/Dhaka timezone
          </span>
        </div>

        <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] text-[11px] font-bold uppercase tracking-wider text-white">
              <th className="py-3 px-4">Rank</th>
              <th className="py-3 px-4">Worker</th>
              <th className="py-3 px-4">News Published</th>
              <th className="py-3 px-4">Videos Uploaded</th>
              <th className="py-3 px-4 text-right">Total Productivity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {performers.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">
                  No worker performance records available yet.
                </td>
              </tr>
            ) : (
              performers.map((p: any) => {
                const rank = Number(p.rank || 1);
                const podium = rank <= 3;
                const rowClass =
                  rank === 1
                    ? 'border-l-4 border-amber-300 bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 text-white'
                    : rank === 2
                      ? 'border-l-4 border-blue-300 bg-gradient-to-r from-[#14B8A6] to-[#134E4A] text-white'
                      : rank === 3
                        ? 'border-l-4 border-rose-300 bg-gradient-to-r from-[#FB4568] to-[#A63894] text-white'
                        : 'border-l-4 border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-blue-50 text-slate-900';
                const rankClass =
                  rank === 1
                    ? 'bg-white text-orange-600'
                    : rank === 2
                      ? 'bg-white text-[#134E4A]'
                      : rank === 3
                        ? 'bg-white text-rose-600'
                        : 'bg-slate-400 text-white';

                return (
                  <tr key={p.name} className={`${rowClass} transition-colors hover:brightness-[1.03]`}>
                    <td className="py-3 px-4">
                      <span className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-[11px] font-extrabold shadow-sm ${rankClass}`}>
                        #{rank}
                      </span>
                    </td>
                    <td className={`py-3 px-4 font-bold ${podium ? 'text-white' : 'text-slate-900'}`}>{p.name}</td>
                    <td className="py-3 px-4">
                      <span className={`rounded-full px-3 py-1.5 font-bold shadow-sm ${
                        podium
                          ? 'border border-white/30 bg-white/20 text-white'
                          : 'bg-gradient-to-r from-[#2479E8] to-[#36B6D8] text-white'
                      }`}>
                        {p.newsCount || 0}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`rounded-full px-3 py-1.5 font-bold shadow-sm ${
                        podium
                          ? 'border border-white/30 bg-white/20 text-white'
                          : 'bg-gradient-to-r from-[#06B6D4] to-[#6D42D8] text-white'
                      }`}>
                        {p.videoCount || 0}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span className={`rounded-full px-3 py-1.5 font-extrabold shadow-sm ${
                        podium ? 'bg-white text-[#134E4A]' : 'bg-gradient-to-r from-[#134E4A] to-[#14B8A6] text-white'
                      }`}>
                        {p.totalWorks} Works
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

