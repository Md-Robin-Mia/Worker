'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { Users, Plus, CheckCircle2, Ban, Shield, Search, AlertCircle, X } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

function formatRoleLabel(role: string): string {
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'MANAGER') return 'Manager';
  return 'Worker';
}

export default function WorkersPage() {
  const [workers, setWorkers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Create Worker modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Worker@123456');
  const [deptId, setDeptId] = useState('');
  const [role, setRole] = useState('WORKER');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  const [message, setMessage] = useState('');

  const fetchData = async () => {
    try {
      const [uRes, dRes] = await Promise.all([
        apiRequest(`/users?search=${encodeURIComponent(search)}`),
        apiRequest('/departments'),
      ]);
      if (uRes.success) setWorkers(uRes.data || []);
      if (dRes.success) setDepartments(dRes.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [search]);

  useEffect(() => {
    if (!createModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateModalOpen(false);
        setCreateError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [createModalOpen]);

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    setIsCreating(true);

    try {
      const res = await apiRequest('/users', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password: password.trim(),
          role,
          departmentId: deptId || null,
        }),
      });

      if (res.success) {
        setMessage(`User ${name.trim()} created successfully.`);
        setCreateModalOpen(false);
        setName('');
        setEmail('');
        setPassword('Worker@123456');
        setDeptId('');
        setRole('WORKER');
        fetchData();
      } else {
        const fieldErrors = res.errors?.map((err: any) => `${err.field ? `${err.field}: ` : ''}${err.message}`).join(', ');
        setCreateError(fieldErrors || res.message || 'Failed to create user. Please check your information.');
      }
    } catch (err: any) {
      setCreateError(err.message || 'Network error occurred. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleActive = async (worker: any) => {
    const res = await apiRequest(`/users/${worker.id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: !worker.active }),
    });
    if (res.success) {
      fetchData();
    }
  };

  const summaryCards = [
    {
      label: 'Total Users',
      value: workers.length,
      detail: search ? 'Matching search' : 'Across all roles',
      icon: Users,
      gradient: 'from-[#172554] via-[#24418C] to-[#4E6BFF] shadow-blue-900/15',
    },
    {
      label: 'Active Accounts',
      value: workers.filter((w) => w.active).length,
      detail: 'Enabled for sign in',
      icon: CheckCircle2,
      gradient: 'from-[#10B981] via-[#059669] to-[#047857] shadow-emerald-500/20',
    },
    {
      label: 'Workers',
      value: workers.filter((w) => w.role === 'WORKER').length,
      detail: 'Production contributors',
      icon: Users,
      gradient: 'from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20',
    },
    {
      label: 'Managers',
      value: workers.filter((w) => w.role === 'MANAGER').length,
      detail: 'Desk supervisors',
      icon: Shield,
      gradient: 'from-[#8B5CF6] via-[#7C3AED] to-[#6D28D9] shadow-purple-500/20',
    },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Manage Workers & Managers"
        description="Organize your newsroom team, manage account access, and assign departments."
        eyebrow="Team directory"
        icon={Users}
      >
        <button
          type="button"
          onClick={() => {
            setCreateError('');
            setCreateModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Add New Worker</span>
        </button>
      </PageHero>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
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
              <p className="relative mt-3 text-3xl font-black leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : card.value.toLocaleString()}
              </p>
              <p className="relative mt-1.5 truncate text-[11px] font-medium text-white/75">
                {card.detail}
              </p>
            </div>
          );
        })}
      </div>

      {message && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            {message}
          </span>
          <button
            type="button"
            onClick={() => setMessage('')}
            aria-label="Dismiss message"
            className="rounded-lg p-1 transition hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
        <div className="flex flex-col gap-4 border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] p-5 text-white md:flex-row md:items-center md:justify-between md:p-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-white">
                <Users className="h-4 w-4" />
              </div>
              <h2 className="text-base font-extrabold tracking-tight text-white">
                Team Directory
              </h2>
            </div>
            <p className="mt-1 text-xs text-teal-50/85">
              Manage roles, departments, and account access.
            </p>
          </div>
          <div className="relative w-full md:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/70" />
            <input
              type="search"
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-white/25 bg-white/15 py-2.5 pl-9 pr-4 text-xs font-medium text-white placeholder:text-white/70 outline-none backdrop-blur-sm transition focus:border-white focus:bg-white/25"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] text-[11px] font-bold uppercase tracking-[0.08em] text-white">
                <th className="py-3.5 px-5">Worker</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Department</th>
                <th className="py-3.5 px-5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={4} className="px-5 py-3.5">
                      <div className="h-9 animate-pulse rounded-lg bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : workers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-14 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Users className="h-8 w-8 text-slate-300" />
                      <span className="text-xs font-semibold text-slate-500">
                        {search
                          ? 'No team members match your search.'
                          : 'No team members have been added yet.'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                workers.map((worker) => (
                  <tr key={worker.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-indigo-100 bg-indigo-50 text-xs font-bold text-[#4E6BFF]">
                          {worker.avatarUrl ? (
                            <img
                              src={worker.avatarUrl}
                              alt={worker.name}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            worker.name?.slice(0, 1).toUpperCase() || 'W'
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">{worker.name}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">{worker.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center rounded-md px-2.5 py-1 text-[11px] font-bold ${
                          worker.role === 'SUPER_ADMIN'
                            ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/70'
                            : worker.role === 'MANAGER'
                              ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/70'
                              : 'bg-indigo-50 text-[#4E6BFF] ring-1 ring-indigo-200/70'
                        }`}
                      >
                        {formatRoleLabel(worker.role)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-600">
                      {worker.department?.name || 'General Desk'}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(worker)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition whitespace-nowrap ${
                          worker.active
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {worker.active ? (
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                        ) : (
                          <Ban className="h-3 w-3 shrink-0" />
                        )}
                        {worker.active ? 'Active' : 'Deactivated'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Modal */}
      {createModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-user-title"
          onClick={() => {
            setCreateModalOpen(false);
            setCreateError('');
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="create-user-title" className="text-sm font-bold text-slate-900">
                    Add New User
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Create a team account and assign a role.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateModalOpen(false);
                  setCreateError('');
                }}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateWorker} className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mahbub Alam"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="mahbub@newswork.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                  >
                    <option value="WORKER">Worker</option>
                    <option value="MANAGER">Manager</option>
                    <option value="SUPER_ADMIN">Super Admin</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Department
                  </label>
                  <select
                    value={deptId}
                    onChange={(e) => setDeptId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                  >
                    <option value="">None / General</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreateModalOpen(false);
                    setCreateError('');
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="cursor-pointer rounded-xl bg-[#4E6BFF] px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#3B55E6] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isCreating ? 'Creating Account...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
