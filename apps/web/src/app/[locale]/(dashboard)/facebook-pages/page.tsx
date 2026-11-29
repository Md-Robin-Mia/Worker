'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useRouter } from '@/i18n/routing';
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
import PageHero from '@/components/layout/PageHero';

export default function FacebookPagesPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === 'SUPER_ADMIN';
  const canManageSources = user?.role === 'SUPER_ADMIN' || user?.role === 'MANAGER';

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
    if (!loading && user && !canManageSources) {
      router.replace('/dashboard');
      return;
    }
    if (!loading && canManageSources) {
      fetchPages();
    }
  }, [loading, user, canManageSources, router]);

  if (loading || !canManageSources) {
    return null;
  }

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
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Facebook Page Management"
        description="Manage broadcasting channels and track video upload distribution."
        eyebrow="Broadcast channels"
        icon={Facebook}
      >
        {isAdmin && (
          <button
            onClick={handleOpenCreate}
            className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#134E4A] shadow-sm transition-all hover:bg-indigo-50 active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Add Facebook Page</span>
          </button>
        )}
      </PageHero>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'success'
              ? 'bg-gradient-to-r from-emerald-50 to-teal-50 border-emerald-200 text-emerald-800'
              : 'bg-gradient-to-r from-rose-50 to-red-50 border-rose-200 text-rose-800'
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
          <div key={p._id} className="flex flex-col justify-between rounded-[26px] border border-white bg-white p-5 shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70 transition-all hover:-translate-y-0.5 hover:shadow-lg">
            <div>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1877F2] to-[#0891B2] p-2 text-white shadow-lg shadow-blue-500/20">
                    <Facebook className="h-6 w-6" />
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
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-transparent hover:brightness-110'
                          : 'bg-gradient-to-r from-slate-400 to-slate-500 text-white border-transparent hover:brightness-110'
                      }`}
                    >
                      {p.active ? 'Active' : 'Inactive'}
                    </button>
                  ) : (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                        p.active ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-transparent' : 'bg-gradient-to-r from-slate-400 to-slate-500 text-white border-transparent'
                      }`}
                    >
                      {p.active ? 'Active' : 'Inactive'}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50 to-purple-50 p-3 text-xs">
                <a
                  href={p.pageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#0D9488] hover:underline flex items-center gap-1 font-semibold"
                >
                  <span>Visit Page</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <span className="rounded-full bg-gradient-to-r from-[#1877F2] to-[#0891B2] px-3 py-1 font-extrabold text-white">
                  {p.totalVideosCount || 0} Videos
                </span>
              </div>
            </div>

            {isAdmin && (
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleOpenEdit(p)}
                  className="flex cursor-pointer items-center gap-1 rounded-xl bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
                  title="Edit details"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  onClick={() => setDeleteItem(p)}
                  className="flex cursor-pointer items-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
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
          <div className="w-full max-w-md rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] ring-1 ring-slate-200/70">
            <div className="mb-5 flex items-center justify-between border-b border-blue-100 pb-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1877F2] to-[#0891B2] text-white shadow-md shadow-blue-500/20">
                  <Facebook className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {editItem ? 'Edit Facebook Page' : 'Add Facebook Page'}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">Maintain an approved broadcast channel.</p>
                </div>
              </div>
              <button onClick={() => setModalOpen(false)} className="rounded-xl bg-slate-100 p-2 text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-600">✕</button>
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
                  className="w-full rounded-xl border border-blue-100 bg-[#F8FAFC] px-3 py-2.5 text-xs outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-4 focus:ring-blue-100"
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
                  className="w-full rounded-xl border border-blue-100 bg-[#F8FAFC] px-3 py-2.5 text-xs outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-4 focus:ring-blue-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Category</label>
                <input
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-blue-100 bg-[#F8FAFC] px-3 py-2.5 text-xs outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-4 focus:ring-blue-100"
                />
              </div>
              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-3 w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#1877F2] to-[#0891B2] py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-500/20 transition-all hover:brightness-110 disabled:opacity-50"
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
          <div className="w-full max-w-sm rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] ring-1 ring-slate-200/70">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FB4568] to-[#D62F67] text-white shadow-md shadow-rose-500/20">
                <Trash2 className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">Delete Facebook Page</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Are you sure you want to delete <strong className="text-slate-900">{deleteItem.name}</strong>? This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteItem(null)}
                className="cursor-pointer rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-200"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-[#FB4568] to-[#D62F67] px-4 py-2 text-xs font-bold text-white shadow-md shadow-rose-500/20 transition-all hover:brightness-110"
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

