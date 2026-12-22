'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CATEGORIES,
  FACEBOOK_WATERMARK_POSITIONS,
  MAX_FACEBOOK_WATERMARK_LOGO_BYTES,
  getFacebookGraphErrorActionHint,
  parseBulkFacebookPagesText,
  parseWatermarkLogoDataUrl,
  summarizeLocalTokenSyncReadiness,
  type FacebookWatermarkPosition,
  type IFacebookPublisherPage,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

interface NewsWorkFbPageOption {
  _id: string;
  name: string;
  pageUrl: string;
}

interface FacebookPagesManagerProps {
  pages: IFacebookPublisherPage[];
  newsWorkFbPages: NewsWorkFbPageOption[];
  isAdminOrManager: boolean;
  isTestingAll?: boolean;
  onTestAllPages?: () => Promise<void>;
  onOpenSyncTokens?: () => void;
  onRefresh: () => Promise<void>;
  onFeedback: (feedback: { type: 'success' | 'error'; message: string } | null) => void;
}

function getInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9\u0980-\u09FF]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return 'FB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function FacebookPagesManager({
  pages,
  newsWorkFbPages,
  isAdminOrManager,
  isTestingAll = false,
  onTestAllPages,
  onOpenSyncTokens,
  onRefresh,
  onFeedback,
}: FacebookPagesManagerProps) {
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'paused' | 'connected' | 'attention'>('all');
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBulkForm, setShowBulkForm] = useState(false);
  const [editingPage, setEditingPage] = useState<IFacebookPublisherPage | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Single add / edit fields
  const [name, setName] = useState('');
  const [fbPageId, setFbPageId] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [linkedFacebookPageId, setLinkedFacebookPageId] = useState('');
  const [watermarkLogoDataUrl, setWatermarkLogoDataUrl] = useState<string | null>(null);
  const [watermarkPosition, setWatermarkPosition] =
    useState<FacebookWatermarkPosition>('top-right');
  const [watermarkScalePct, setWatermarkScalePct] = useState<number>(14);
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(92);
  const [logoError, setLogoError] = useState<string | null>(null);

  // Bulk import
  const [bulkText, setBulkText] = useState('');
  const [bulkCategory, setBulkCategory] = useState<string>(CATEGORIES[0]);

  const bulkParsed = useMemo(
    () => parseBulkFacebookPagesText(bulkText, bulkCategory),
    [bulkText, bulkCategory],
  );

  const counts = useMemo(() => {
    const active = pages.filter((p) => p.active).length;
    const paused = pages.length - active;
    const connected = pages.filter((p) => p.lastStatus === 'connected').length;
    const attention = pages.filter((p) => p.lastStatus === 'error').length;
    const syncSummary = summarizeLocalTokenSyncReadiness(pages);
    return { active, paused, connected, attention, unsynced: syncSummary.unsyncedCount };
  }, [pages]);

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pages.filter((p) => {
      if (filterTab === 'active' && !p.active) return false;
      if (filterTab === 'paused' && p.active) return false;
      if (filterTab === 'connected' && p.lastStatus !== 'connected') return false;
      if (filterTab === 'attention' && p.lastStatus !== 'error') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.fbPageId.includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [pages, filterTab, search]);

  const resetForm = () => {
    setName('');
    setFbPageId('');
    setPageUrl('');
    setAccessToken('');
    setCategory(CATEGORIES[0]);
    setLinkedFacebookPageId('');
    setWatermarkLogoDataUrl(null);
    setWatermarkPosition('top-right');
    setWatermarkScalePct(14);
    setWatermarkOpacity(92);
    setLogoError(null);
    setEditingPage(null);
    setShowAddForm(false);
  };

  useEffect(() => {
    if (!showAddForm && !showBulkForm) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        if (showAddForm) resetForm();
        if (showBulkForm) setShowBulkForm(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAddForm, showBulkForm, saving]);

  const openEdit = (page: IFacebookPublisherPage) => {
    setEditingPage(page);
    setName(page.name);
    setFbPageId(page.fbPageId);
    setPageUrl(page.pageUrl);
    setAccessToken('');
    setCategory(page.category || CATEGORIES[0]);
    setLinkedFacebookPageId(page.linkedFacebookPageId || '');
    setWatermarkLogoDataUrl(page.watermarkLogoDataUrl || null);
    setWatermarkPosition(page.watermarkPosition || 'top-right');
    setWatermarkScalePct(page.watermarkScalePct ?? 14);
    setWatermarkOpacity(page.watermarkOpacity ?? 92);
    setLogoError(null);
    setShowBulkForm(false);
    setShowAddForm(true);
  };

  const handleLogoFileChange = (file: File | null) => {
    setLogoError(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setLogoError('Please upload a PNG, JPG, or WebP logo image (PNG with transparent background works best).');
      return;
    }
    if (file.size > MAX_FACEBOOK_WATERMARK_LOGO_BYTES) {
      setLogoError('Logo image must be 512 KB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseWatermarkLogoDataUrl(result);
        setWatermarkLogoDataUrl(parsed.normalizedDataUrl);
      } catch (err: any) {
        setLogoError(err?.message || 'Invalid logo image file.');
      }
    };
    reader.onerror = () => {
      setLogoError('Could not read the selected logo file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    onFeedback(null);

    try {
      if (editingPage) {
        const body: Record<string, any> = {
          name: name.trim(),
          fbPageId: fbPageId.trim(),
          pageUrl: pageUrl.trim(),
          category,
          linkedFacebookPageId: linkedFacebookPageId || null,
          watermarkLogoDataUrl: watermarkLogoDataUrl || null,
          watermarkPosition,
          watermarkScalePct,
          watermarkOpacity,
        };
        if (accessToken.trim()) body.accessToken = accessToken.trim();

        const res = await apiRequest(
          `/facebook-publisher/pages/${encodeURIComponent(editingPage._id)}`,
          { method: 'PUT', body: JSON.stringify(body) },
        );
        if (res.success) {
          onFeedback({ type: 'success', message: res.message || 'Page updated.' });
          resetForm();
          await onRefresh();
        } else {
          onFeedback({ type: 'error', message: res.message || 'Could not update page.' });
        }
      } else {
        const res = await apiRequest('/facebook-publisher/pages', {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            fbPageId: fbPageId.trim(),
            pageUrl: pageUrl.trim(),
            accessToken: accessToken.trim(),
            category,
            linkedFacebookPageId: linkedFacebookPageId || null,
            watermarkLogoDataUrl: watermarkLogoDataUrl || null,
            watermarkPosition,
            watermarkScalePct,
            watermarkOpacity,
          }),
        });
        if (res.success) {
          onFeedback({ type: 'success', message: res.message || 'Facebook Page connected.' });
          resetForm();
          await onRefresh();
        } else {
          onFeedback({ type: 'error', message: res.message || 'Could not connect Facebook Page.' });
        }
      }
    } catch (err: any) {
      onFeedback({ type: 'error', message: err?.message || 'Unexpected error.' });
    } finally {
      setSaving(false);
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !bulkText.trim() || bulkParsed.pages.length === 0) return;
    setSaving(true);
    onFeedback(null);
    try {
      const res = await apiRequest('/facebook-publisher/pages', {
        method: 'POST',
        body: JSON.stringify({ bulkText, defaultCategory: bulkCategory }),
      });
      if (res.success) {
        onFeedback({ type: 'success', message: res.message || 'Imported Facebook Pages.' });
        setBulkText('');
        setShowBulkForm(false);
        await onRefresh();
      } else {
        onFeedback({ type: 'error', message: res.message || 'Bulk import failed.' });
      }
    } catch (err: any) {
      onFeedback({ type: 'error', message: err?.message || 'Bulk import error.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (page: IFacebookPublisherPage) => {
    setBusyId(page._id);
    try {
      const res = await apiRequest(
        `/facebook-publisher/pages/${encodeURIComponent(page._id)}`,
        { method: 'PUT', body: JSON.stringify({ active: !page.active }) },
      );
      if (res.success) {
        onFeedback({
          type: 'success',
          message: `"${page.name}" is now ${!page.active ? 'Active' : 'Paused'}.`,
        });
        await onRefresh();
      } else {
        onFeedback({ type: 'error', message: res.message || 'Could not update page status.' });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleTest = async (page: IFacebookPublisherPage) => {
    setBusyId(page._id);
    try {
      const res = await apiRequest(
        `/facebook-publisher/pages/${encodeURIComponent(page._id)}/test`,
        { method: 'POST' },
      );
      onFeedback({
        type: res.success ? 'success' : 'error',
        message: res.message || (res.success ? 'Connection verified.' : 'Connection failed.'),
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (page: IFacebookPublisherPage) => {
    setBusyId(page._id);
    try {
      const res = await apiRequest(
        `/facebook-publisher/pages/${encodeURIComponent(page._id)}/delete`,
        { method: 'POST' },
      );
      if (res.success) {
        setConfirmDeleteId(null);
        onFeedback({ type: 'success', message: res.message || `Removed "${page.name}"` });
        await onRefresh();
      } else {
        onFeedback({ type: 'error', message: res.message || 'Could not remove page.' });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-slate-200/80 bg-white/95 p-4 shadow-[0_12px_32px_-20px_rgba(30,64,175,0.16)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Facebook pages..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#1877F2] focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/90 bg-slate-100/90 p-1 text-[11px] font-semibold">
            {(
              [
                { id: 'all', label: `All (${pages.length})` },
                { id: 'active', label: `Active (${counts.active})` },
                { id: 'paused', label: `Paused (${counts.paused})` },
                { id: 'connected', label: `Connected (${counts.connected})` },
                { id: 'attention', label: `Attention (${counts.attention})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterTab(tab.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 transition whitespace-nowrap ${
                  filterTab === tab.id
                    ? 'bg-white font-bold text-[#14213D] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isAdminOrManager && (
          <div className="flex flex-wrap items-center gap-2">
            {onTestAllPages && (
              <button
                type="button"
                disabled={pages.length === 0 || isTestingAll}
                onClick={() => void onTestAllPages()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-[#1877F2] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              >
                {isTestingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1877F2]" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-[#1877F2]" />
                )}
                <span>{isTestingAll ? 'Testing Pages...' : 'Test All'}</span>
              </button>
            )}
            {onOpenSyncTokens && pages.length > 0 && (
              <button
                type="button"
                onClick={onOpenSyncTokens}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition whitespace-nowrap ${
                  counts.attention > 0
                    ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100/80'
                    : counts.unsynced > 0
                      ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100/80'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>
                  {counts.attention > 0 && counts.unsynced > 0
                    ? `Fix & Sync Tokens (${counts.attention})`
                    : counts.attention > 0
                      ? `Fix Expired Tokens (${counts.attention})`
                      : counts.unsynced > 0
                        ? `Sync Upload Tokens (${counts.unsynced})`
                        : 'Manage Page Tokens'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowBulkForm(true);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-[#1877F2] transition hover:bg-blue-100/70 whitespace-nowrap"
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Bulk Import (6 Pages)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowBulkForm(false);
                setEditingPage(null);
                setName('');
                setFbPageId('');
                setPageUrl('');
                setAccessToken('');
                setCategory(CATEGORIES[0]);
                setLinkedFacebookPageId('');
                setWatermarkLogoDataUrl(null);
                setWatermarkPosition('top-right');
                setWatermarkScalePct(14);
                setWatermarkOpacity(92);
                setLogoError(null);
                setShowAddForm(true);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Page</span>
            </button>
          </div>
        )}
      </div>

      {/* Add / Edit Page Modal */}
      {isAdminOrManager && showAddForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fb-page-modal-title"
          onClick={() => {
            if (!saving) resetForm();
          }}
        >
          <form
            onSubmit={handleSaveSingle}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[24px] border border-slate-200/90 bg-white shadow-[0_28px_70px_-24px_rgba(15,23,42,0.45)]"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 sm:px-6">
              <div>
                <h3 id="fb-page-modal-title" className="text-base font-extrabold text-slate-950">
                  {editingPage ? `Edit "${editingPage.name}"` : 'Connect Facebook Page'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tokens are encrypted server-side and verified immediately via Meta Graph API.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                aria-label="Close page modal"
                onClick={resetForm}
                className="cursor-pointer rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3.5 px-5 py-4 sm:grid-cols-2 sm:px-6">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Page Display Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. NewsWork Sports"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Numeric Meta Page ID</label>
                <input
                  type="text"
                  required
                  value={fbPageId}
                  onChange={(e) => setFbPageId(e.target.value)}
                  placeholder="e.g. 102938475612345"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">Facebook Page URL</label>
                <input
                  type="url"
                  value={pageUrl}
                  onChange={(e) => setPageUrl(e.target.value)}
                  placeholder="https://www.facebook.com/yourpage"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Page Access Token{' '}
                  {editingPage && (
                    <span className="font-normal text-slate-400">
                      (leave blank to keep current {editingPage.tokenHint})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  required={!editingPage}
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder="EAAG..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
                />
                {editingPage?.localUploadSynced === false && (
                  <p className="mt-1 text-[11px] font-semibold text-amber-700">
                    Direct MP4 upload &amp; logo watermarking is not synced here yet — paste this page&apos;s token once and click Save Changes.
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Default Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Link to NewsWork Page
                </label>
                <select
                  value={linkedFacebookPageId}
                  onChange={(e) => setLinkedFacebookPageId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
                >
                  <option value="">Auto-match by Page ID / URL / Name</option>
                  {newsWorkFbPages.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Per-Page Video Watermark Logo Configuration */}
              <div className="sm:col-span-2 rounded-2xl border border-slate-200/90 bg-slate-50/75 p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-slate-900">
                      Page Video Logo Watermark
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Upload this page&apos;s PNG/WebP logo (max 512 KB). Publishing 1 clean video will stamp each page&apos;s own logo automatically.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {watermarkLogoDataUrl && (
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-[linear-gradient(45deg,#e2e8f0_25%,transparent_25%),linear-gradient(-45deg,#e2e8f0_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#e2e8f0_75%),linear-gradient(-45deg,transparent_75%,#e2e8f0_75%)] bg-[length:8px_8px] bg-[position:0_0,0_4px,4px_-4px,-4px_0] bg-white p-1"
                        title="Uploaded page logo"
                      >
                        <img
                          src={watermarkLogoDataUrl}
                          alt="Uploaded page logo"
                          className="h-full w-full object-contain"
                        />
                      </span>
                    )}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-[11px] font-bold text-[#1877F2] hover:bg-blue-100/70">
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>{watermarkLogoDataUrl ? 'Change Logo' : 'Upload Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          handleLogoFileChange(e.target.files?.[0] || null);
                          e.currentTarget.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    {watermarkLogoDataUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setWatermarkLogoDataUrl(null);
                          setLogoError(null);
                        }}
                        className="cursor-pointer rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {logoError && (
                  <p className="text-xs font-semibold text-rose-600">{logoError}</p>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-center">
                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="fb-page-wm-pos"
                        className="mb-1 block text-[11px] font-bold text-slate-700"
                      >
                        Corner Position
                      </label>
                      <select
                        id="fb-page-wm-pos"
                        value={watermarkPosition}
                        onChange={(e) =>
                          setWatermarkPosition(e.target.value as FacebookWatermarkPosition)
                        }
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-[#1877F2]"
                      >
                        {FACEBOOK_WATERMARK_POSITIONS.map((pos) => (
                          <option key={pos} value={pos}>
                            {pos === 'top-right'
                              ? 'Top Right'
                              : pos === 'top-left'
                                ? 'Top Left'
                                : pos === 'bottom-right'
                                  ? 'Bottom Right'
                                  : 'Bottom Left'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="fb-page-wm-scale"
                          className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-700 tabular-nums"
                        >
                          <span>Logo Width</span>
                          <span>{watermarkScalePct}%</span>
                        </label>
                        <input
                          id="fb-page-wm-scale"
                          type="range"
                          min={6}
                          max={35}
                          value={watermarkScalePct}
                          onChange={(e) => setWatermarkScalePct(Number(e.target.value))}
                          className="w-full accent-[#1877F2]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="fb-page-wm-opacity"
                          className="mb-1 flex items-center justify-between text-[11px] font-bold text-slate-700 tabular-nums"
                        >
                          <span>Opacity</span>
                          <span>{watermarkOpacity}%</span>
                        </label>
                        <input
                          id="fb-page-wm-opacity"
                          type="range"
                          min={30}
                          max={100}
                          value={watermarkOpacity}
                          onChange={(e) => setWatermarkOpacity(Number(e.target.value))}
                          className="w-full accent-[#1877F2]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Mini 16:9 Live Corner Preview */}
                  <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-300 bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900 p-2.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      16:9 Corner Preview
                    </span>
                    {watermarkLogoDataUrl ? (
                      <img
                        src={watermarkLogoDataUrl}
                        alt={`${name || 'Page'} watermark preview`}
                        style={{
                          width: `${watermarkScalePct}%`,
                          opacity: watermarkOpacity / 100,
                        }}
                        className={`pointer-events-none absolute max-h-[38%] object-contain drop-shadow ${
                          watermarkPosition === 'top-left'
                            ? 'left-2.5 top-2.5'
                            : watermarkPosition === 'bottom-right'
                              ? 'bottom-2.5 right-2.5'
                              : watermarkPosition === 'bottom-left'
                                ? 'bottom-2.5 left-2.5'
                                : 'right-2.5 top-2.5'
                        }`}
                      />
                    ) : (
                      <div className="flex h-[70%] items-center justify-center text-[11px] font-medium text-slate-300">
                        No logo uploaded yet
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
              <button
                type="button"
                disabled={saving}
                onClick={resetForm}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{editingPage ? 'Save Changes' : 'Connect & Test Page'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Import Modal with live parser preview */}
      {isAdminOrManager && showBulkForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fb-bulk-import-title"
          onClick={() => {
            if (!saving) setShowBulkForm(false);
          }}
        >
          <form
            onSubmit={handleBulkImport}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-[24px] border border-slate-200/90 bg-white shadow-[0_28px_70px_-24px_rgba(15,23,42,0.45)]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6">
              <div>
                <h3 id="fb-bulk-import-title" className="text-base font-extrabold text-slate-950">
                  Bulk Import Facebook Pages
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Paste one page per line:{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800">
                    Page Name | Numeric Page ID | https://facebook.com/page | Page Access Token
                  </code>
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                aria-label="Close bulk import modal"
                onClick={() => setShowBulkForm(false)}
                className="cursor-pointer rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4 sm:px-6">
              <textarea
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`Page 1 | 102938475612341 | https://facebook.com/page1 | EAAG...\nPage 2 | 102938475612342 | https://facebook.com/page2 | EAAG...`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
              />

              {/* Live Validation Summary */}
              {bulkText.trim() && (
                <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 tabular-nums">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        {bulkParsed.pages.length} valid page{bulkParsed.pages.length === 1 ? '' : 's'} ready
                      </span>
                    </span>
                    {bulkParsed.errors.length > 0 && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-rose-700 tabular-nums">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {bulkParsed.errors.length} line{bulkParsed.errors.length === 1 ? ' needs' : 's need'} attention
                        </span>
                      </span>
                    )}
                  </div>

                  {bulkParsed.errors.length > 0 && (
                    <ul className="max-h-28 space-y-1 overflow-y-auto border-t border-slate-200/80 pt-2 text-[11px] text-rose-700">
                      {bulkParsed.errors.map((err) => (
                        <li key={`${err.lineNumber}-${err.rawLine}`}>
                          <span className="font-bold">Line {err.lineNumber}:</span> {err.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
              <select
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-[#1877F2]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    Default Category: {cat}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowBulkForm(false)}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || bulkParsed.pages.length === 0}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-4 py-2 text-xs font-bold text-white shadow-xs disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    Import &amp; Verify{bulkParsed.pages.length > 0 ? ` (${bulkParsed.pages.length})` : ''}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Pages Table */}
      {filteredPages.length === 0 ? (
        <div className="rounded-[24px] border border-slate-200/80 bg-white/95 px-6 py-14 text-center shadow-[0_16px_44px_-24px_rgba(30,64,175,0.16)]">
          <h3 className="text-base font-bold text-slate-900">
            {pages.length === 0 ? 'No Facebook Pages connected yet' : 'No pages match your filter'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            {pages.length === 0
              ? 'Click "Bulk Import (6 Pages)" or "Add Page" above to connect your Facebook Pages with encrypted Page Access Tokens.'
              : 'Try clearing your search or switching filter tabs.'}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white/95 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.16)]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                  <th className="py-3 pl-5 pr-4">Facebook Page</th>
                  <th className="py-3 pr-4">Category</th>
                  <th className="py-3 pr-4">Connection</th>
                  <th className="py-3 pr-4">Status</th>
                  {isAdminOrManager && <th className="py-3 pr-5 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPages.map((page) => {
                  const busy = busyId === page._id;
                  const confirmingDelete = confirmDeleteId === page._id;
                  return (
                    <tr key={page._id} className="hover:bg-slate-50/70">
                      <td className="py-3 pl-5 pr-4">
                        <div className="flex items-center gap-3">
                          {page.watermarkLogoDataUrl ? (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-900 p-1">
                              <img
                                src={page.watermarkLogoDataUrl}
                                alt={`${page.name} logo`}
                                className="h-full w-full object-contain"
                              />
                            </span>
                          ) : (
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-xs font-black text-white">
                              {getInitials(page.name)}
                            </span>
                          )}
                          <div className="min-w-0">
                            <a
                              href={page.pageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-bold text-slate-900 hover:text-[#1877F2]"
                            >
                              <span className="truncate">{page.name}</span>
                              <ExternalLink className="h-3 w-3 shrink-0 text-slate-400" />
                            </a>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              ID: {page.fbPageId}
                              {page.tokenHint ? ` · Token ${page.tokenHint}` : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-700">
                        {page.category}
                        {page.linkedFacebookPageName && (
                          <p className="text-[11px] text-slate-400">
                            Linked: {page.linkedFacebookPageName}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500">
                          {page.hasWatermarkLogo || page.watermarkLogoDataUrl
                            ? `Logo: ${page.watermarkPosition || 'top-right'} · ${page.watermarkScalePct ?? 14}%`
                            : 'No logo watermark'}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        {page.lastStatus === 'connected' ? (
                          <div>
                            <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Connected</span>
                            </span>
                            {typeof page.followerCount === 'number' && (
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {page.followerCount.toLocaleString()} followers
                              </p>
                            )}
                          </div>
                        ) : page.lastStatus === 'error' ? (
                          <div className="max-w-[300px] space-y-0.5">
                            <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                              <XCircle className="h-3.5 w-3.5 shrink-0" />
                              <span>Error</span>
                            </span>
                            <p
                              className="break-words text-[11px] font-medium text-rose-600"
                              title={page.lastError || 'Check token'}
                            >
                              {page.lastError || 'Check token'}
                            </p>
                            {getFacebookGraphErrorActionHint(page.lastError) && (
                              <p className="text-[11px] leading-snug text-slate-600">
                                {getFacebookGraphErrorActionHint(page.lastError)}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="font-medium text-slate-500">Not tested</span>
                        )}
                        {page.active && page.lastStatus !== 'error' && page.localUploadSynced === false && (
                          <p className="mt-0.5 text-[11px] font-semibold text-amber-700">
                            Sync token for MP4 upload
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          disabled={!isAdminOrManager || busy}
                          onClick={() => void handleToggleActive(page)}
                          className={`inline-flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                            page.active
                              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          } ${isAdminOrManager ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${page.active ? 'bg-emerald-500' : 'bg-slate-400'}`}
                          />
                          <span>{page.active ? 'Active' : 'Paused'}</span>
                        </button>
                      </td>
                      {isAdminOrManager && (
                        <td className="py-3 pr-5">
                          <div className="flex items-center justify-end gap-1.5">
                            {confirmingDelete ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDelete(page)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                                  <span>Remove</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={busy || isTestingAll}
                                  onClick={() => void handleTest(page)}
                                  aria-label={`Test connection for ${page.name}`}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-blue-50 hover:text-[#1877F2] disabled:opacity-50"
                                >
                                  {busy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <PlugZap className="h-3.5 w-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => openEdit(page)}
                                  aria-label={`Edit ${page.name}`}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmDeleteId(page._id)}
                                  aria-label={`Remove ${page.name}`}
                                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
