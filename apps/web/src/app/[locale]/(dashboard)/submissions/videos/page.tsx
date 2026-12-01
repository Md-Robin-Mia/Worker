'use client';

import React, { useState, useEffect, useRef } from 'react';
import { formatDateTimeLocalInBangladesh, parseDateTimeInBangladesh } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  Video,
  Plus,
  ExternalLink,
  CheckCircle,
  AlertCircle,
  Search,
  Eye,
  Flag,
  Ban,
  X,
  Sparkles,
  Loader2,
} from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export default function AllVideosPage() {
  const { user } = useAuth();
  const isWorker = user?.role === 'WORKER';
  const canReview = user?.role === 'SUPER_ADMIN' || user?.role === 'MANAGER';

  const [videoList, setVideoList] = useState<any[]>([]);
  const [fbPages, setFbPages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Submit Video form state
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isAutoFilled, setIsAutoFilled] = useState(false);
  const [metadataError, setMetadataError] = useState('');
  const [facebookPageId, setFacebookPageId] = useState('');
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const metadataTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const metadataRequestId = useRef(0);
  const [category, setCategory] = useState('News & Media');
  const [uploadedAt, setUploadedAt] = useState(() => formatDateTimeLocalInBangladesh(new Date()));
  const [notes, setNotes] = useState('');

  // Review modal state for Admin / Manager
  const [actionModal, setActionModal] = useState<{ id: string; mode: 'flag' | 'revoke'; title: string } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [isActionLoading, setIsActionLoading] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchData = async () => {
    try {
      let query = `?search=${encodeURIComponent(search)}`;
      if (statusFilter) query += `&status=${statusFilter}`;

      const [vRes, pRes] = await Promise.all([
        apiRequest(`/submissions/videos${query}`),
        apiRequest('/facebook-pages?activeOnly=true'),
      ]);

      if (vRes.success && vRes.data) {
        setVideoList(vRes.data.items || []);
      }
      if (pRes.success) {
        setFbPages(pRes.data || []);
        if (pRes.data?.length > 0 && !facebookPageId) {
          setFacebookPageId(pRes.data[0]._id);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [search, statusFilter]);

  useEffect(() => () => {
    if (metadataTimer.current) clearTimeout(metadataTimer.current);
    metadataRequestId.current += 1;
  }, []);

  useEffect(() => {
    if (!isWorker) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get('submit') !== '1') return;

    setIsSubmitOpen(true);
    params.delete('submit');
    const query = params.toString();
    const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
  }, [isWorker]);

  const handleOpenSubmit = () => {
    metadataRequestId.current += 1;
    if (metadataTimer.current) clearTimeout(metadataTimer.current);
    setIsSubmitOpen(true);
    setTitle('');
    setVideoUrl('');
    setIsAutoFilled(false);
    setMetadataError('');
    setIsExtracting(false);
    setUploadedAt(formatDateTimeLocalInBangladesh(new Date()));
  };

  const fetchVideoMetadata = async (targetUrl: string, requestId: number) => {
    if (!isHttpUrl(targetUrl)) return;
    setIsExtracting(true);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await apiRequest(`/submissions/metadata?url=${encodeURIComponent(targetUrl)}`, {
        signal: controller.signal,
      });
      if (requestId !== metadataRequestId.current) return;
      if (res.success && res.data?.title?.trim()) {
        setTitle(res.data.title.trim());
        setIsAutoFilled(true);
        setMetadataError('');
        if (res.data.uploadedAt) {
          setUploadedAt(formatDateTimeLocalInBangladesh(res.data.uploadedAt));
        }
      } else {
        setIsAutoFilled(false);
        setMetadataError('Could not read the real video title. The Facebook video must be public, or enter the title manually.');
      }
    } catch (err) {
      if (requestId !== metadataRequestId.current) return;
      console.error('Video metadata error:', err);
      setIsAutoFilled(false);
      setMetadataError('Could not fetch the video title. Check that the link is public and try again.');
    } finally {
      clearTimeout(timeout);
      if (requestId === metadataRequestId.current) setIsExtracting(false);
    }
  };

  const handleVideoUrlChange = (value: string) => {
    setVideoUrl(value);
    setMetadataError('');
    if (metadataTimer.current) clearTimeout(metadataTimer.current);

    const requestId = ++metadataRequestId.current;
    if (isAutoFilled) {
      setTitle('');
      setIsAutoFilled(false);
    }

    const targetUrl = value.trim();
    if (!isHttpUrl(targetUrl)) {
      setIsExtracting(false);
      return;
    }

    setIsExtracting(true);
    metadataTimer.current = setTimeout(() => {
      void fetchVideoMetadata(targetUrl, requestId);
    }, 600);
  };

  const handleSubmitVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setIsSubmitting(true);

    try {
      const uploadedDate = parseDateTimeInBangladesh(uploadedAt);
      if (!uploadedDate) throw new Error('Enter a valid Uploaded Date & Time.');

      const selectedPage = fbPages.find((p) => p._id === facebookPageId);
      const res = await apiRequest('/submissions/videos', {
        method: 'POST',
        body: JSON.stringify({
          facebookPageId,
          title,
          videoUrl,
          category: selectedPage?.category || category || 'News & Media',
          uploadedAt: uploadedDate.toISOString(),
          notes,
        }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'Facebook Video submitted and INSTANTLY AUTO-APPROVED! Daily target progress updated.',
        });
        setIsSubmitOpen(false);
        setTitle('');
        setVideoUrl('');
        setIsAutoFilled(false);
        setNotes('');
        fetchData();
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Submission failed. Please check inputs or duplicate URL.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An error occurred during submission.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReviewAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    setIsActionLoading(true);

    try {
      const endpoint = `/submissions/videos/${actionModal.id}/${actionModal.mode}`;
      const res = await apiRequest(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ reason: actionReason }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `Video ${actionModal.mode === 'flag' ? 'flagged' : 'revoked'} successfully.`,
        });
        setActionModal(null);
        setActionReason('');
        fetchData();
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Action failed. Please try again.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'Action failed',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const filteredVideos = videoList.filter((item) => {
    if (categoryFilter && item.category !== categoryFilter) return false;
    return true;
  });

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Facebook Video Submissions"
        description="Instant automatic approval system for broadcasting videos and social clips."
        eyebrow="Video workflow"
        icon={Video}
      >
        {isWorker ? (
          <button
            onClick={handleOpenSubmit}
            className="flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#343182] shadow-sm transition-all hover:bg-indigo-50 active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Submit Facebook Video</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-indigo-100">
            <Eye className="h-3.5 w-3.5 text-white" />
            <span>Review & Monitoring Mode</span>
          </div>
        )}
      </PageHero>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-2xl border p-4 text-xs font-semibold shadow-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-800'
              : 'border-rose-200 bg-gradient-to-r from-rose-50 to-red-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-70"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Submit Form Modal - Workers Only */}
      {isWorker && isSubmitOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] ring-1 ring-slate-200/70">
            <div className="mb-5 flex items-center justify-between border-b border-purple-100 pb-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1877F2] to-[#8B5CF6] text-white shadow-md shadow-blue-500/20">
                  <Video className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Submit Facebook Video</h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">Share a published video for instant approval.</p>
                </div>
              </div>
              <button onClick={() => setIsSubmitOpen(false)} className="rounded-xl bg-slate-100 p-2 text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-600">
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitVideo} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">Facebook Video URL</label>
                  {isExtracting && (
                    <span className="flex items-center gap-1 text-[11px] text-[#8B5CF6] font-semibold animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Auto-fetching video title & date...
                    </span>
                  )}
                  {!isExtracting && isAutoFilled && (
                    <span className="flex items-center gap-1 text-[11px] text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                      <Sparkles className="w-3 h-3" />
                      Auto-filled
                    </span>
                  )}
                </div>
                <input
                  type="url"
                  required
                  value={videoUrl}
                  onChange={(e) => handleVideoUrlChange(e.target.value)}
                  placeholder="Paste Facebook video URL e.g. https://www.facebook.com/watch/?v=123..."
                  className="w-full rounded-xl border border-purple-100 bg-[#F4F7FE] px-3 py-2.5 text-xs outline-none transition focus:border-[#8B5CF6] focus:bg-white focus:ring-4 focus:ring-purple-100"
                />
                <p className={`mt-1 text-[11px] ${metadataError ? 'text-amber-700' : 'text-slate-400'}`}>
                  {metadataError || 'Paste the video link to auto-fill Video Title and Uploaded Date & Time.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Facebook Page</label>
                <select
                  required
                  value={facebookPageId}
                  onChange={(e) => setFacebookPageId(e.target.value)}
                  className="w-full rounded-xl border border-purple-100 bg-white px-3 py-2.5 text-xs outline-none transition focus:border-[#8B5CF6] focus:ring-4 focus:ring-purple-100"
                >
                  {fbPages.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.category})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">Video Title</label>
                  {isAutoFilled && (
                    <span className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider">Auto-filled</span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setIsAutoFilled(false);
                    setMetadataError('');
                  }}
                  placeholder="Headline of the Facebook video (auto-filled from URL)"
                  className="w-full rounded-xl border border-purple-100 bg-purple-50/50 px-3 py-2.5 text-xs outline-none transition focus:border-[#8B5CF6] focus:bg-white focus:ring-4 focus:ring-purple-100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">Uploaded Date & Time</label>
                  <span className="text-[10px] text-[#8B5CF6] font-bold uppercase tracking-wider">Auto-filled</span>
                </div>
                <input
                  type="datetime-local"
                  required
                  value={uploadedAt}
                  onChange={(e) => setUploadedAt(e.target.value)}
                  className="w-full rounded-xl border border-purple-100 bg-[#F4F7FE] px-3 py-2.5 text-xs outline-none transition focus:border-[#8B5CF6] focus:bg-white focus:ring-4 focus:ring-purple-100"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Notes / Context (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any extra context or program details"
                  className="w-full rounded-xl border border-purple-100 bg-[#F4F7FE] px-3 py-2.5 text-xs outline-none transition focus:border-[#8B5CF6] focus:bg-white focus:ring-4 focus:ring-purple-100"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-[#1877F2] to-[#8B5CF6] py-3 text-xs font-bold text-white shadow-lg shadow-blue-500/20 transition-all hover:brightness-110 disabled:opacity-50"
              >
                {isSubmitting ? 'Submitting & Approving...' : 'Submit & Auto-Approve Video'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Flag / Revoke Action Modal for Admin & Manager */}
      {actionModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-[28px] border border-white bg-white p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] ring-1 ring-slate-200/70">
            <div className="mb-5 flex items-center justify-between border-b border-amber-100 pb-4">
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-2xl text-white shadow-md ${
                  actionModal.mode === 'flag'
                    ? 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/20'
                    : 'bg-gradient-to-br from-[#FB4568] to-[#D62F67] shadow-rose-500/20'
                }`}>
                  <Flag className="h-5 w-5" />
                </span>
                <h3 className="text-sm font-bold text-slate-900">
                  {actionModal.mode === 'flag' ? 'Flag Video for Investigation' : 'Revoke Video Submission'}
                </h3>
              </div>
              <button onClick={() => setActionModal(null)} className="rounded-xl bg-slate-100 p-2 text-slate-500 transition-colors hover:bg-rose-100 hover:text-rose-600">✕</button>
            </div>
            <p className="text-xs text-slate-500 mb-2 font-medium">
              Video: <span className="font-bold text-slate-800">"{actionModal.title}"</span>
            </p>
            <p className="text-xs text-slate-400 mb-4">
              {actionModal.mode === 'flag'
                ? 'Flagged video remains in active statistics pending review.'
                : 'Revoking immediately removes this video from worker productivity and targets.'}
            </p>
            <form onSubmit={handleReviewAction} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Reason (Required)</label>
                <textarea
                  rows={3}
                  required
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Explain why this video is being flagged or revoked..."
                  className="w-full rounded-xl border border-amber-100 bg-[#F4F7FE] px-3 py-2.5 text-xs outline-none transition focus:border-[#8B5CF6] focus:bg-white focus:ring-4 focus:ring-purple-100"
                />
              </div>
              <button
                type="submit"
                disabled={isActionLoading}
                className={`w-full rounded-xl py-3 text-xs font-bold text-white shadow-md transition-all hover:brightness-110 disabled:opacity-50 ${
                  actionModal.mode === 'flag'
                    ? 'bg-gradient-to-r from-amber-400 to-orange-500 shadow-amber-500/20'
                    : 'bg-gradient-to-r from-[#FB4568] to-[#D62F67] shadow-rose-500/20'
                }`}
              >
                {isActionLoading ? 'Processing...' : `Confirm ${actionModal.mode === 'flag' ? 'Flag' : 'Revocation'}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Filter and Table */}
      <div className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
        <div className="flex flex-col items-center justify-between gap-4 border-b border-purple-100 bg-gradient-to-r from-blue-50/80 via-white to-purple-50/70 p-4 md:flex-row">
          <div className="relative max-w-md w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by video title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-purple-100 bg-white py-2.5 pl-9 pr-4 text-xs outline-none transition-all focus:border-[#8B5CF6] focus:ring-4 focus:ring-purple-100"
            />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            {/* Category filter */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="cursor-pointer rounded-xl border border-purple-100 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none shadow-sm focus:border-[#8B5CF6] focus:ring-4 focus:ring-purple-100"
            >
              <option value="">All Categories</option>
              <option value="News & Media">News & Media</option>
              <option value="Breaking News">Breaking News</option>
              <option value="Talkshow & Debates">Talkshow & Debates</option>
              <option value="Special Report">Special Report</option>
              <option value="Sports Clip">Sports Clip</option>
            </select>

            {/* Status filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="cursor-pointer rounded-xl border border-purple-100 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 outline-none shadow-sm focus:border-[#8B5CF6] focus:ring-4 focus:ring-purple-100"
            >
              <option value="">All Statuses</option>
              <option value="AUTO_APPROVED">Auto Approved</option>
              <option value="FLAGGED">Flagged</option>
              <option value="REVOKED">Revoked</option>
            </select>

            <span className="whitespace-nowrap rounded-full bg-gradient-to-r from-[#1877F2] to-[#8B5CF6] px-3 py-2 text-xs font-bold text-white shadow-sm">
              {filteredVideos.length} Records
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-purple-400/30 bg-gradient-to-r from-[#343182] via-[#4B55B9] to-[#8B5CF6] text-[11px] font-bold uppercase tracking-wider text-white">
                <th className="py-3 px-4">Title & URL</th>
                <th className="py-3 px-4">Page & Category</th>
                <th className="py-3 px-4">Worker</th>
                <th className="py-3 px-4">Uploaded At</th>
                <th className="py-3 px-4">Status</th>
                {canReview && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading || filteredVideos.length === 0 ? (
                <tr>
                <td colSpan={canReview ? 6 : 5} className="p-8 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center rounded-2xl bg-gradient-to-br from-blue-50 via-white to-purple-50 p-6 text-blue-700">
                    {loading ? <Loader2 className="mb-2 h-6 w-6 animate-spin" /> : <Video className="mb-2 h-6 w-6" />}
                    <span className="text-xs font-semibold">
                      {loading ? 'Loading video submissions...' : 'No video submissions found.'}
                    </span>
                  </div>
                  </td>
                </tr>
              ) : (
                filteredVideos.map((item) => {
                let badgeClass = 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white border-transparent';
                if (item.status === 'FLAGGED') badgeClass = 'bg-gradient-to-r from-amber-400 to-orange-500 text-white border-transparent';
                if (item.status === 'REVOKED') badgeClass = 'bg-gradient-to-r from-[#FB4568] to-[#D62F67] text-white border-transparent';

                  return (
                    <tr key={item._id} className="transition-colors hover:bg-gradient-to-r hover:from-purple-50/70 hover:to-blue-50/30">
                      <td className="py-3 px-4 max-w-sm">
                        <p className="font-bold text-slate-800 line-clamp-1">{item.title}</p>
                        <a
                          href={item.videoUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-[#4E6BFF] hover:underline flex items-center gap-1 mt-0.5"
                        >
                          <span className="truncate max-w-[220px]">{item.videoUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-800 block">{item.facebookPageId?.name || 'Page'}</span>
                        <span className="text-[10px] text-slate-400 font-semibold">{item.category || 'News'}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-800">{item.workerId?.name || 'Worker'}</span>
                        <p className="text-[10px] text-slate-400">{item.workerId?.email}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-[11px]">
                        {new Date(item.uploadedAt).toLocaleString([], {
                          timeZone: 'Asia/Dhaka',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold shadow-sm ${badgeClass}`}>
                          {item.status}
                        </span>
                      </td>
                      {canReview && (
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {item.status !== 'REVOKED' && (
                              <>
                                {item.status !== 'FLAGGED' && (
                                  <button
                                    onClick={() => setActionModal({ id: item._id, mode: 'flag', title: item.title })}
                                    className="cursor-pointer rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:brightness-110"
                                    title="Flag video"
                                  >
                                    Flag
                                  </button>
                                )}
                                <button
                                  onClick={() => setActionModal({ id: item._id, mode: 'revoke', title: item.title })}
                                  className="cursor-pointer rounded-lg bg-gradient-to-r from-[#FB4568] to-[#D62F67] px-2.5 py-1.5 text-xs font-bold text-white shadow-sm transition-all hover:brightness-110"
                                  title="Revoke video"
                                >
                                  Revoke
                                </button>
                              </>
                            )}
                            {item.status === 'REVOKED' && (
                              <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[10px] font-bold text-rose-700">Revoked</span>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

