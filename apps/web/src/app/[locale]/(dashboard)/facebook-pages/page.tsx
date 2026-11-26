'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  Facebook,
  Plus,
  ExternalLink,
  X,
  Edit2,
  Trash2,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';

export default function FacebookPagesPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'SUPER_ADMIN';

  const [pages, setPages] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<any | null>(null);
  const [deleteItem, setDeleteItem] = useState<any | null>(null);

  const [name, setName] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [category, setCategory] = useState('News & Media');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchPages = async () => {
    const res = await apiRequest('/facebook-pages');
    if (res.success) setPages(res.data);
  };

  useEffect(() => {
    fetchPages();
  }, []);

  const handleOpenCreate = () => {
    setEditItem(null);
    setName('');
    setPageUrl('');
    setCategory('News & Media');
    setModalOpen(true);
  };

  const handleOpenEdit = (page: any) => {
    setEditItem(page);
    setName(page.name);
    setPageUrl(page.pageUrl);
    setCategory(page.category || 'News & Media');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);

    try {
      const endpoint = editItem ? `/facebook-pages/${editItem._id}` : '/facebook-pages';
      const method = editItem ? 'PUT' : 'POST';

      const res = await apiRequest(endpoint, {
        method,
        body: JSON.stringify({ name, pageUrl, category }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: editItem ? 'Facebook page updated successfully' : 'Facebook page added successfully',
        });
        setModalOpen(false);
        setName('');
        setPageUrl('');
        setEditItem(null);
        fetchPages();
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

  const handleToggle = async (page: any) => {
    const res = await apiRequest(`/facebook-pages/${page._id}`, {
      method: 'PUT',
      body: JSON.stringify({ active: !page.active }),
    });
    if (res.success) {
      fetchPages();
      setFeedback({
        type: 'success',
        message: `${page.name} is now ${!page.active ? 'Active' : 'Inactive'}`,
      });
    }
  };

  const handleDelete = async () => {
    if (!deleteItem) return;
    try {
      const res = await apiRequest(`/facebook-pages/${deleteItem._id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setFeedback({ type: 'success', message: 'Facebook page deleted successfully' });
        setDeleteItem(null);
        fetchPages();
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
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Facebook Page Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">Manage broadcasting channels and track video upload distribution</p>
        </div>

        {isAdmin && (
          <button
            onClick={handleOpenCreate}
            className="self-start sm:self-auto px-4 py-2.5 bg-[#8B5CF6] hover:bg-[#7747E5] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm cursor-pointer transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Add Facebook Page</span>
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
        {pages.map((p) => (
          <div key={p._id} className="bg-white rounded-2xl p-5 border border-[#E5E9F2] shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow">
            <div>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 p-2 flex items-center justify-center border border-blue-200 shrink-0">
                    <Facebook className="w-6 h-6 text-[#1877F2]" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-800 text-sm leading-tight">{p.name}</h3>
                    <span className="text-[11px] font-semibold text-slate-400">{p.category}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {isAdmin ? (
                    <button
                      onClick={() => handleToggle(p)}
                      title="Toggle active status"
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors border ${
                        p.active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {p.active ? 'Active' : 'Inactive'}
                    </button>
                  ) : (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        p.active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {p.active ? 'Active' : 'Inactive'}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                <a
                  href={p.pageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#4E6BFF] hover:underline flex items-center gap-1 font-semibold"
                >
                  <span>Visit Page</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <span className="font-extrabold text-slate-800">{p.totalVideosCount || 0} Videos</span>
              </div>
            </div>

            {isAdmin && (
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleOpenEdit(p)}
                  className="px-2.5 py-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Edit details"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  onClick={() => setDeleteItem(p)}
                  className="px-2.5 py-1 text-red-600 hover:bg-red-50 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Delete page"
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
                {editItem ? 'Edit Facebook Page' : 'Add Facebook Page'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Page Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. DBC News"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Facebook Page URL</label>
                <input
                  type="url"
                  required
                  value={pageUrl}
                  onChange={(e) => setPageUrl(e.target.value)}
                  placeholder="https://www.facebook.com/dbcnews.tv"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Category</label>
                <input
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 bg-[#8B5CF6] hover:bg-[#7747E5] text-white font-bold rounded-xl text-xs mt-3 transition-all disabled:opacity-50 cursor-pointer shadow-md"
              >
                {isSubmitting ? 'Saving...' : editItem ? 'Update Facebook Page' : 'Save Facebook Page'}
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
              <h3 className="font-bold text-slate-800 text-sm">Delete Facebook Page</h3>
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

