'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { Trophy, TrendingUp, Target, Award, Users } from 'lucide-react';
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
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Worker Performance & Leaderboard</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Real-time productivity rankings based strictly on active AUTO_APPROVED & FLAGGED work.
        </p>
      </div>

      {/* Top 3 Podium Cards */}
      {performers.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 border border-[#E5E9F2] shadow-sm text-center">
          <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="font-bold text-slate-800 text-base">No Performance Data Yet</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
            Rankings and podium positions are calculated automatically when workers submit approved news articles and videos.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Rank 2 */}
          <div className="bg-white rounded-2xl p-6 border border-[#E5E9F2] shadow-sm flex flex-col items-center text-center order-2 md:order-1">
            <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-300 font-extrabold text-slate-700 flex items-center justify-center text-sm mb-3">
              2
            </div>
            <h3 className="font-bold text-slate-800 text-base">{performers[1]?.name || 'N/A'}</h3>
            <p className="text-xs text-slate-400 mt-0.5">Silver Performer</p>
            <div className="mt-4 px-4 py-2 bg-slate-50 rounded-xl w-full">
              <span className="text-2xl font-extrabold text-slate-800">{performers[1]?.totalWorks || 0}</span>
              <span className="text-xs text-slate-500 block">Total Approved Works</span>
            </div>
          </div>

          {/* Rank 1 (Gold) */}
          <div className="bg-gradient-to-b from-amber-50 to-white rounded-2xl p-6 border-2 border-amber-300 shadow-md flex flex-col items-center text-center order-1 md:order-2">
            <div className="w-12 h-12 rounded-full bg-amber-400 text-white font-extrabold flex items-center justify-center text-lg mb-3 shadow-md shadow-amber-500/20">
              <Trophy className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 text-lg">{performers[0]?.name || 'N/A'}</h3>
            <p className="text-xs text-amber-700 font-semibold mt-0.5">Top Performer</p>
            <div className="mt-4 px-4 py-2 bg-amber-100/60 rounded-xl w-full">
              <span className="text-3xl font-extrabold text-amber-900">{performers[0]?.totalWorks || 0}</span>
              <span className="text-xs text-amber-800 block">Total Approved Works</span>
            </div>
          </div>

          {/* Rank 3 */}
          <div className="bg-white rounded-2xl p-6 border border-[#E5E9F2] shadow-sm flex flex-col items-center text-center order-3">
            <div className="w-10 h-10 rounded-full bg-orange-100 border border-orange-300 font-extrabold text-orange-700 flex items-center justify-center text-sm mb-3">
              3
            </div>
            <h3 className="font-bold text-slate-800 text-base">{performers[2]?.name || 'N/A'}</h3>
            <p className="text-xs text-slate-400 mt-0.5">Bronze Performer</p>
            <div className="mt-4 px-4 py-2 bg-slate-50 rounded-xl w-full">
              <span className="text-2xl font-extrabold text-slate-800">{performers[2]?.totalWorks || 0}</span>
              <span className="text-xs text-slate-500 block">Total Approved Works</span>
            </div>
          </div>
        </div>
      )}

      {/* Leaderboard Table */}
      <div className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 text-sm">Full Organization Worker Ranking</h3>
          <span className="text-xs text-slate-400">Calculated in Asia/Dhaka timezone</span>
        </div>

        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-600 uppercase font-bold border-b text-[11px] tracking-wider">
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
              performers.map((p: any) => (
                <tr key={p.name} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-extrabold text-slate-700">#{p.rank || 1}</td>
                  <td className="py-3 px-4 font-bold text-slate-900">{p.name}</td>
                  <td className="py-3 px-4 font-semibold text-[#4E6BFF]">{p.newsCount || 0}</td>
                  <td className="py-3 px-4 font-semibold text-[#8B5CF6]">{p.videoCount || 0}</td>
                  <td className="py-3 px-4 font-extrabold text-slate-900 text-right">{p.totalWorks} Works</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

