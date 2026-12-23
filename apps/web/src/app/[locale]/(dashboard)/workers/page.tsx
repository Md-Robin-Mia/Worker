'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { UserRole, isWorkerOffDay } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import PageHero from '@/components/layout/PageHero';
import { WorkerFormModal } from '@/components/workers/WorkerFormModal';
import { WorkerProfileModal } from '@/components/workers/WorkerProfileModal';
import { WorkerOffdayModal } from '@/components/workers/WorkerOffdayModal';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { getDhakaTodayKey } from '@/lib/offday-calendar-utils';
import {
  computeTeamDirectorySummary,
  filterAndSortTeamMembers,
  formatDhakaJoinDate,
  formatTeamRoleLabel,
  getMemberDepartmentName,
  getMemberInitials,
  type TeamDepartmentRef,
  type TeamMemberRecord,
  type TeamRoleFilter,
  type TeamSortKey,
  type TeamStatusFilter,
} from '@/lib/team-directory-utils';
import {
  AlertCircle,
  Ban,
  Building2,
  CalendarOff,
  CheckCircle2,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

const numberFormat = new Intl.NumberFormat();

export default function WorkersPage() {
  const t = useTranslations('teamDirectory');
  const { user } = useAuth();
  const canAssignRole = user?.role === UserRole.SUPER_ADMIN;

  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [departments, setDepartments] = useState<TeamDepartmentRef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<TeamRoleFilter>('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<TeamStatusFilter>('all');
  const [sortKey, setSortKey] = useState<TeamSortKey>('newest');

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMemberRecord | null>(null);
  const [profileMember, setProfileMember] = useState<TeamMemberRecord | null>(null);
  const [offdayMember, setOffdayMember] = useState<TeamMemberRecord | null>(null);
  const todayDhakaKey = useMemo(() => getDhakaTodayKey(), []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, deptsRes] = await Promise.all([
        apiRequest<TeamMemberRecord[]>('/users'),
        apiRequest<TeamDepartmentRef[]>('/departments'),
      ]);

      if (usersRes.success) {
        setMembers(usersRes.data || []);
      } else {
        setError(usersRes.message || t('loadError'));
      }

      if (deptsRes.success) {
        setDepartments(deptsRes.data || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    const onProfileUpdated = () => void fetchData();
    window.addEventListener('newswork:profile-updated', onProfileUpdated);
    return () => window.removeEventListener('newswork:profile-updated', onProfileUpdated);
  }, [fetchData]);

  const summary = useMemo(() => computeTeamDirectorySummary(members), [members]);

  const departmentOptions = useMemo(() => {
    const unique = new Set<string>();
    members.forEach((member) => {
      unique.add(getMemberDepartmentName(member));
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [members]);

  const visibleMembers = useMemo(
    () =>
      filterAndSortTeamMembers(members, {
        searchQuery,
        roleFilter,
        departmentFilter,
        statusFilter,
        sortKey,
      }),
    [members, searchQuery, roleFilter, departmentFilter, statusFilter, sortKey],
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    roleFilter !== 'all' ||
    departmentFilter !== 'all' ||
    statusFilter !== 'all';

  const handleResetFilters = () => {
    setSearchQuery('');
    setRoleFilter('all');
    setDepartmentFilter('all');
    setStatusFilter('all');
  };

  const handleToggleActive = async (member: TeamMemberRecord) => {
    if (member.role === UserRole.SUPER_ADMIN) {
      return;
    }
    setTogglingId(member.id);
    setError(null);
    try {
      const nextActive = !member.active;
      const res = await apiRequest(`/users/${member.id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: nextActive }),
      });
      if (res.success) {
        setFeedback(
          t('statusUpdatedSuccess', {
            name: member.name,
            status: nextActive ? t('statusActive') : t('statusInactive'),
          }),
        );
        await fetchData();
      } else {
        setError(res.message || t('saveFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('networkError'));
    } finally {
      setTogglingId(null);
    }
  };

  const summaryCards = [
    {
      label: t('totalUsers'),
      value: numberFormat.format(summary.totalUsers),
      subtext: t('acrossAllRoles', {
        count: numberFormat.format(Math.max(1, summary.departmentCount)),
      }),
      icon: Users,
      gradient: 'from-[#172554] via-[#24418C] to-[#4E6BFF] shadow-blue-900/15',
    },
    {
      label: t('activeAccounts'),
      value: numberFormat.format(summary.activeUsers),
      subtext: t('inactiveCount', { count: numberFormat.format(summary.inactiveUsers) }),
      icon: UserCheck,
      gradient: 'from-[#10B981] via-[#059669] to-[#047857] shadow-emerald-500/20',
    },
    {
      label: t('workersCard'),
      value: numberFormat.format(summary.workerCount),
      subtext: t('workersSubtext'),
      icon: Users,
      gradient: 'from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20',
    },
    {
      label: t('managersCard'),
      value: numberFormat.format(summary.managerCount + summary.adminCount),
      subtext: t('managersSubtext'),
      icon: Shield,
      gradient: 'from-[#1E3A8A] via-[#314EE0] to-[#6366F1] shadow-indigo-500/20',
    },
  ];

  const roleTabs: Array<{ key: TeamRoleFilter; label: string; count: number }> = [
    { key: 'all', label: t('roleAll'), count: summary.totalUsers },
    { key: 'WORKER', label: t('roleWorkers'), count: summary.workerCount },
    { key: 'MANAGER', label: t('roleManagers'), count: summary.managerCount },
    { key: 'SUPER_ADMIN', label: t('roleAdmins'), count: summary.adminCount },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title={t('heroTitle')}
        description={t('heroDescription')}
        eyebrow={t('eyebrow')}
        icon={Users}
      >
        <button
          type="button"
          onClick={() => void fetchData()}
          disabled={loading}
          className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-3.5 text-xs font-bold text-white whitespace-nowrap backdrop-blur-md transition hover:bg-white/25 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
        >
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('refresh')}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setEditingMember(null);
            setFormOpen(true);
          }}
          className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-white/50 bg-white/95 px-4 text-xs font-bold text-[#2D49D8] shadow-sm whitespace-nowrap backdrop-blur-md transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
        >
          <Plus className="h-4 w-4 shrink-0" />
          <span>{t('addNewWorker')}</span>
        </button>
      </PageHero>

      {/* 4-COLUMN GLASSY NEWSWORK KPI STRIP */}
      <section aria-label={t('directoryTitle')} className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`relative flex flex-col justify-between overflow-hidden rounded-[22px] border border-white/35 bg-gradient-to-br p-4 text-white shadow-[0_14px_32px_-12px_rgba(30,41,59,0.28),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl sm:p-5 ${card.gradient}`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 via-white/[0.04] to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-5 -top-5 h-24 w-24 rounded-full bg-white/15 blur-xl"
              />
              <div className="relative flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold leading-tight text-white/95 sm:text-xs">
                  {card.label}
                </p>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md sm:h-9 sm:w-9">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="relative mt-3">
                <p className="text-2xl font-black leading-none tracking-tight tabular-nums text-white sm:text-3xl">
                  {loading && members.length === 0 ? '—' : card.value}
                </p>
                <p className="mt-2 truncate text-[11px] font-medium tabular-nums text-white/85">
                  {loading && members.length === 0 ? '—' : card.subtext}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/90 px-4 py-3 text-xs font-medium text-rose-800 backdrop-blur-md sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void fetchData()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-2 self-start rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 whitespace-nowrap transition hover:bg-rose-100 sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {t('retry')}
          </button>
        </div>
      )}

      {feedback && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/90 px-4 py-3 text-xs font-semibold text-emerald-800 backdrop-blur-md">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback('')}
            aria-label={t('dismiss')}
            className="cursor-pointer rounded-lg p-1 text-emerald-700 transition hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* FROSTED GLASS TEAM DIRECTORY LEDGER */}
      <section className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
        {/* NewsWork Frosted Gradient Toolbar Header */}
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl lg:px-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -top-14 h-44 w-44 rounded-full bg-white/15 blur-2xl"
          />

          <div className="relative flex flex-col gap-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                  <Users className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold tracking-tight text-white">
                    {t('directoryTitle')}
                  </h2>
                  <p className="mt-0.5 text-xs font-medium tabular-nums text-blue-100">
                    {t('showingCount', {
                      shown: numberFormat.format(visibleMembers.length),
                      total: numberFormat.format(members.length),
                    })}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-none">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/75" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    aria-label={t('searchPlaceholder')}
                    className="h-10 w-full rounded-xl border border-white/30 bg-white/15 pl-8 pr-3 text-xs font-medium text-white placeholder:text-white/75 outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25"
                  />
                </div>

                {departmentOptions.length > 1 && (
                  <select
                    aria-label={t('allDepartments')}
                    value={departmentFilter}
                    onChange={(e) => setDepartmentFilter(e.target.value)}
                    className="h-10 rounded-xl border border-white/30 bg-white/15 px-3 text-xs font-semibold text-white outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25 [&_option]:text-slate-900"
                  >
                    <option value="all">{t('allDepartments')}</option>
                    {departmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label={t('allStatuses')}
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as TeamStatusFilter)}
                  className="h-10 rounded-xl border border-white/30 bg-white/15 px-3 text-xs font-semibold text-white outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25 [&_option]:text-slate-900"
                >
                  <option value="all">{t('allStatuses')}</option>
                  <option value="active">{t('statusActive')}</option>
                  <option value="inactive">{t('statusInactive')}</option>
                </select>

                <select
                  aria-label={t('sortNewest')}
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as TeamSortKey)}
                  className="h-10 rounded-xl border border-white/30 bg-white/15 px-3 text-xs font-semibold text-white outline-none backdrop-blur-md transition focus:border-white focus:bg-white/25 [&_option]:text-slate-900"
                >
                  <option value="newest">{t('sortNewest')}</option>
                  <option value="name">{t('sortName')}</option>
                  <option value="role">{t('sortRole')}</option>
                  <option value="department">{t('sortDepartment')}</option>
                </select>
              </div>
            </div>

            {/* Segmented Role Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label={t('colRole')}
                className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-white/25 bg-white/15 p-1 backdrop-blur-md"
              >
                {roleTabs.map((tab) => {
                  const isActive = roleFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setRoleFilter(tab.key)}
                      className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold whitespace-nowrap transition-colors sm:px-3 ${
                        isActive
                          ? 'bg-white text-[#2D49D8] shadow-sm'
                          : 'text-white/90 hover:text-white'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`tabular-nums text-[11px] ${
                          isActive ? 'text-[#4E6BFF]' : 'text-blue-100/80'
                        }`}
                      >
                        {numberFormat.format(tab.count)}
                      </span>
                    </button>
                  );
                })}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="cursor-pointer rounded-lg border border-white/30 bg-white/15 px-3 py-1.5 text-xs font-bold text-white whitespace-nowrap backdrop-blur-md transition hover:bg-white/25"
                >
                  {t('clearFilters')}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Frosted Indigo Directory Canvas */}
        <div className="bg-gradient-to-b from-[#EEF2FF]/75 via-white/85 to-[#EEF2FF]/50 backdrop-blur-xl">
          {/* Column Header Strip */}
          <div className="px-3 pt-3 sm:px-5">
            <div className="hidden grid-cols-[minmax(0,1.4fr)_7.5rem_minmax(9.5rem,0.95fr)_7.5rem_18.5rem] items-center gap-4 rounded-xl bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] px-5 py-3 text-[11px] font-bold uppercase tracking-[0.06em] text-white shadow-[0_6px_16px_-6px_rgba(70,100,249,0.45)] lg:grid">
              <span>{t('colMember')}</span>
              <span>{t('colRole')}</span>
              <span>{t('colDepartment')}</span>
              <span>{t('colStatus')}</span>
              <span className="text-right">{t('colActions')}</span>
            </div>
          </div>

          {loading && members.length === 0 ? (
            <div className="space-y-2.5 p-3 sm:p-5">
              {[0, 1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-16 animate-pulse rounded-2xl border border-white/80 bg-indigo-100/50 backdrop-blur-md"
                />
              ))}
            </div>
          ) : members.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Users className="mx-auto mb-2.5 h-8 w-8 text-indigo-300" />
              <p className="text-sm font-semibold text-slate-700">{t('noMembersYet')}</p>
              <button
                type="button"
                onClick={() => {
                  setEditingMember(null);
                  setFormOpen(true);
                }}
                className="mt-3 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#2D49D8] px-4 text-xs font-bold text-white transition hover:bg-[#233DBB]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('addNewWorker')}</span>
              </button>
            </div>
          ) : visibleMembers.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Search className="mx-auto mb-2.5 h-7 w-7 text-indigo-300" />
              <p className="text-sm font-semibold text-slate-700">{t('noMatches')}</p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-3 inline-flex h-9 cursor-pointer items-center rounded-xl border border-indigo-200 bg-white/90 px-4 text-xs font-bold text-[#2D49D8] backdrop-blur-md transition hover:bg-indigo-50"
              >
                {t('clearFilters')}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 p-3 sm:p-5">
              {visibleMembers.map((member) => {
                const isAdmin = member.role === 'SUPER_ADMIN';
                const isManager = member.role === 'MANAGER';
                const isWorker = member.role === 'WORKER';
                const isBusy = togglingId === member.id;
                const deptName = getMemberDepartmentName(member);
                const offDaysList = member.offDays || [];
                const isOffToday = isWorker && isWorkerOffDay(offDaysList, todayDhakaKey);

                return (
                  <div
                    key={member.id}
                    className="grid grid-cols-1 items-center gap-x-4 gap-y-3 rounded-2xl border border-white/90 bg-white/85 px-4 py-3.5 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.18),inset_0_1px_0_rgba(255,255,255,0.9)] backdrop-blur-md transition hover:border-indigo-200/90 hover:bg-white lg:grid-cols-[minmax(0,1.4fr)_7.5rem_minmax(9.5rem,0.95fr)_7.5rem_18.5rem] lg:px-5"
                  >
                    {/* Member Identity */}
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        src={member.avatarUrl}
                        name={member.name}
                        className="h-10 w-10 text-xs shadow-sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{member.name}</p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {member.email}
                          {member.phone ? ` · ${member.phone}` : ''}
                        </p>
                      </div>
                    </div>

                    {/* Role (Unboxed clean metadata per Zero-Pill Discipline) */}
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <span className="text-xs font-medium text-slate-500 lg:hidden">
                        {t('colRole')}
                      </span>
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
                        <span>{formatTeamRoleLabel(member.role)}</span>
                      </span>
                    </div>

                    {/* Department & Dhaka Join Date */}
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <span className="text-xs font-medium text-slate-500 lg:hidden">
                        {t('colDepartment')}
                      </span>
                      <div className="min-w-0 text-right lg:text-left">
                        <p className="inline-flex items-center gap-1.5 truncate text-xs font-semibold text-slate-800">
                          <Building2 className="hidden h-3.5 w-3.5 shrink-0 text-slate-400 lg:inline" />
                          <span>{deptName}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-400">
                          {t('joinedPrefix')} {formatDhakaJoinDate(member.createdAt)}
                        </p>
                      </div>
                    </div>

                    {/* Account Status */}
                    <div className="flex items-center justify-between gap-2 lg:block">
                      <span className="text-xs font-medium text-slate-500 lg:hidden">
                        {t('colStatus')}
                      </span>
                      {isAdmin ? (
                        <span
                          title={t('superAdminAlwaysActive')}
                          className="inline-flex h-8 cursor-default items-center gap-1.5 rounded-lg border border-emerald-200/80 bg-emerald-50/90 px-2.5 text-xs font-bold whitespace-nowrap text-emerald-700"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          <span>{t('statusActive')}</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleActive(member)}
                          aria-label={`${member.active ? t('deactivateAction') : t('activateAction')} ${member.name}`}
                          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold whitespace-nowrap transition disabled:cursor-wait disabled:opacity-60 ${
                            member.active
                              ? 'border-emerald-200/80 bg-emerald-50/90 text-emerald-700 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {member.active ? (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Ban className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{member.active ? t('statusActive') : t('statusInactive')}</span>
                        </button>
                      )}
                    </div>

                    {/* Row Actions */}
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {isWorker && (
                        <button
                          type="button"
                          onClick={() => setOffdayMember(member)}
                          aria-label={`${t('offdayAction')} ${member.name}`}
                          title={isOffToday ? t('offdayTodayBadge') : t('offdayModalSubtitle')}
                          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold whitespace-nowrap transition ${
                            isOffToday
                              ? 'border-rose-300 bg-rose-100 text-rose-800 hover:bg-rose-200/80'
                              : 'border-amber-200/90 bg-amber-50/85 text-amber-800 hover:bg-amber-100/90'
                          }`}
                        >
                          <CalendarOff className="h-3.5 w-3.5 shrink-0" />
                          <span>{isOffToday ? t('offdayTodayBadge') : t('offdayAction')}</span>
                          {!isOffToday && offDaysList.length > 0 && (
                            <span className="rounded-md bg-amber-200/80 px-1.5 py-0.5 text-[10px] font-extrabold leading-none tabular-nums text-amber-900">
                              {offDaysList.length}
                            </span>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setProfileMember(member)}
                        aria-label={`${t('profileAction')} ${member.name}`}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/75 px-3 text-xs font-bold text-[#2D49D8] whitespace-nowrap transition hover:bg-indigo-100/80"
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('profileAction')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingMember(member);
                          setFormOpen(true);
                        }}
                        aria-label={`${t('editAction')} ${member.name}`}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 whitespace-nowrap transition hover:border-indigo-200 hover:text-[#2D49D8]"
                      >
                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                        <span>{t('editAction')}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Frosted Glass Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100/80 bg-white/75 px-5 py-3 text-[11px] font-medium text-slate-500 backdrop-blur-md sm:px-6">
            <span>{t('footerNote')}</span>
            <span className="font-semibold tabular-nums text-[#2D49D8]">Asia/Dhaka</span>
          </div>
        </div>
      </section>

      <WorkerFormModal
        open={formOpen}
        editingMember={editingMember}
        departments={departments}
        canAssignRole={Boolean(canAssignRole)}
        onClose={() => {
          setFormOpen(false);
          setEditingMember(null);
        }}
        onSaved={(msg) => {
          setFeedback(msg);
          void fetchData();
        }}
      />

      <WorkerProfileModal
        member={profileMember}
        onClose={() => setProfileMember(null)}
        onEdit={(member) => {
          setEditingMember(member);
          setFormOpen(true);
        }}
      />

      <WorkerOffdayModal
        member={offdayMember}
        onClose={() => setOffdayMember(null)}
        onSaved={(workerId, nextOffDays, msg) => {
          setMembers((prev) =>
            prev.map((m) => (m.id === workerId ? { ...m, offDays: nextOffDays } : m)),
          );
          setFeedback(msg);
          void fetchData();
        }}
      />
    </div>
  );
}
