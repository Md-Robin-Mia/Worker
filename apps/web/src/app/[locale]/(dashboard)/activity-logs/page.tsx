'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '@/lib/api';
import { History, Search, Shield, AlertCircle } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

function formatRoleLabel(role?: string): string {
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'MANAGER') return 'Manager';
  if (role === 'WORKER') return 'Worker';
  return 'System';
}

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  useEffect(() => {
    let active = true;
    const fetchLogs = async () => {
      setError(null);
      try {
        const res = await apiRequest('/activity-logs');
        if (!active) return;
        if (res.success && res.data) {
          setLogs(res.data.logs || []);
        } else {
          setError(res.message || 'Could not load activity logs.');
        }
      } catch (err: any) {
        if (active) setError(err?.message || 'Could not load activity logs.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchLogs();
    return () => {
      active = false;
    };
  }, []);

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (roleFilter && log.userRole !== roleFilter) return false;
      if (!query) return true;
      const userName = (log.userName || 'System').toLowerCase();
      const action = (log.action || '').toLowerCase();
      return userName.includes(query) || action.includes(query);
    });
  }, [logs, search, roleFilter]);

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Immutable Activity & Audit Logs"
        description="Tamper-evident system activity audit trail recording every submission, target update, and administrative action."
        eyebrow="System oversight"
        icon={History}
      />

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <div className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
        <div className="flex flex-col gap-3 border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] p-5 text-white md:flex-row md:items-center md:justify-between md:p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-white">
              <Shield className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-extrabold tracking-tight text-white">
                Audit Sequence
              </h2>
              <p className="text-xs text-teal-50/85">
                {loading ? 'Loading audit entries...' : `${filteredLogs.length.toLocaleString()} entries shown`}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />
              <input
                type="search"
                placeholder="Search user or action..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-white/25 bg-white/15 py-2 pl-9 pr-3 text-xs font-medium text-white placeholder:text-white/70 outline-none backdrop-blur-sm transition focus:border-white focus:bg-white/25"
              />
            </div>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-white/25 bg-white/15 px-3 py-2 text-xs font-semibold text-white outline-none backdrop-blur-sm transition focus:border-white focus:bg-white/25 [&>option]:text-slate-900"
            >
              <option value="">All Roles</option>
              <option value="SUPER_ADMIN">Super Admin</option>
              <option value="MANAGER">Manager</option>
              <option value="WORKER">Worker</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] text-[11px] font-bold uppercase tracking-[0.08em] text-white">
                <th className="py-3.5 px-5">User</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Action</th>
                <th className="py-3.5 px-5 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={4} className="px-5 py-3.5">
                      <div className="h-7 animate-pulse rounded-lg bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center text-slate-500">
                    {search || roleFilter
                      ? 'No activity logs match your current filters.'
                      : 'No activity logs recorded yet.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log._id} className="transition-colors hover:bg-slate-50/70">
                    <td className="py-3.5 px-5 font-bold text-slate-900">
                      {log.userName || 'System'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex rounded-md px-2.5 py-1 text-[11px] font-bold ${
                          log.userRole === 'SUPER_ADMIN'
                            ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/70'
                            : log.userRole === 'MANAGER'
                              ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/70'
                              : 'bg-indigo-50 text-[#4E6BFF] ring-1 ring-indigo-200/70'
                        }`}
                      >
                        {formatRoleLabel(log.userRole)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-[11px] font-semibold text-slate-800">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-[11px] tabular-nums text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
