'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  FileText,
  Plus,
  ExternalLink,
  CheckCircle,
  AlertCircle,
  Clock,
  Search,
  CheckSquare,
  ShieldAlert,
  Eye,
  Flag,
  Ban,
  X,
  Filter,
  Sparkles,
  Loader2,
} from 'lucide-react';

export default function AllNewsPage() {
  const { user } = useAuth();
  const isWorker = user?.role === 'WORKER';
  const canReview = user?.role === 'SUPER_ADMIN' || user?.role === 'MANAGER';

  const [newsList, setNewsList] = useState<any[]>([]);
  const [newspapers, setNewspapers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Submit News form state
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isAutoFilled, setIsAutoFilled] = useState(false);
  const [newspaperId, setNewspaperId] = useState('');
  const [title, setTitle] = useState('');
  const [newsUrl, setNewsUrl] = useState('');
  const [category, setCategory] = useState('National');
  const [publishedAt, setPublishedAt] = useState(() => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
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

      const [nRes, npRes] = await Promise.all([
        apiRequest(`/submissions/news${query}`),
        apiRequest('/newspapers?activeOnly=true'),
      ]);

      if (nRes.success && nRes.data) {
        setNewsList(nRes.data.items || []);
      }
      if (npRes.success) {
        setNewspapers(npRes.data || []);
        if (npRes.data?.length > 0 && !newspaperId) {
          setNewspaperId(npRes.data[0]._id);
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
    setNewsUrl('');
    setIsAutoFilled(false);
    setPublishedAt(new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  };

  const fetchMetadata = async (targetUrl: string) => {
    if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) return;
    setIsExtracting(true);
    try {
      const res = await apiRequest(`/submissions/metadata?url=${encodeURIComponent(targetUrl)}`);
      if (res.success && res.data) {
        if (res.data.title) {
          setTitle(res.data.title);
          setIsAutoFilled(true);
        }
        if (res.data.publishedAt) {
          setPublishedAt(res.data.publishedAt);
        }
        // Auto-match newspaper portal if websiteUrl matches
        try {
          const parsed = new URL(targetUrl);
          const matched = newspapers.find((np) => {
            if (!np.websiteUrl) return false;
            const npHost = (np.websiteUrl.startsWith('http') ? new URL(np.websiteUrl).hostname : np.websiteUrl).toLowerCase().replace(/^www\./, '');
            return parsed.hostname.toLowerCase().includes(npHost);
          });
          if (matched) {
            setNewspaperId(matched._id);
          }
        } catch {
          // Ignore URL parsing errors
        }
      }
    } catch (err) {
      console.error('Metadata auto-fill error:', err);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSubmitNews = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setIsSubmitting(true);

    try {
      const res = await apiRequest('/submissions/news', {
        method: 'POST',
        body: JSON.stringify({
          newspaperId,
          title,
          newsUrl,
          category,
          publishedAt: new Date(publishedAt).toISOString(),
          notes,
        }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'News submitted and INSTANTLY AUTO-APPROVED! Daily target progress has been updated.',
        });
        setIsSubmitOpen(false);
        setTitle('');
        setNewsUrl('');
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
        message: err.message || 'An unexpected error occurred.',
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
      const endpoint = `/submissions/news/${actionModal.id}/${actionModal.mode}`;
      const res = await apiRequest(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ reason: actionReason }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: `Submission ${actionModal.mode === 'flag' ? 'flagged' : 'revoked'} successfully.`,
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

  const filteredNews = newsList.filter((item) => {
    if (categoryFilter && item.category !== categoryFilter) return false;
    return true;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">News Submissions</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Instant Automatic Approval system — all valid submissions are immediately counted.
          </p>
        </div>

        {isWorker ? (
          <button
            onClick={handleOpenSubmit}
            className="self-start sm:self-auto px-4 py-2.5 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm cursor-pointer transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>Submit News Article</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold rounded-xl">
            <Eye className="w-3.5 h-3.5 text-[#4E6BFF]" />
            <span>Review & Monitoring Mode</span>
          </div>
        )}
      </div>

      {/* Alert banner about Instant Approval */}
      <div className="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-2xl flex items-center gap-3 text-xs text-blue-900 font-medium shadow-sm">
        <CheckCircle className="w-5 h-5 text-[#4E6BFF] shrink-0" />
        <div>
          <strong className="font-bold">Instant Automatic Approval is Active:</strong> There is no manual waiting queue.
          When submitted, records are marked as <span className="underline font-bold">AUTO_APPROVED</span> and immediately
          reflect on worker productivity and targets.
        </div>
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
              <h3 className="font-bold text-slate-800 text-base">Submit News Article</h3>
              <button onClick={() => setIsSubmitOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitNews} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">News Article URL</label>
                  {isExtracting && (
                    <span className="flex items-center gap-1 text-[11px] text-[#4E6BFF] font-semibold animate-pulse">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Auto-fetching title & date...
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
                  value={newsUrl}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewsUrl(val);
                    if (val.startsWith('http://') || val.startsWith('https://')) {
                      fetchMetadata(val);
                    }
                  }}
                  onPaste={(e) => {
                    const pasted = e.clipboardData.getData('text');
                    if (pasted && (pasted.startsWith('http://') || pasted.startsWith('https://'))) {
                      fetchMetadata(pasted.trim());
                    }
                  }}
                  placeholder="Paste article URL e.g. https://www.prothomalo.com/bangladesh/..."
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF]"
                />
                <p className="text-[11px] text-slate-400 mt-1">Paste the link to automatically extract Headline and Published Date & Time.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Newspaper Portal</label>
                <select
                  required
                  value={newspaperId}
                  onChange={(e) => setNewspaperId(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF] bg-white"
                >
                  {newspapers.map((np) => (
                    <option key={np._id} value={np._id}>
                      {np.name} ({np.websiteUrl})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700 uppercase">News Article Title</label>
                  {isAutoFilled && (
                    <span className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider">Auto-filled</span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Headline of the published news article (auto-filled from URL)"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF] bg-slate-50/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF] bg-white"
                  >
                    <option value="National">National</option>
                    <option value="Politics">Politics</option>
                    <option value="Economy & Business">Economy & Business</option>
                    <option value="International">International</option>
                    <option value="Sports">Sports</option>
                    <option value="Entertainment">Entertainment</option>
                    <option value="Technology">Technology</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 uppercase">Published Date & Time</label>
                    <span className="text-[10px] text-[#4E6BFF] font-bold uppercase tracking-wider">Auto-filled</span>
                  </div>
                  <input
                    type="datetime-local"
                    required
                    value={publishedAt}
                    onChange={(e) => setPublishedAt(e.target.value)}
                    className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Notes / Context (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any additional notes or byline details"
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 bg-[#4E6BFF] text-white font-bold rounded-xl text-xs hover:bg-[#3D5AF1] shadow-md transition-all disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Submitting & Approving...' : 'Submit & Instant Auto-Approve'}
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
                {actionModal.mode === 'flag' ? 'Flag News for Investigation' : 'Revoke News Submission'}
              </h3>
              <button onClick={() => setActionModal(null)} className="text-slate-400 hover:text-slate-600">✕</button>
            </div>
            <p className="text-xs text-slate-500 mb-2 font-medium">
              Article: <span className="font-bold text-slate-800">"{actionModal.title}"</span>
            </p>
            <p className="text-xs text-slate-400 mb-4">
              {actionModal.mode === 'flag'
                ? 'Flagged news remains in active statistics pending review.'
                : 'Revoking immediately removes this news from worker productivity and targets.'}
            </p>
            <form onSubmit={handleReviewAction} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Reason (Required)</label>
                <textarea
                  rows={3}
                  required
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                  placeholder="Explain why this article is being flagged or revoked..."
                  className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF]"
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

      {/* Filter and Table Card */}
      <div className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="relative max-w-md w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by news title..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-[#F4F7FE] rounded-xl text-xs outline-none border border-transparent focus:border-[#4E6BFF] focus:bg-white transition-all"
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
              <option value="National">National</option>
              <option value="Politics">Politics</option>
              <option value="Economy & Business">Economy & Business</option>
              <option value="International">International</option>
              <option value="Sports">Sports</option>
              <option value="Entertainment">Entertainment</option>
              <option value="Technology">Technology</option>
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
              {filteredNews.length} Records
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 text-slate-600 uppercase font-bold border-b border-slate-200 text-[11px] tracking-wider">
                <th className="py-3 px-4">Headline & Link</th>
                <th className="py-3 px-4">Portal & Category</th>
                <th className="py-3 px-4">Worker</th>
                <th className="py-3 px-4">Published At</th>
                <th className="py-3 px-4">Status</th>
                {canReview && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredNews.length === 0 ? (
                <tr>
                  <td colSpan={canReview ? 6 : 5} className="py-8 text-center text-slate-400 font-medium">
                    No news submissions found.
                  </td>
                </tr>
              ) : (
                filteredNews.map((item) => {
                  let badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
                  if (item.status === 'FLAGGED') badgeClass = 'bg-amber-50 text-amber-700 border-amber-200';
                  if (item.status === 'REVOKED') badgeClass = 'bg-red-50 text-red-700 border-red-200';

                  return (
                    <tr key={item._id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4 max-w-sm">
                        <p className="font-bold text-slate-800 line-clamp-1">{item.title}</p>
                        <a
                          href={item.newsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-[#4E6BFF] hover:underline flex items-center gap-1 mt-0.5"
                        >
                          <span className="truncate max-w-[220px]">{item.newsUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-800 block">{item.newspaperId?.name || 'Newspaper'}</span>
                        <span className="text-[10px] text-slate-400 font-semibold">{item.category || 'General'}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-800">{item.workerId?.name || 'Worker'}</span>
                        <p className="text-[10px] text-slate-400">{item.workerId?.email}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-500 text-[11px]">
                        {new Date(item.publishedAt).toLocaleString([], {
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
                                    title="Flag submission"
                                  >
                                    Flag
                                  </button>
                                )}
                                <button
                                  onClick={() => setActionModal({ id: item._id, mode: 'revoke', title: item.title })}
                                  className="px-2.5 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                                  title="Revoke submission"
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

