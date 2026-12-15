'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  mergeUniqueWordPressCategories,
  normalizeWordPressCategoryKey,
  parseBulkWordPressSitesText,
  type IWordPressSite,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import {
  Activity,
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'connected' | 'error'>('all');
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
      const existingBefore = mergeUniqueWordPressCategories(
        [],
        sites.filter((s) => s._id !== site._id).map((s) => s.categories),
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
      const discovered = Array.isArray(res.data?.categories) ? res.data.categories : [];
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search connected WordPress sites"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by site name or domain..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-[#4E6BFF]"
            />
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 text-[11px] font-semibold">
            {(
              [
                { id: 'all', label: `All (${sites.length})` },
                { id: 'active', label: `Active (${sites.filter((s) => s.active).length})` },
                { id: 'connected', label: `Connected (${sites.filter((s) => s.lastStatus === 'connected').length})` },
                { id: 'error', label: `Attention (${sites.filter((s) => s.lastStatus === 'error').length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`cursor-pointer rounded-lg px-2.5 py-1.5 transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {isAdminOrManager && (
          <div className="flex flex-wrap items-center gap-2.5">
            {sites.length > 0 && (
              <button
                type="button"
                disabled={isSyncingCategories}
                onClick={() => void onSyncAllCategories()}
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-4 w-4 shrink-0 text-[#4E6BFF] ${isSyncingCategories ? 'animate-spin' : ''}`}
                />
                <span>
                  {isSyncingCategories ? 'Syncing Categories...' : 'Sync All Categories'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ListPlus className="h-4 w-4 shrink-0 text-[#4E6BFF]" />
              <span>Bulk Import Sites</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#3D59E8] whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Add WordPress Site</span>
            </button>
          </div>
        )}
      </div>

      {filteredSites.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
          <h3 className="text-base font-bold text-slate-900">
            {sites.length === 0
              ? 'No WordPress websites added yet'
              : 'No websites match your search'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
            {sites.length === 0
              ? 'Add all 17 of your WordPress portals using WordPress Application Passwords so one article publishes across every site automatically.'
              : 'Try searching with another portal name or domain.'}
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
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white hover:bg-[#3D59E8] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" />
                <span>Add First Site</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Website</th>
                  {isAdminOrManager && <th className="px-4 py-3 font-semibold">WP Account</th>}
                  <th className="px-4 py-3 font-semibold">Linked Portal</th>
                  <th className="px-4 py-3 font-semibold">Connection</th>
                  <th className="px-4 py-3 font-semibold">Active</th>
                  {isAdminOrManager && (
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSites.map((site) => (
                  <tr key={site._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-900">{site.name}</p>
                      <a
                        href={site.siteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#4E6BFF] hover:underline"
                      >
                        <span>{site.siteUrl}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </td>

                    {isAdminOrManager && (
                      <td className="px-4 py-3 text-slate-700">
                        <p className="font-medium">{site.username || '—'}</p>
                        <p className="font-mono text-[11px] text-slate-400">
                          {site.passwordHint || '••••'}
                        </p>
                      </td>
                    )}

                    <td className="px-4 py-3 text-slate-600">
                      {site.linkedNewspaperName || 'Auto-match by domain'}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={`font-semibold ${
                          site.lastStatus === 'connected'
                            ? 'text-emerald-700'
                            : site.lastStatus === 'error'
                              ? 'text-rose-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {site.lastStatus === 'connected'
                          ? 'Connected'
                          : site.lastStatus === 'error'
                            ? 'Error'
                            : 'Untested'}
                      </span>
                      {site.lastError ? (
                        <p className="mt-0.5 max-w-[240px] truncate text-[11px] text-rose-600">
                          {site.lastError}
                        </p>
                      ) : Array.isArray(site.categories) && site.categories.length > 0 ? (
                        <p className="mt-0.5 max-w-[250px] truncate text-[11px] text-slate-500 tabular-nums">
                          {site.categories.length} categories
                          <span aria-hidden="true"> · </span>
                          <span>
                            {site.categories.slice(0, 3).join(', ')}
                            {site.categories.length > 3
                              ? ` +${site.categories.length - 3}`
                              : ''}
                          </span>
                        </p>
                      ) : null}
                    </td>

                    <td className="px-4 py-3">
                      {isAdminOrManager ? (
                        <button
                          type="button"
                          disabled={togglingSiteId === site._id}
                          onClick={() => handleToggleActive(site)}
                          aria-label={`Toggle active status for ${site.name}`}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap ${
                            site.active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {site.active ? 'Active' : 'Paused'}
                        </button>
                      ) : (
                        <span className="font-medium text-slate-700">
                          {site.active ? 'Active' : 'Paused'}
                        </span>
                      )}
                    </td>

                    {isAdminOrManager && (
                      <td className="px-4 py-3 text-right">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 id="wp-site-modal-title" className="text-base font-bold text-slate-900">
                {editingSite ? `Edit ${editingSite.name}` : 'Connect WordPress Website'}
              </h3>
              <button
                type="button"
                aria-label="Close site dialog"
                onClick={() => setSiteModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSingleSite} className="mt-4 space-y-3.5">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 id="wp-bulk-modal-title" className="text-base font-bold text-slate-900">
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
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleBulkImport} className="mt-4 space-y-4">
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
