'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  filterBanglaWordPressCategories,
  mergeUniqueWordPressCategories,
  normalizeWordPressCategoryKey,
  parseBulkWordPressSitesText,
  type IWordPressSite,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  ListPlus,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

function getSiteInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'WP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

interface NewspaperOption {
  _id?: string;
  id?: string;
  name: string;
  websiteUrl: string;
}

interface WordPressSitesManagerProps {
  sites: IWordPressSite[];
  newspapers: NewspaperOption[];
  isAdminOrManager: boolean;
  isSyncingCategories: boolean;
  onSyncAllCategories: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onFeedback: (feedback: { type: 'success' | 'error'; message: string } | null) => void;
}

const SAMPLE_BULK_TEMPLATE = `# Format: Site Name | https://site.com | wp_username | xxxx xxxx xxxx xxxx
Ajker Dhaka | https://ajkerdhaka.com | editor | abcd efgh ijkl mnop
Dhaka News | https://dhakanews.com | admin | qrst uvwx yzab cdef`;

export function WordPressSitesManager({
  sites,
  newspapers,
  isAdminOrManager,
  isSyncingCategories,
  onSyncAllCategories,
  onRefresh,
  onFeedback,
}: WordPressSitesManagerProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'connected' | 'error'>('all');
  const [testingSiteId, setTestingSiteId] = useState<string | null>(null);
  const [deletingSiteId, setDeletingSiteId] = useState<string | null>(null);
  const [togglingSiteId, setTogglingSiteId] = useState<string | null>(null);

  // Add/Edit Single Site Modal
  const [siteModalOpen, setSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<IWordPressSite | null>(null);
  const [siteName, setSiteName] = useState('');
  const [siteUrl, setSiteUrl] = useState('');
  const [username, setUsername] = useState('');
  const [appPassword, setAppPassword] = useState('');
  const [defaultStatus, setDefaultStatus] = useState<'publish' | 'draft'>('publish');
  const [linkedNewspaperId, setLinkedNewspaperId] = useState('');
  const [siteActive, setSiteActive] = useState(true);
  const [isSavingSite, setIsSavingSite] = useState(false);

  // Bulk Import Modal
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [isImportingBulk, setIsImportingBulk] = useState(false);

  useEffect(() => {
    if (!siteModalOpen && !bulkModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSiteModalOpen(false);
        setBulkModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [siteModalOpen, bulkModalOpen]);

  const filteredSites = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sites.filter((s) => {
      if (statusFilter === 'active' && !s.active) return false;
      if (statusFilter === 'paused' && s.active) return false;
      if (statusFilter === 'connected' && s.lastStatus !== 'connected') return false;
      if (statusFilter === 'error' && s.lastStatus !== 'error') return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.siteUrl.toLowerCase().includes(q) ||
        (s.username && s.username.toLowerCase().includes(q))
      );
    });
  }, [sites, search, statusFilter]);

  const bulkPreview = useMemo(() => parseBulkWordPressSitesText(bulkText), [bulkText]);

  const openAddModal = () => {
    setEditingSite(null);
    setSiteName('');
    setSiteUrl('');
    setUsername('');
    setAppPassword('');
    setDefaultStatus('publish');
    setLinkedNewspaperId('');
    setSiteActive(true);
    setSiteModalOpen(true);
  };

  const openEditModal = (site: IWordPressSite) => {
    setEditingSite(site);
    setSiteName(site.name);
    setSiteUrl(site.siteUrl);
    setUsername(site.username || '');
    setAppPassword('');
    setDefaultStatus(site.defaultStatus || 'publish');
    setLinkedNewspaperId(site.linkedNewspaperId || '');
    setSiteActive(site.active);
    setSiteModalOpen(true);
  };

  const handleSaveSingleSite = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);
    setIsSavingSite(true);

    try {
      const payload: Record<string, unknown> = {
        name: siteName,
        siteUrl,
        username,
        defaultStatus,
        linkedNewspaperId: linkedNewspaperId || null,
        active: siteActive,
      };

      if (!editingSite || appPassword.trim()) {
        payload.appPassword = appPassword;
      }

      const endpoint = editingSite
        ? `/wordpress/sites/${editingSite._id}`
        : '/wordpress/sites';
      const res = await apiRequest(endpoint, {
        method: editingSite ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        onFeedback({
          type: 'success',
          message:
            res.message ||
            (editingSite
              ? `Updated "${siteName}".`
              : `Connected "${siteName}".`),
        });
        setSiteModalOpen(false);
        await onRefresh();
      } else {
        onFeedback({
          type: 'error',
          message: res.message || 'Could not save WordPress website.',
        });
      }
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: err?.message || 'Unexpected error saving site',
      });
    } finally {
      setIsSavingSite(false);
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    onFeedback(null);

    if (bulkPreview.sites.length === 0) {
      onFeedback({
        type: 'error',
        message:
          bulkPreview.errors[0]?.error ||
          'Paste at least one valid site line before importing.',
      });
      return;
    }

    setIsImportingBulk(true);
    try {
      const res = await apiRequest('/wordpress/sites', {
        method: 'POST',
        body: JSON.stringify({
          sites: bulkPreview.sites.map((s) => ({
            ...s,
            active: true,
          })),
        }),
      });

      if (res.success) {
        onFeedback({
          type: 'success',
          message:
            res.message || `Imported ${bulkPreview.sites.length} WordPress sites.`,
        });
        setBulkModalOpen(false);
        setBulkText('');
        await onRefresh();
      } else {
        onFeedback({
          type: 'error',
          message: res.message || 'Bulk import failed.',
        });
      }
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: err?.message || 'Unexpected error importing WordPress sites',
      });
    } finally {
      setIsImportingBulk(false);
    }
  };

  const handleTestConnection = async (site: IWordPressSite) => {
    onFeedback(null);
    setTestingSiteId(site._id);
    try {
      const existingBefore = filterBanglaWordPressCategories(
        mergeUniqueWordPressCategories(
          [],
          sites.filter((s) => s._id !== site._id).map((s) => s.categories),
        ),
      );
      const existingKeys = new Set(existingBefore.map(normalizeWordPressCategoryKey));

      const res = await apiRequest<{
        connected?: boolean;
        categories?: string[];
        categoryCount?: number;
      }>(`/wordpress/sites/${site._id}/test`, {
        method: 'POST',
      });

      let detailMessage = res.message || (res.success ? 'Connected' : 'Failed');
      const discovered = filterBanglaWordPressCategories(
        Array.isArray(res.data?.categories) ? res.data.categories : [],
      );
      if (res.success && discovered.length > 0) {
        let addedCount = 0;
        let duplicateCount = 0;
        for (const cat of discovered) {
          const key = normalizeWordPressCategoryKey(cat);
          if (!key || existingKeys.has(key)) {
            duplicateCount += 1;
          } else {
            existingKeys.add(key);
            addedCount += 1;
          }
        }
        detailMessage = `${detailMessage} — ${addedCount} new added, ${duplicateCount} duplicate skipped`;
      }

      onFeedback({
        type: res.success ? 'success' : 'error',
        message: `${site.name}: ${detailMessage}`,
      });
      await onRefresh();
      if (res.success && discovered.length === 0 && (res.data?.categoryCount || 0) > 0) {
        await onSyncAllCategories();
      }
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: `${site.name}: ${err?.message || 'Connection check failed'}`,
      });
    } finally {
      setTestingSiteId(null);
    }
  };

  const handleToggleActive = async (site: IWordPressSite) => {
    setTogglingSiteId(site._id);
    try {
      const res = await apiRequest(`/wordpress/sites/${site._id}`, {
        method: 'PUT',
        body: JSON.stringify({ active: !site.active }),
      });
      if (res.success) {
        await onRefresh();
      } else {
        onFeedback({ type: 'error', message: res.message || 'Update failed' });
      }
    } finally {
      setTogglingSiteId(null);
    }
  };

  const handleDeleteSite = async (site: IWordPressSite) => {
    onFeedback(null);
    setDeletingSiteId(site._id);
    try {
      const res = await apiRequest(`/wordpress/sites/${site._id}`, {
        method: 'DELETE',
      });
      if (res.success) {
        onFeedback({ type: 'success', message: res.message || `Removed "${site.name}"` });
        await onRefresh();
      } else {
        onFeedback({ type: 'error', message: res.message || 'Could not remove site' });
      }
    } finally {
      setDeletingSiteId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[22px] border border-slate-200/80 bg-white/90 p-3.5 shadow-[0_12px_32px_-20px_rgba(30,64,175,0.16)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative min-w-[180px] flex-1 max-w-[230px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search connected WordPress sites"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sites..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/15"
            />
          </div>

          <div className="flex flex-wrap items-center gap-0.5 rounded-xl border border-slate-200/90 bg-slate-100/90 p-1 text-[11px] font-semibold">
            {(
              [
                { id: 'all', label: `All (${sites.length})` },
                { id: 'active', label: `Active (${sites.filter((s) => s.active).length})` },
                { id: 'paused', label: `Paused (${sites.filter((s) => !s.active).length})` },
                { id: 'connected', label: `Connected (${sites.filter((s) => s.lastStatus === 'connected').length})` },
                { id: 'error', label: `Attention (${sites.filter((s) => s.lastStatus === 'error').length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`cursor-pointer rounded-lg px-2 py-1.5 transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-[#172554] shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isAdminOrManager && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {sites.length > 0 && (
              <button
                type="button"
                disabled={isSyncingCategories}
                onClick={() => void onSyncAllCategories()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-200 hover:bg-indigo-50/40 hover:text-[#2D49D8] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${isSyncingCategories ? 'animate-spin text-[#2D49D8]' : 'text-slate-500'}`}
                />
                <span>
                  {isSyncingCategories ? 'Syncing...' : 'Sync Categories'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-200 hover:bg-indigo-50/40 hover:text-[#2D49D8] whitespace-nowrap shrink-0"
            >
              <ListPlus className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>Bulk Import</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-3.5 py-2 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(45,73,216,0.55)] transition hover:opacity-95 whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Add Site</span>
            </button>
          </div>
        )}
      </div>

      {filteredSites.length === 0 ? (
        <div className="rounded-[26px] border border-white/80 bg-white/75 px-6 py-12 text-center shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
          <h3 className="text-base font-bold text-slate-900">
            {sites.length === 0
              ? 'No WordPress websites added yet'
              : statusFilter === 'paused' && !search.trim()
                ? 'No paused websites'
                : 'No websites match your filter'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            {sites.length === 0
              ? 'Add all 17 of your WordPress portals using WordPress Application Passwords so one article publishes across every site automatically.'
              : statusFilter === 'paused' && !search.trim()
                ? 'All connected websites are currently active for publishing.'
                : 'Try changing the status filter or searching with another portal name or domain.'}
          </p>
          {sites.length === 0 && isAdminOrManager && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setBulkModalOpen(true)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
              >
                <ListPlus className="h-4 w-4 text-[#4E6BFF]" />
                <span>Paste All 17 Sites at Once</span>
              </button>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Add First Site</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white/90 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.16)] backdrop-blur-xl">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                  <th className="px-5 py-3.5">Website</th>
                  {isAdminOrManager && <th className="px-4 py-3.5">WP Account</th>}
                  <th className="px-4 py-3.5">Linked Portal</th>
                  <th className="px-4 py-3.5">Connection</th>
                  <th className="px-4 py-3.5">Publishing Status</th>
                  {isAdminOrManager && (
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSites.map((site) => (
                  <tr key={site._id} className="transition-colors hover:bg-indigo-50/30">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                            site.active
                              ? 'bg-indigo-50 text-[#2D49D8] ring-1 ring-indigo-100'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {getSiteInitials(site.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-bold text-slate-900">{site.name}</p>
                          <a
                            href={site.siteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-[#2D49D8] hover:underline"
                          >
                            <span className="truncate max-w-[220px]">{site.siteUrl}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </div>
                      </div>
                    </td>

                    {isAdminOrManager && (
                      <td className="px-4 py-3.5 text-slate-700">
                        <p className="font-semibold text-slate-800">{site.username || '—'}</p>
                        <p className="font-mono text-[11px] text-slate-400">
                          {site.passwordHint || '••••'}
                        </p>
                      </td>
                    )}

                    <td className="px-4 py-3.5 text-slate-600">
                      {site.linkedNewspaperName || 'Auto-match by domain'}
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          site.lastStatus === 'connected'
                            ? 'text-emerald-700'
                            : site.lastStatus === 'error'
                              ? 'text-rose-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {site.lastStatus === 'connected' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : site.lastStatus === 'error' ? (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>
                          {site.lastStatus === 'connected'
                            ? 'Connected'
                            : site.lastStatus === 'error'
                              ? 'Error'
                              : 'Untested'}
                        </span>
                      </span>
                      {site.lastError ? (
                        <p className="mt-0.5 max-w-[240px] truncate text-[11px] text-rose-600">
                          {site.lastError}
                        </p>
                      ) : (() => {
                        const banglaCategories = filterBanglaWordPressCategories(site.categories);
                        if (banglaCategories.length === 0) return null;
                        return (
                          <p className="mt-0.5 max-w-[250px] truncate text-[11px] text-slate-500 tabular-nums">
                            {banglaCategories.length} categories
                            <span aria-hidden="true"> · </span>
                            <span>
                              {banglaCategories.slice(0, 3).join(', ')}
                              {banglaCategories.length > 3
                                ? ` +${banglaCategories.length - 3}`
                                : ''}
                            </span>
                          </p>
                        );
                      })()}
                    </td>

                    <td className="px-4 py-3.5">
                      {isAdminOrManager ? (
                        <button
                          type="button"
                          disabled={togglingSiteId === site._id}
                          onClick={() => handleToggleActive(site)}
                          aria-label={`Toggle active status for ${site.name}`}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition whitespace-nowrap disabled:opacity-60 ${
                            site.active
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                              site.active ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                                site.active ? 'translate-x-3.5' : 'translate-x-0.5'
                              }`}
                            />
                          </span>
                          <span>{site.active ? 'Active' : 'Paused'}</span>
                        </button>
                      ) : (
                        <span className={`font-semibold ${site.active ? 'text-emerald-700' : 'text-slate-500'}`}>
                          {site.active ? 'Active' : 'Paused'}
                        </span>
                      )}
                    </td>

                    {isAdminOrManager && (
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={testingSiteId === site._id}
                            onClick={() => handleTestConnection(site)}
                            aria-label={`Test connection for ${site.name}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            {testingSiteId === site._id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Activity className="h-3.5 w-3.5 text-[#4E6BFF]" />
                            )}
                            <span>Test</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(site)}
                            aria-label={`Edit ${site.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={deletingSiteId === site._id}
                            onClick={() => handleDeleteSite(site)}
                            aria-label={`Delete ${site.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                          >
                            {deletingSiteId === site._id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Single Add / Edit Site Modal */}
      {siteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wp-site-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[24px] border border-slate-200/90 bg-white shadow-[0_32px_90px_-18px_rgba(15,23,42,0.45)]">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/90 px-6 py-4">
              <h3 id="wp-site-modal-title" className="text-base font-extrabold text-slate-950">
                {editingSite ? `Edit ${editingSite.name}` : 'Connect WordPress Website'}
              </h3>
              <button
                type="button"
                aria-label="Close site dialog"
                onClick={() => setSiteModalOpen(false)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSingleSite} className="space-y-3.5 p-6">
              <div>
                <label
                  htmlFor="wp-site-name"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  Website Name *
                </label>
                <input
                  id="wp-site-name"
                  type="text"
                  required
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  placeholder="Ajker Dhaka"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#4E6BFF]"
                />
              </div>

              <div>
                <label
                  htmlFor="wp-site-url"
                  className="mb-1 block text-xs font-semibold text-slate-700"
                >
                  WordPress Site URL *
                </label>
                <input
                  id="wp-site-url"
                  type="text"
                  required
                  value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)}
                  placeholder="https://ajkerdhaka.com"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#4E6BFF]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="wp-site-username"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    WordPress Username *
                  </label>
                  <input
                    id="wp-site-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="editor"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#4E6BFF]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="wp-site-app-password"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    {editingSite ? 'New Application Password (Optional)' : 'Application Password *'}
                  </label>
                  <input
                    id="wp-site-app-password"
                    type="password"
                    required={!editingSite}
                    value={appPassword}
                    onChange={(e) => setAppPassword(e.target.value)}
                    placeholder="xxxx xxxx xxxx xxxx"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-[#4E6BFF]"
                  />
                </div>
              </div>

              <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-5 text-slate-600">
                In WordPress Admin, open <strong>Users &rarr; Profile &rarr; Application Passwords</strong>, create a password name (e.g. &ldquo;NewsWork&rdquo;), and paste the generated password here.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="wp-default-status"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Default Post Status
                  </label>
                  <select
                    id="wp-default-status"
                    value={defaultStatus}
                    onChange={(e) => setDefaultStatus(e.target.value as 'publish' | 'draft')}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4E6BFF]"
                  >
                    <option value="publish">Publish Live</option>
                    <option value="draft">Save as Draft</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="wp-linked-newspaper"
                    className="mb-1 block text-xs font-semibold text-slate-700"
                  >
                    Linked NewsWork Portal
                  </label>
                  <select
                    id="wp-linked-newspaper"
                    value={linkedNewspaperId}
                    onChange={(e) => setLinkedNewspaperId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#4E6BFF]"
                  >
                    <option value="">Auto-detect or auto-create portal</option>
                    {newspapers.map((np, idx) => {
                      const npId = String(np._id || np.id || np.name || idx);
                      return (
                        <option key={npId} value={np._id || np.id || ''}>
                          {np.name}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <label
                htmlFor="wp-site-active"
                className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-semibold text-slate-700"
              >
                <input
                  id="wp-site-active"
                  type="checkbox"
                  checked={siteActive}
                  onChange={(e) => setSiteActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-[#4E6BFF]"
                />
                <span>Include this site in multi-site publishing</span>
              </label>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setSiteModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingSite}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white hover:bg-[#3D59E8] disabled:opacity-50"
                >
                  {isSavingSite && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>{editingSite ? 'Save Changes' : 'Connect Site'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {bulkModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wp-bulk-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[24px] border border-slate-200/90 bg-white shadow-[0_32px_90px_-18px_rgba(15,23,42,0.45)]">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/90 px-6 py-4">
              <div>
                <h3 id="wp-bulk-modal-title" className="text-base font-extrabold text-slate-950">
                  Bulk Import WordPress Websites
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Paste all 17 sites at once — one website per line.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close bulk import dialog"
                onClick={() => setBulkModalOpen(false)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleBulkImport} className="space-y-4 p-6">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="wp-bulk-textarea"
                  className="text-xs font-semibold text-slate-700"
                >
                  Format: Site Name | https://site.com | username | application-password
                </label>
                <button
                  type="button"
                  onClick={() => setBulkText(SAMPLE_BULK_TEMPLATE)}
                  className="text-xs font-semibold text-[#4E6BFF] hover:underline whitespace-nowrap"
                >
                  Load Example Format
                </button>
              </div>

              <textarea
                id="wp-bulk-textarea"
                rows={9}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={SAMPLE_BULK_TEMPLATE}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 py-2.5 font-mono text-xs leading-6 text-slate-900 outline-none focus:border-[#4E6BFF] focus:bg-white"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-slate-800 tabular-nums">
                  {bulkPreview.sites.length} valid sites ready to import
                </span>
                {bulkPreview.errors.length > 0 && (
                  <span className="font-semibold text-rose-700 tabular-nums">
                    {bulkPreview.errors.length} line(s) need attention (first: line{' '}
                    {bulkPreview.errors[0].lineNumber} &mdash; {bulkPreview.errors[0].error})
                  </span>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isImportingBulk || bulkPreview.sites.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white hover:bg-[#3D59E8] disabled:opacity-50"
                >
                  {isImportingBulk && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Import {bulkPreview.sites.length} Websites</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
