'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  Newspaper,
  Plus,
  ExternalLink,
  X,
  Edit2,
  Trash2,
  CheckCircle,
  AlertCircle,
  Globe,
} from 'lucide-react';

export default function NewspapersPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'SUPER_ADMIN';

  const [newspapers, setNewspapers] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [deleteItem, setDeleteItem] = useState<any | null>(null);

  const [name, setName] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchNewspapers = async () => {
    const res = await apiRequest('/newspapers');
    if (res.success) setNewspapers(res.data);
  };

  useEffect(() => {
    fetchNewspapers();
  }, []);

  const handleOpenCreate = () => {
    setEditItem(null);
    setName('');
    setWebsiteUrl('');
    setModalOpen(true);
  };

  const handleOpenEdit = (np: any) => {
    setEditItem(np);
    setName(np.name);
    setWebsiteUrl(np.websiteUrl);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const endpoint = editItem ? `/newspapers/${editItem._id}` : '/newspapers';
      const method = editItem ? 'PUT' : 'POST';

      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify({ name, websiteUrl }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: editItem ? 'Newspaper updated successfully' : 'Newspaper added successfully',
        });
        setModalOpen(false);
        setName('');
        setWebsiteUrl('');
        setEditItem(null);
        fetchNewspapers();
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Operation failed',
        });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'An error occurred' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggle = async (newspaper: any) => {
    const res = await apiRequest(`/newspapers/${newspaper._id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: !newspaper.active }),
    });
    if (res.success) {
      fetchNewspapers();
      setFeedback({
        type: 'success',
        message: `${newspaper.name} is now ${!newspaper.active ? 'Active' : 'Inactive'}`,
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteItem) return;
    try {
      const res = await apiRequest(`/newspapers/${deleteItem._id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setFeedback({ type: 'success', message: 'Newspaper deleted successfully' });
        setDeleteItem(null);
        fetchNewspapers();
      } else {
        setFeedback({ type: 'error', message: res.message || 'Failed to delete' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Error deleting' });
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Newspaper Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage recognized news portals and monitor publishing distribution</p>
        </div>

        {isAdmin && (
          <button
            onClick={handleOpenCreate}
            className="self-start sm:self-auto px-4 py-2.5 bg-[#16B981] hover:bg-[#129A6B] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm cursor-pointer transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Add Newspaper</span>
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-70"><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {newspapers.map((np) => (
          <div key={np._id} className="bg-white rounded-2xl p-5 border border-[#E5E9F2] shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-slate-100 p-2 flex items-center justify-center border border-slate-200 shrink-0">
                    <Newspaper className="w-6 h-6 text-[#101F40]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm leading-tight">{np.name}</h3>
                    <a
                      href={np.websiteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-[#4E6BFF] hover:underline flex items-center gap-1 mt-1 font-medium"
                    >
                      <Globe className="w-3 h-3" />
                      <span>Visit Website</span>
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {isAdmin ? (
                    <button
                      onClick={() => handleToggle(np)}
                      title="Toggle active status"
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors border ${
                        np.active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {np.active ? 'Active' : 'Inactive'}
                    </button>
                  ) : (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        np.active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {np.active ? 'Active' : 'Inactive'}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Total Published Articles:</span>
                <span className="font-extrabold text-slate-800">{np.totalNewsCount || 0}</span>
              </div>
            </div>

            {isAdmin && (
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleOpenEdit(np)}
                  className="px-2.5 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Edit details"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  onClick={() => setDeleteItem(np)}
                  className="px-2.5 py-1 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Delete newspaper"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-800 text-sm">
                {editItem ? 'Edit Recognized Newspaper' : 'Add Recognized Newspaper'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Newspaper Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Daily Star"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#16B981]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Website URL</label>
                <input
                  type="url"
                  required
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://www.thedailystar.net"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#16B981]"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 bg-[#16B981] hover:bg-[#129A6B] text-white font-bold rounded-xl text-xs mt-3 transition-all disabled:opacity-50 cursor-pointer shadow-md"
              >
                {isSubmitting ? 'Saving...' : editItem ? 'Update Newspaper' : 'Save Newspaper'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteItem && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <h3 className="font-bold text-slate-800 text-sm">Delete Newspaper</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Are you sure you want to delete <strong className="text-slate-900">{deleteItem.name}</strong>? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteItem(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                className="px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-xl transition-colors cursor-pointer shadow-sm"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

