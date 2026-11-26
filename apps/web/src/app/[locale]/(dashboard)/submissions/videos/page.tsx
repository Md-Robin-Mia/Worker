'use client';

import React, { useState, useEffect } from 'react';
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
  const [facebookPageId, setFacebookPageId] = useState('');
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [category, setCategory] = useState('News & Media');
  const [uploadedAt, setUploadedAt] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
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

  const handleOpenSubmit = () => {
    setIsSubmitOpen(true);
    setTitle('');
    setVideoUrl('');
    setIsAutoFilled(false);
    setUploadedAt(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  };

  const fetchVideoMetadata = async (targetUrl: string) => {
    if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) return;
    setIsExtracting(true);
    try {
      const res = await apiRequest(`/submissions/metadata?url=${encodeURIComponent(targetUrl)}`);
      if (res.success && res.data) {
        if (res.data.title) {
          setTitle(res.data.title);
          setIsAutoFilled(true);
        }
        if (res.data.uploadedAt) {
          setUploadedAt(res.data.uploadedAt);
        }
      }
    } catch (err) {
      console.error('Video metadata error:', err);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSubmitVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setIsSubmitting(true);

    try {
      const selectedPage = fbPages.find((p) => p._id === facebookPageId);
      const res = await apiRequest('/submissions/videos', {
        method: 'POST',
        body: JSON.stringify({
          facebookPageId,
          title,
          videoUrl,
          category: selectedPage?.category || category || 'News & Media',
          uploadedAt: new Date(uploadedAt).toISOString(),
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
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Facebook Video Submissions</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Instant Automatic Approval system for broadcasting videos and social clips.
          </p>
        </div>

        {isWorker ? (
          <button
            onClick={handleOpenSubmit}
            className="self-start sm:self-auto px-4 py-2.5 bg-[#8B5CF6] hover:bg-[#7747E5] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm cursor-pointer transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Submit Facebook Video</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold rounded-xl">
            <Eye className="w-3.5 h-3.5 text-[#8B5CF6]" />
            <span>Review & Monitoring Mode</span>
          </div>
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

      {/* Submit Form Modal - Workers Only */}
      {isWorker && isSubmitOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-800 text-base">Submit Facebook Video</h3>
              <button onClick={() => setIsSubmitOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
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
                  onChange={(e) => {
                    const val = e.target.value;
                    setVideoUrl(val);
                    if (val.startsWith('http://') || val.startsWith('https://')) {
                      fetchVideoMetadata(val);
                    }
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted && (pasted.startsWith('http://') || pasted.startsWith('https://'))) {
                      fetchVideoMetadata(pasted.trim());
                    }
                  }}
                  placeholder="Paste Facebook video URL e.g. https://www.facebook.com/watch/?v=123..."
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6]"
                />
                <p className="text-[11px] text-slate-400 mt-1">Paste the video link to auto-fill Video Title and Uploaded Date & Time.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Facebook Page</label>
                <select
                  required
                  value={facebookPageId}
                  onChange={(e) => setFacebookPageId(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6] bg-white"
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
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Headline of the Facebook video (auto-filled from URL)"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6] bg-slate-50/50"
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
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Notes / Context (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any extra context or program details"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 bg-[#8B5CF6] text-white font-bold rounded-xl text-xs hover:bg-[#7747E5] shadow-md transition-all disabled:opacity-50 cursor-pointer"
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
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-800 text-sm">
                {actionModal.mode === 'flag' ? 'Flag Video for Investigation' : 'Revoke Video Submission'}
              </h3>
              <button onClick={() => setActionModal(null)} className="text-slate-400 hover:text-slate-600">✕</button>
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
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <button
                type="submit"
                disabled={isActionLoading}
                className={`w-full py-2.5 text-white font-bold rounded-xl text-xs transition-all disabled:opacity-50 ${
                  actionModal.mode === 'flag'
                    ? 'bg-[#F59E0B] hover:bg-[#D97706]'
                    : 'bg-[#EF4444] hover:bg-[#DC2626]'
                }`}
              >
                {isActionLoading ? 'Processing...' : `Confirm ${actionModal.mode === 'flag' ? 'Flag' : 'Revocation'}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Filter and Table */}
      <div className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="relative max-w-md w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by video title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-[#F4F7FE] rounded-xl text-xs outline-none border border-transparent focus:border-[#8B5CF6] focus:bg-white transition-all"
            />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto">
            {/* Category filter */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 bg-[#F4F7FE] border border-[#E5E9F2] rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer"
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
              className="px-3 py-2 bg-[#F4F7FE] border border-[#E5E9F2] rounded-xl text-xs font-semibold text-slate-700 outline-none cursor-pointer"
            >
              <option value="">All Statuses</option>
              <option value="AUTO_APPROVED">Auto Approved</option>
              <option value="FLAGGED">Flagged</option>
              <option value="REVOKED">Revoked</option>
            </select>

            <span className="text-xs font-bold text-slate-500 whitespace-nowrap">
              {filteredVideos.length} Records
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-600 uppercase font-bold border-b border-slate-200 text-[11px] tracking-wider">
                <th className="py-3 px-4">Title & URL</th>
                <th className="py-3 px-4">Page & Category</th>
                <th className="py-3 px-4">Worker</th>
                <th className="py-3 px-4">Uploaded At</th>
                <th className="py-3 px-4">Status</th>
                {canReview && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredVideos.length === 0 ? (
                <tr>
                  <td colSpan={canReview ? 6 : 5} className="py-8 text-center text-slate-400 font-medium">
                    No video submissions found.
                  </td>
                </tr>
              ) : (
                filteredVideos.map((item) => {
                  let badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                  if (item.status === 'FLAGGED') badgeClass = 'bg-amber-50 text-amber-700 border-amber-200';
                  if (item.status === 'REVOKED') badgeClass = 'bg-red-50 text-red-700 border-red-200';

                  return (
                    <tr key={item._id} className="hover:bg-slate-50/60 transition-colors">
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
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeClass}`}>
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
                                    className="px-2.5 py-1 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                                    title="Flag video"
                                  >
                                    Flag
                                  </button>
                                )}
                                <button
                                  onClick={() => setActionModal({ id: item._id, mode: 'revoke', title: item.title })}
                                  className="px-2.5 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                                  title="Revoke video"
                                >
                                  Revoke
                                </button>
                              </>
                            )}
                            {item.status === 'REVOKED' && (
                              <span className="text-[10px] font-bold text-red-500">Revoked</span>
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

