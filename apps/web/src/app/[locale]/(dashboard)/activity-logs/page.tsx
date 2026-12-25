'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { apiRequest } from '@/lib/api';
import { History, Search, Shield, ShieldCheck, Users, AlertCircle } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import { PaginationControls } from '@/components/ui/PaginationControls';

const LOGS_PAGE_SIZE = 10;

function formatRoleLabel(role?: string): string {
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'MANAGER') return 'Manager';
  if (role === 'WORKER') return 'Worker';
  return 'System';
}

function formatDhakaTimestamp(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  });
}

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);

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

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PAGE_SIZE));
  useEffect(() => {
    setPage(1);
  }, [search, roleFilter]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedLogs = useMemo(
    () =>
      filteredLogs.slice(
        (page - 1) * LOGS_PAGE_SIZE,
        page * LOGS_PAGE_SIZE,
      ),
    [filteredLogs, page],
  );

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
          className="flex items-center gap-2 rounded-2xl border border-rose-200/80 bg-rose-50/90 px-4 py-3 text-xs font-semibold text-rose-800 backdrop-blur-md"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <section className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
        {/* Frosted Navy-Indigo Header */}
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl md:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-white/15 blur-2xl"
          />

          <div className="relative flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                <Shield className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-white">
                  Audit Sequence
                </h2>
                <p className="mt-0.5 text-xs font-medium tabular-nums text-blue-100">
                  {loading
                    ? 'Loading audit entries...'
                    : `${filteredLogs.length.toLocaleString()} entries shown`}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/75" />
                <input
                  type="search"
                  aria-label="Search user or action"
                  placeholder="Search user or action..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-10 w-full rounded-xl border border-white/30 bg-white/15 pl-8 pr-3 text-xs font-medium text-white placeholder:text-white/75 outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25"
                />
              </div>
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="h-10 rounded-xl border border-white/30 bg-white/15 px-3 text-xs font-semibold text-white outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25 [&_option]:text-slate-900"
              >
                <option value="">All Roles</option>
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="MANAGER">Manager</option>
                <option value="WORKER">Worker</option>
              </select>
            </div>
          </div>
        </div>

        {/* Frosted Canvas */}
        <div className="bg-gradient-to-b from-[#EEF2FF]/75 via-white/85 to-[#EEF2FF]/50 backdrop-blur-xl">
          <div className="px-3 pt-3 sm:px-5">
            <div className="hidden grid-cols-[minmax(0,1.2fr)_9rem_minmax(0,1.25fr)_13rem] items-center gap-4 rounded-xl bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] px-5 py-3 text-[11px] font-bold uppercase tracking-[0.06em] text-white shadow-[0_6px_16px_-6px_rgba(70,100,249,0.45)] sm:grid">
              <span>User</span>
              <span>Role</span>
              <span>Action</span>
              <span className="text-right">Timestamp (BD)</span>
            </div>
          </div>

          {loading ? (
            <div className="space-y-2.5 p-3 sm:p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-2xl border border-white/80 bg-indigo-100/50 backdrop-blur-md"
                />
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <History className="mx-auto mb-2.5 h-8 w-8 text-indigo-300" />
              <p className="text-sm font-semibold text-slate-700">
                {search || roleFilter
                  ? 'No activity logs match your current filters.'
                  : 'No activity logs recorded yet.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2 p-3 sm:p-5">
              {paginatedLogs.map((log) => {
                const isAdmin = log.userRole === 'SUPER_ADMIN';
                const isManager = log.userRole === 'MANAGER';
                return (
                  <div
                    key={log._id}
                    className="grid grid-cols-1 items-center gap-x-4 gap-y-2 rounded-2xl border border-white/90 bg-white/85 px-4 py-3.5 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.14),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md transition hover:border-indigo-200/90 hover:bg-white sm:grid-cols-[minmax(0,1.2fr)_9rem_minmax(0,1.25fr)_13rem] sm:px-5"
                  >
                    <div className="truncate text-xs font-bold text-slate-900">
                      {log.userName || 'System'}
                    </div>

                    <div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap ${
                          isAdmin
                            ? 'text-rose-600'
                            : isManager
                              ? 'text-indigo-700'
                              : 'text-[#2D49D8]'
                        }`}
                      >
                        {isAdmin ? (
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                        ) : isManager ? (
                          <Shield className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Users className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{formatRoleLabel(log.userRole)}</span>
                      </span>
                    </div>

                    <div className="min-w-0">
                      <span className="truncate font-mono text-[11px] font-semibold text-slate-700">
                        {log.action}
                      </span>
                    </div>

                    <div className="font-mono text-[11px] font-medium tabular-nums text-slate-500 sm:text-right">
                      {formatDhakaTimestamp(log.createdAt)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {!loading && filteredLogs.length > LOGS_PAGE_SIZE && (
            <PaginationControls
              page={page}
              pageSize={LOGS_PAGE_SIZE}
              totalItems={filteredLogs.length}
              onPageChange={setPage}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100/80 bg-white/75 px-5 py-3 text-[11px] font-medium text-slate-500 backdrop-blur-md sm:px-6">
            <span>Recorded sequentially in system audit log.</span>
            <span className="font-semibold tabular-nums text-[#2D49D8]">Asia/Dhaka</span>
          </div>
        </div>
      </section>
    </div>
  );
}
