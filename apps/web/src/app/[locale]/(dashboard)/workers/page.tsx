'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Users, Plus, Target, Check, X, Shield, Search, Trash2, AlertTriangle, AlertCircle } from 'lucide-react';

const WORKER_ROW_GRADIENTS = [
  'from-[#343182] via-[#29266F] to-[#191747]',
  'from-[#5574FF] via-[#3F5DF7] to-[#2D49D8]',
  'from-[#9865FF] via-[#7C3AED] to-[#6424D3]',
  'from-[#FB4568] via-[#E11D48] to-[#BE123C]',
] as const;

export default function WorkersPage() {
  const { user } = useAuth();
  const [workers, setWorkers] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Target modal
  const [selectedWorker, setSelectedWorker] = useState<any>(null);
  const [targetDate, setTargetDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newsTarget, setNewsTarget] = useState(10);
  const [videoTarget, setVideoTarget] = useState(5);
  const [targetModalOpen, setTargetModalOpen] = useState(false);

  // Create Worker modal
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Worker@123456');
  const [deptId, setDeptId] = useState('');
  const [role, setRole] = useState('WORKER');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Delete worker confirmation state
  const [workerToDelete, setWorkerToDelete] = useState<any>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [message, setMessage] = useState('');

  const fetchData = async () => {
    try {
      const [uRes, dRes] = await Promise.all([
        apiRequest(`/users?search=${encodeURIComponent(search)}`),
        apiRequest('/departments'),
      ]);
      if (uRes.success) setWorkers(uRes.data);
      if (dRes.success) setDepartments(dRes.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [search]);

  const handleAssignTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorker) return;

    const res = await apiRequest('/targets', {
      method: 'POST',
      body: JSON.stringify({
        workerId: selectedWorker.id,
        date: targetDate,
        newsTarget: Number(newsTarget),
        videoTarget: Number(videoTarget),
      }),
    });

    if (res.success) {
      setMessage(`Daily target set for ${selectedWorker.name}`);
      setTargetModalOpen(false);
    }
  };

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
        setMessage(`User ${name} created successfully!`);
        setCreateModalOpen(false);
        setName('');
        setEmail('');
        setPassword('Worker@123456');
        setDeptId('');
        setRole('WORKER');
        fetchData();
      } else {
        const fieldErrors = res.errors?.map((e: any) => `${e.field ? `${e.field}: ` : ''}${e.message}`).join(', ');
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

  const handleDeleteWorker = async () => {
    if (!workerToDelete) return;
    setIsDeleting(true);
    try {
      const res = await apiRequest(`/users/${workerToDelete.id}`, { method: 'DELETE' });
      if (res.success) {
        setMessage(`Worker ${workerToDelete.name} deleted successfully.`);
        setWorkerToDelete(null);
        fetchData();
      } else {
        setMessage(res.message || 'Failed to delete worker.');
      }
    } catch (err: any) {
      setMessage(err.message || 'Error deleting worker.');
    } finally {
      setIsDeleting(false);
    }
  };

  const summaryCards = [
    {
      label: 'Users Found',
      value: workers.length,
      detail: search ? 'Matching this search' : 'Across all roles',
      icon: Users,
      gradient: 'from-[#343182] via-[#29266F] to-[#191747]',
    },
    {
      label: 'Active Accounts',
      value: workers.filter((worker) => worker.active).length,
      detail: 'Ready to sign in',
      icon: Check,
      gradient: 'from-[#5574FF] via-[#3F5DF7] to-[#2D49D8]',
    },
    {
      label: 'Workers',
      value: workers.filter((worker) => worker.role === 'WORKER').length,
      detail: 'Production team',
      icon: Users,
      gradient: 'from-[#9865FF] via-[#7C3AED] to-[#6424D3]',
    },
    {
      label: 'Managers',
      value: workers.filter((worker) => worker.role === 'MANAGER').length,
      detail: 'Team leadership',
      icon: Shield,
      gradient: 'from-[#FB4568] via-[#E11D48] to-[#BE123C]',
    },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <section className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#101735] via-[#1B2860] to-[#3556E8] px-6 py-6 text-white shadow-[0_24px_70px_-34px_rgba(27,40,96,0.65)] sm:px-8 sm:py-7">
        <div className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-[#90A2FF]/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-[-120px] right-[22%] h-56 w-56 rounded-full bg-[#7C3AED]/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-100 backdrop-blur">
              <Users className="h-3.5 w-3.5 text-sky-200" />
              Team management
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
              Manage Workers &amp; Managers
            </h1>
            <p className="mt-2 text-sm leading-6 text-indigo-100/80">
              Organize your newsroom team, manage access, assign departments, and set daily targets.
            </p>
          </div>

          <button
            onClick={() => {
              setCreateError('');
              setCreateModalOpen(true);
            }}
            className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl bg-white px-4 py-3 text-xs font-extrabold text-[#29266F] shadow-lg shadow-slate-950/15 transition hover:-translate-y-0.5 hover:bg-indigo-50 sm:self-auto"
          >
            <Plus className="h-4 w-4" />
            <span>Add New Worker</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {summaryCards.map((card) => {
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
                  Team
                </span>
              </div>
              <div className="relative mt-4">
                <p className="text-[11px] font-semibold text-white/75">
                  {card.label}
                </p>
                <p className="mt-1 text-3xl font-black leading-none tracking-tight tabular-nums">
                  {card.value.toLocaleString()}
                </p>
                <p className="mt-2 truncate text-[10px] font-medium text-white/70">
                  {card.detail}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {message && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 shadow-sm">
          <span>{message}</span>
          <button
            onClick={() => setMessage('')}
            aria-label="Dismiss message"
            className="rounded-lg p-1 transition hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-[26px] border border-white bg-white/95 shadow-[0_18px_52px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70">
        <div className="flex flex-col gap-4 border-b border-slate-100 p-5 md:flex-row md:items-center md:justify-between md:p-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
                <Users className="h-4 w-4" />
              </div>
              <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                Team Directory
              </h2>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Manage roles, departments, account status, and daily targets.
            </p>
          </div>
          <div className="relative w-full md:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              placeholder="Search by worker name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2.5 pl-9 pr-4 text-xs font-medium text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-x-0 border-spacing-y-2 text-left text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-500 uppercase font-bold text-[10px] tracking-[0.12em]">
                <th className="rounded-l-xl py-3.5 px-5">Worker</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Department</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="rounded-r-xl py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {workers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-14 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Users className="h-8 w-8 text-slate-300" />
                      <span className="text-xs font-semibold text-slate-600">
                        {search
                          ? 'No team members match your search.'
                          : 'No team members have been added yet.'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                workers.map((worker, index) => (
                  <tr
                    key={worker.id}
                    className={`bg-gradient-to-r text-white shadow-sm transition hover:brightness-110 ${WORKER_ROW_GRADIENTS[index % WORKER_ROW_GRADIENTS.length]}`}
                  >
                    <td className="rounded-l-xl py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/25 bg-white/15 text-sm font-black text-white shadow-sm">
                          {worker.avatarUrl ? (
                            <img
                              src={worker.avatarUrl}
                              alt={worker.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            worker.name?.slice(0, 1).toUpperCase() || 'W'
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-bold leading-tight text-white">
                            {worker.name}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-white/75">
                            {worker.email}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-extrabold ${
                          worker.role === 'SUPER_ADMIN'
                            ? 'border-rose-100/30 bg-rose-300/20 text-white'
                            : worker.role === 'MANAGER'
                              ? 'border-violet-100/30 bg-violet-300/20 text-white'
                              : 'border-sky-100/30 bg-sky-300/20 text-white'
                        }`}
                      >
                        {worker.role}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white/90">
                        {worker.department?.name || 'General Desk'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        onClick={() => handleToggleActive(worker)}
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-extrabold transition ${
                          worker.active
                            ? 'border-emerald-100/30 bg-emerald-300/20 text-emerald-50 hover:bg-emerald-300/30'
                            : 'border-white/20 bg-white/10 text-white/80 hover:bg-white/20'
                        }`}
                      >
                        {worker.active ? 'Active' : 'Deactivated'}
                      </button>
                    </td>
                    <td className="rounded-r-xl py-3.5 px-5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => {
                            setSelectedWorker(worker);
                            setTargetModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/70 bg-white/90 px-3 py-2 text-[11px] font-extrabold text-[#343182] shadow-sm transition hover:bg-white"
                        >
                          <Target className="h-3.5 w-3.5" />
                          <span>Set Target</span>
                        </button>

                        {worker.id !== user?.id && (
                          <button
                            onClick={() => setWorkerToDelete(worker)}
                            title="Delete worker account"
                            aria-label={`Delete ${worker.name}`}
                            className="rounded-lg border border-white/20 bg-black/10 p-2 text-white/80 transition hover:border-rose-100/40 hover:bg-rose-500/30 hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Target Modal */}
      {targetModalOpen && selectedWorker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)]">
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#5574FF] to-[#7C3AED] text-white shadow-md shadow-indigo-500/20">
                  <Target className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Assign Daily Target</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{selectedWorker.name}</p>
                </div>
              </div>
              <button
                onClick={() => setTargetModalOpen(false)}
                aria-label="Close target modal"
                className="rounded-lg p-2 transition hover:bg-slate-100"
              >
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <form onSubmit={handleAssignTarget} className="space-y-3">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">Target Date (Asia/Dhaka)</label>
                <input
                  type="date"
                  required
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">News Target</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={newsTarget}
                  onChange={(e) => setNewsTarget(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">Video Target</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={videoTarget}
                  onChange={(e) => setVideoTarget(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
              <button type="submit" className="mt-3 w-full rounded-xl bg-gradient-to-r from-[#5574FF] to-[#7C3AED] py-3 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-105">
                Save Daily Target
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-md">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)]">
            <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#9865FF] to-[#6424D3] text-white shadow-md shadow-violet-500/20">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Add New User</h3>
                  <p className="mt-0.5 text-xs text-slate-500">Create a team account and assign a role.</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setCreateError('');
                }}
                aria-label="Close create user modal"
                className="rounded-lg p-2 transition hover:bg-slate-100"
              >
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            {createError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateWorker} className="space-y-3">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mahbub Alam"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="mahbub@newswork.com"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  >
                    <option value="WORKER">Worker</option>
                    <option value="MANAGER">Manager</option>
                    <option value="SUPER_ADMIN">Super Admin</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase text-slate-600">Department</label>
                  <select
                    value={deptId}
                    onChange={(e) => setDeptId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                  >
                    <option value="">None / General</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <button
                type="submit"
                disabled={isCreating}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5574FF] to-[#7C3AED] py-3 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{isCreating ? 'Creating Account...' : 'Create Account'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Delete Confirmation Modal */}
      {workerToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-sm rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)]">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FB4568] to-[#BE123C] text-white shadow-md shadow-rose-500/20">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">Delete Worker?</h3>
            <p className="mb-6 mt-1 text-xs leading-relaxed text-slate-500">
              Are you sure you want to delete <strong className="text-slate-800">{workerToDelete.name}</strong> ({workerToDelete.email})? This action removes their access and cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setWorkerToDelete(null)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteWorker}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FB4568] to-[#BE123C] px-4 py-2.5 text-xs font-extrabold text-white shadow-md shadow-rose-500/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isDeleting ? 'Deleting...' : 'Delete Worker'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

