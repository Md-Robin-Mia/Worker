'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Users, Plus, Target, Check, X, Shield, Search, Trash2, AlertTriangle, AlertCircle } from 'lucide-react';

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

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Manage Workers & Managers</h1>
          <p className="text-sm text-slate-500 mt-0.5">Control organizational staff, assign departments, and configure daily targets</p>
        </div>

        <button
          onClick={() => {
            setCreateError('');
            setCreateModalOpen(true);
          }}
          className="self-start sm:self-auto px-4 py-2.5 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white text-xs font-bold rounded-lg flex items-center gap-2 shadow-sm cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add New Worker</span>
        </button>
      </div>

      {message && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg flex items-center justify-between">
          <span>{message}</span>
          <button onClick={() => setMessage('')}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Search and Table */}
      <div className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div className="relative max-w-md w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by worker name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-[#F4F7FE] rounded-lg text-xs outline-none border border-transparent focus:border-[#4E6BFF]"
            />
          </div>
          <span className="text-xs font-semibold text-slate-500">{workers.length} Total Users</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-600 uppercase font-bold border-b border-slate-200 text-[11px] tracking-wider">
                <th className="py-3 px-4">Worker</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {workers.map((worker) => (
                <tr key={worker.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3 px-4 flex items-center gap-3">
                    <img
                      src={worker.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                      alt={worker.name}
                      className="w-8 h-8 rounded-full object-cover shrink-0"
                    />
                    <div>
                      <p className="font-bold text-slate-800">{worker.name}</p>
                      <p className="text-[11px] text-slate-400">{worker.email}</p>
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      worker.role === 'SUPER_ADMIN' ? 'bg-red-50 text-red-700 border border-red-200' :
                      worker.role === 'MANAGER' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
                      'bg-blue-50 text-blue-700 border border-blue-200'
                    }`}>
                      {worker.role}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-600">
                    {worker.department?.name || 'General Desk'}
                  </td>
                  <td className="py-3 px-4">
                    <button
                      onClick={() => handleToggleActive(worker)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        worker.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {worker.active ? 'Active' : 'Deactivated'}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => {
                          setSelectedWorker(worker);
                          setTargetModalOpen(true);
                        }}
                        className="px-2.5 py-1 bg-blue-50 text-[#4E6BFF] hover:bg-blue-100 rounded text-xs font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Target className="w-3.5 h-3.5" />
                        <span>Set Target</span>
                      </button>

                      {worker.id !== user?.id && (
                        <button
                          onClick={() => setWorkerToDelete(worker)}
                          title="Delete worker account"
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Target Modal */}
      {targetModalOpen && selectedWorker && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-800 text-sm">Assign Daily Target</h3>
              <button onClick={() => setTargetModalOpen(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <p className="text-xs text-slate-500 mb-4">Worker: <strong className="text-slate-800">{selectedWorker.name}</strong></p>
            <form onSubmit={handleAssignTarget} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Target Date (Asia/Dhaka)</label>
                <input
                  type="date"
                  required
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full px-3 py-1.5 border rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">News Target</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={newsTarget}
                  onChange={(e) => setNewsTarget(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Video Target</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={videoTarget}
                  onChange={(e) => setVideoTarget(Number(e.target.value))}
                  className="w-full px-3 py-1.5 border rounded-lg text-xs"
                />
              </div>
              <button type="submit" className="w-full py-2 bg-[#4E6BFF] text-white font-bold rounded-lg text-xs mt-3">
                Save Daily Target
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-800 text-sm">Add New User</h3>
              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setCreateError('');
                }}
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            {createError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-lg flex items-center gap-2 mb-3">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateWorker} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Mahbub Alam"
                  className="w-full px-3 py-2 border rounded-lg text-xs outline-none focus:border-[#4E6BFF]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="mahbub@newswork.com"
                  className="w-full px-3 py-2 border rounded-lg text-xs outline-none focus:border-[#4E6BFF]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 border rounded-lg text-xs outline-none focus:border-[#4E6BFF]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-xs outline-none focus:border-[#4E6BFF]"
                  >
                    <option value="WORKER">Worker</option>
                    <option value="MANAGER">Manager</option>
                    <option value="SUPER_ADMIN">Super Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Department</label>
                  <select
                    value={deptId}
                    onChange={(e) => setDeptId(e.target.value)}
                    className="w-full px-3 py-2 border rounded-lg text-xs outline-none focus:border-[#4E6BFF]"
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
                className="w-full py-2.5 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white font-bold rounded-lg text-xs mt-3 shadow-sm transition-all disabled:opacity-60 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{isCreating ? 'Creating Account...' : 'Create Account'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
      {/* Delete Confirmation Modal */}
      {workerToDelete && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="font-bold text-slate-900 text-base">Delete Worker?</h3>
            <p className="text-xs text-slate-500 mt-1 mb-6 leading-relaxed">
              Are you sure you want to delete <strong className="text-slate-800">{workerToDelete.name}</strong> ({workerToDelete.email})? This action removes their access and cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setWorkerToDelete(null)}
                className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleDeleteWorker}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-colors shadow-sm cursor-pointer flex items-center gap-1.5"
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

