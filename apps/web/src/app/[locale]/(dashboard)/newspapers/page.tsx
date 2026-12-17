'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useRouter } from '@/i18n/routing';
import {
  Newspaper,
  Plus,
  ExternalLink,
  X,
  Edit2,
  CheckCircle2,
  Ban,
  AlertCircle,
  Globe,
} from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export default function NewspapersPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === 'SUPER_ADMIN';
  const canManageSources = user?.role === 'SUPER_ADMIN' || user?.role === 'MANAGER';

  const [newspapers, setNewspapers] = useState<any[]>([]);
  const [fetching, setFetching] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editItem, setEditItem] = useState<any | null>(null);

  const [name, setName] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchNewspapers = async () => {
    try {
      const res = await apiRequest('/newspapers');
      if (res.success) setNewspapers(res.data || []);
    } finally {
      setFetching(false);
    }
  };

  useEffect(() => {
    if (!loading && user && !canManageSources) {
      router.replace('/dashboard');
      return;
    }
    if (!loading && canManageSources) {
      fetchNewspapers();
    }
  }, [loading, user, canManageSources, router]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalOpen]);

  if (loading || !canManageSources) {
    return null;
  }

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
        body: JSON.stringify({ name: name.trim(), websiteUrl: websiteUrl.trim() }),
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

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Newspaper Management"
        description="Manage recognized news portals and monitor publishing distribution."
        eyebrow="Publishing sources"
        icon={Newspaper}
      >
        {isAdmin && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Add Newspaper</span>
          </button>
        )}
      </PageHero>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {fetching ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
      ) : newspapers.length === 0 ? (
        <div className="rounded-[26px] border border-white/80 bg-white/75 px-6 py-12 text-center shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-200/80 bg-indigo-50 text-[#2D49D8]">
            <Newspaper className="h-6 w-6" />
          </span>
          <h3 className="mt-4 text-sm font-bold text-slate-900">No newspapers configured yet</h3>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
            Add recognized news portals so writers can attribute their published articles.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {newspapers.map((np, idx) => {
            const glossyThemes = [
              {
                card: 'bg-gradient-to-br from-[#5A77FF]/95 via-[#4664F9]/95 to-[#304EE0]/95 shadow-[0_14px_34px_-12px_rgba(70,100,249,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:shadow-[0_18px_38px_-12px_rgba(70,100,249,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)]',
                btnHover: 'hover:bg-white hover:text-[#304EE0]',
              },
              {
                card: 'bg-gradient-to-br from-[#9D7BFF]/95 via-[#7C3AED]/95 to-[#5B21B6]/95 shadow-[0_14px_34px_-12px_rgba(124,58,237,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:shadow-[0_18px_38px_-12px_rgba(124,58,237,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)]',
                btnHover: 'hover:bg-white hover:text-[#5B21B6]',
              },
              {
                card: 'bg-gradient-to-br from-[#2DD4BF]/95 via-[#10B981]/95 to-[#047857]/95 shadow-[0_14px_34px_-12px_rgba(16,185,129,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:shadow-[0_18px_38px_-12px_rgba(16,185,129,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)]',
                btnHover: 'hover:bg-white hover:text-[#047857]',
              },
              {
                card: 'bg-gradient-to-br from-[#FB7185]/95 via-[#F43F5E]/95 to-[#BE123C]/95 shadow-[0_14px_34px_-12px_rgba(244,63,94,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:shadow-[0_18px_38px_-12px_rgba(244,63,94,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)]',
                btnHover: 'hover:bg-white hover:text-[#BE123C]',
              },
              {
                card: 'bg-gradient-to-br from-[#38BDF8]/95 via-[#0EA5E9]/95 to-[#0369A1]/95 shadow-[0_14px_34px_-12px_rgba(14,165,233,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:shadow-[0_18px_38px_-12px_rgba(14,165,233,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)]',
                btnHover: 'hover:bg-white hover:text-[#0369A1]',
              },
              {
                card: 'bg-gradient-to-br from-[#FB923C]/95 via-[#EA580C]/95 to-[#C2410C]/95 shadow-[0_14px_34px_-12px_rgba(234,88,12,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] hover:shadow-[0_18px_38px_-12px_rgba(234,88,12,0.7),inset_0_1px_1px_rgba(255,255,255,0.6)]',
                btnHover: 'hover:bg-white hover:text-[#C2410C]',
              },
            ];
            const theme = glossyThemes[idx % glossyThemes.length];

            return (
              <div
                key={np._id}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/35 p-5 text-white backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 ${theme.card}`}
              >
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 via-white/[0.06] to-transparent" />
                <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-white/20 blur-2xl" />

                <div className="relative">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/35 bg-white/20 text-white shadow-inner backdrop-blur-md">
                        <Newspaper className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-bold leading-tight text-white">{np.name}</h3>
                        <a
                          href={np.websiteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-white/85 hover:text-white hover:underline"
                        >
                          <Globe className="h-3 w-3 shrink-0" />
                          <span>Visit Website</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      </div>
                    </div>

                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => handleToggle(np)}
                        title="Toggle active status"
                        className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold backdrop-blur-md transition whitespace-nowrap ${
                          np.active
                            ? 'border-emerald-200/50 bg-emerald-400/25 text-white hover:bg-emerald-400/35'
                            : 'border-white/25 bg-slate-900/25 text-white/85 hover:bg-slate-900/35'
                        }`}
                      >
                        {np.active ? <CheckCircle2 className="h-3 w-3 text-emerald-200" /> : <Ban className="h-3 w-3" />}
                        {np.active ? 'Active' : 'Inactive'}
                      </button>
                    ) : (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold backdrop-blur-md whitespace-nowrap ${
                          np.active
                            ? 'border-emerald-200/50 bg-emerald-400/25 text-white'
                            : 'border-white/25 bg-slate-900/25 text-white/85'
                        }`}
                      >
                        {np.active ? <CheckCircle2 className="h-3 w-3 text-emerald-200" /> : <Ban className="h-3 w-3" />}
                        {np.active ? 'Active' : 'Inactive'}
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-xl border border-white/25 bg-white/15 px-3.5 py-2.5 text-xs backdrop-blur-md">
                    <span className="font-semibold text-white/90">Total Published Articles</span>
                    <span className="font-extrabold tabular-nums text-white">
                      {(np.totalNewsCount || 0).toLocaleString()}
                    </span>
                  </div>
                </div>

                {isAdmin && (
                  <div className="relative mt-4 flex items-center justify-end border-t border-white/20 pt-3">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(np)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/35 bg-white/20 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-md transition ${theme.btnHover}`}
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="newspaper-modal-title"
          onClick={() => setModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-[26px] border border-white/80 bg-white/95 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
          >
            <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-6 py-4 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
              />
              <div className="relative flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                    <Newspaper className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 id="newspaper-modal-title" className="text-sm font-extrabold text-white">
                      {editItem ? 'Edit Recognized Newspaper' : 'Add Recognized Newspaper'}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-blue-100/90">
                      Maintain an approved publishing source.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-white/25 bg-white/15 p-1.5 text-white transition hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5 p-6">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Newspaper Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Daily Star"
                  className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Website URL
                </label>
                <input
                  type="url"
                  required
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://www.thedailystar.net"
                  className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div className="flex items-center justify-end gap-2 border-t border-indigo-100/80 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-10 cursor-pointer rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-5 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(45,73,216,0.6)] transition hover:from-[#233DBB] hover:to-[#3E58E5] disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : editItem ? 'Update Newspaper' : 'Save Newspaper'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
