'use client';

import React, { useMemo, useState } from 'react';
import {
  CATEGORIES,
  type IFacebookPublisherPage,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import {
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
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
  onRefresh,
  onFeedback,
}: FacebookPagesManagerProps) {
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'paused' | 'connected' | 'attention'>('all');
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showBulkForm, setShowBulkForm] = useState(false);
  const [editingPage, setEditingPage] = useState<IFacebookPublisherPage | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Single add / edit fields
  const [name, setName] = useState('');
  const [fbPageId, setFbPageId] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [linkedFacebookPageId, setLinkedFacebookPageId] = useState('');

  // Bulk import
  const [bulkText, setBulkText] = useState('');
  const [bulkCategory, setBulkCategory] = useState<string>(CATEGORIES[0]);

  const counts = useMemo(() => {
    const active = pages.filter((p) => p.active).length;
    const paused = pages.length - active;
    const connected = pages.filter((p) => p.lastStatus === 'connected').length;
    const attention = pages.filter((p) => p.lastStatus === 'error').length;
    return { active, paused, connected, attention };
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
    setEditingPage(null);
    setShowAddForm(false);
  };

  const openEdit = (page: IFacebookPublisherPage) => {
    setEditingPage(page);
    setName(page.name);
    setFbPageId(page.fbPageId);
    setPageUrl(page.pageUrl);
    setAccessToken('');
    setCategory(page.category || CATEGORIES[0]);
    setLinkedFacebookPageId(page.linkedFacebookPageId || '');
    setShowBulkForm(false);
    setShowAddForm(true);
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
    if (saving || !bulkText.trim()) return;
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
        `/facebook-publisher/pages/${encodeURIComponent(page._id)}`,
        { method: 'DELETE' },
      );
      if (res.success) {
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
            <button
              type="button"
              onClick={() => {
                setShowAddForm(false);
                setEditingPage(null);
                setShowBulkForm((v) => !v);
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
                setShowAddForm((v) => !v);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Page</span>
            </button>
          </div>
        )}
      </div>

      {/* Add / Edit Form */}
      {isAdminOrManager && showAddForm && (
        <form
          onSubmit={handleSaveSingle}
          className="space-y-4 rounded-[22px] border border-blue-200/80 bg-white p-5 shadow-[0_14px_38px_-22px_rgba(24,119,242,0.22)]"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-950">
              {editingPage ? `Edit "${editingPage.name}"` : 'Connect Facebook Page'}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
            <div>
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
              />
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
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Link to NewsWork Facebook Page (for auto-submit count)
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
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{editingPage ? 'Save Changes' : 'Connect & Test Page'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Bulk Import Form */}
      {isAdminOrManager && showBulkForm && (
        <form
          onSubmit={handleBulkImport}
          className="space-y-3 rounded-[22px] border border-blue-200/80 bg-white p-5 shadow-[0_14px_38px_-22px_rgba(24,119,242,0.22)]"
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-extrabold text-slate-950">
                Bulk Import Facebook Pages
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Paste one page per line:{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800">
                  Page Name | Numeric Page ID | https://facebook.com/page | Page Access Token
                </code>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowBulkForm(false)}
              className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <textarea
            rows={6}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`Page 1 | 102938475612341 | https://facebook.com/page1 | EAAG...\nPage 2 | 102938475612342 | https://facebook.com/page2 | EAAG...`}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800"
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
                onClick={() => setShowBulkForm(false)}
                className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !bulkText.trim()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Import &amp; Verify Pages</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Setup Hint */}
      <details className="rounded-2xl border border-slate-200/80 bg-white/85 px-4 py-3 text-xs text-slate-600">
        <summary className="cursor-pointer font-bold text-slate-900">
          How to get Page ID &amp; Page Access Token for your 6 Facebook Pages
        </summary>
        <p className="mt-2 leading-relaxed">
          Open Meta for Developers (Graph API Explorer) or Business Suite → create/select an App with{' '}
          <strong>pages_show_list</strong>, <strong>pages_read_engagement</strong>, and{' '}
          <strong>pages_manage_posts</strong> permissions → generate a long-lived Page Access Token for each of your 6 pages. Tokens are stored encrypted on the server and never exposed in the browser.
        </p>
      </details>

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
                  return (
                    <tr key={page._id} className="hover:bg-slate-50/70">
                      <td className="py-3 pl-5 pr-4">
                        <div className="flex items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-xs font-black text-white">
                            {getInitials(page.name)}
                          </span>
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
                          <div>
                            <span className="inline-flex items-center gap-1 font-bold text-rose-700">
                              <XCircle className="h-3.5 w-3.5" />
                              <span>Error</span>
                            </span>
                            <p className="max-w-[220px] truncate text-[11px] text-rose-600">
                              {page.lastError || 'Check token'}
                            </p>
                          </div>
                        ) : (
                          <span className="font-medium text-slate-500">Not tested</span>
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
                            <button
                              type="button"
                              disabled={busy}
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
                              onClick={() => void handleDelete(page)}
                              aria-label={`Remove ${page.name}`}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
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
