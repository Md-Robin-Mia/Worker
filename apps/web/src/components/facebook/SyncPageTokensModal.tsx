'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  getFacebookGraphErrorActionHint,
  summarizeLocalTokenSyncReadiness,
  type IFacebookPublisherPage,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';

interface SyncPageTokensModalProps {
  open: boolean;
  pages: IFacebookPublisherPage[];
  onClose: () => void;
  onSynced: () => Promise<void>;
  onFeedback: (feedback: { type: 'success' | 'error'; message: string } | null) => void;
}

interface SyncRowResult {
  pageId: string;
  pageName: string;
  fbPageId: string;
  success: boolean;
  error?: string;
}

type TokenApiResponse = {
  success: boolean;
  message?: string;
  data?: {
    syncedCount: number;
    failedCount: number;
    results: SyncRowResult[];
  };
};

async function postFacebookTokenRoute(
  subPath: 'exchange-permanent-tokens' | 'sync-tokens',
  payload: Record<string, unknown>,
): Promise<TokenApiResponse> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const res = await fetch(`/api/facebook-publisher/pages/${subPath}`, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });

    const shouldFallback =
      res.status === 404 ||
      res.status === 405 ||
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504;

    if (!shouldFallback) {
      const json = (await res.json().catch(() => null)) as TokenApiResponse | null;
      if (json && typeof json === 'object') {
        return json;
      }
      return {
        success: false,
        message: `Token request failed with status ${res.status}.`,
      };
    }
  } catch {
    // Fall through to configured API base URL (Render)
  }

  return apiRequest<TokenApiResponse['data']>(`/facebook-publisher/pages/${subPath}`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function SyncPageTokensModal({
  open,
  pages,
  onClose,
  onSynced,
  onFeedback,
}: SyncPageTokensModalProps) {
  const [mode, setMode] = useState<'list' | 'permanent'>('list');
  const [tokensByPageId, setTokensByPageId] = useState<Record<string, string>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [appId, setAppId] = useState('');
  const [appSecret, setAppSecret] = useState('');
  const [showAppSecret, setShowAppSecret] = useState(false);
  const [userAccessToken, setUserAccessToken] = useState('');
  const [showUserToken, setShowUserToken] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [rowResults, setRowResults] = useState<Record<string, SyncRowResult>>({});

  const summary = useMemo(() => summarizeLocalTokenSyncReadiness(pages), [pages]);

  const orderedPages = useMemo(() => {
    const rank = (p: IFacebookPublisherPage) => {
      if (p.lastStatus === 'error') return 0;
      if (p.localUploadSynced === false) return 1;
      return 2;
    };
    return [...pages].sort((a, b) => {
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });
  }, [pages]);

  const enteredCount = useMemo(
    () => Object.values(tokensByPageId).filter((v) => v.trim().length > 0).length,
    [tokensByPageId],
  );

  const canSubmitPermanent =
    appId.trim().length >= 5 &&
    appSecret.trim().length >= 8 &&
    userAccessToken.trim().length >= 10;

  useEffect(() => {
    if (!open) return;
    setModalError(null);
    setRowResults({});
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setModalError(null);

    if (mode === 'permanent') {
      if (!canSubmitPermanent) {
        setModalError('Enter your Meta App ID, App Secret, and User Access Token first.');
        return;
      }

      setSubmitting(true);
      try {
        const res = await postFacebookTokenRoute('exchange-permanent-tokens', {
          appId: appId.trim(),
          appSecret: appSecret.trim(),
          userAccessToken: userAccessToken.trim(),
        });

        const nextMap: Record<string, SyncRowResult> = {};
        if (Array.isArray(res.data?.results)) {
          for (const r of res.data.results) {
            if (r.pageId) nextMap[r.pageId] = r;
          }
        }
        setRowResults(nextMap);

        if (res.success && (res.data?.syncedCount || 0) > 0) {
          setAppSecret('');
          setUserAccessToken('');
          await onSynced();

          if ((res.data?.failedCount || 0) === 0) {
            onFeedback({
              type: 'success',
              message:
                res.message ||
                'Permanent never-expiring Page Access Tokens activated across connected pages.',
            });
            onClose();
          } else {
            setModalError(res.message || 'Some pages could not be updated automatically.');
          }
        } else {
          setModalError(res.message || 'Could not exchange token with Meta Graph API.');
        }
      } catch (err: any) {
        setModalError(err?.message || 'Permanent token exchange failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const payload = {
      items: orderedPages
        .map((p) => ({
          pageId: p._id,
          fbPageId: p.fbPageId,
          accessToken: (tokensByPageId[p._id] || '').trim(),
        }))
        .filter((item) => item.accessToken.length > 0),
    };

    if (payload.items.length === 0) {
      setModalError('Paste a fresh token for at least one page before saving.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await postFacebookTokenRoute('sync-tokens', payload);

      const nextMap: Record<string, SyncRowResult> = {};
      if (Array.isArray(res.data?.results)) {
        for (const r of res.data.results) {
          if (r.pageId) nextMap[r.pageId] = r;
        }
      }
      setRowResults(nextMap);

      if (res.success && (res.data?.syncedCount || 0) > 0) {
        setTokensByPageId((prev) => {
          const updated = { ...prev };
          for (const [id, result] of Object.entries(nextMap)) {
            if (result.success) delete updated[id];
          }
          return updated;
        });

        await onSynced();

        if ((res.data?.failedCount || 0) === 0) {
          onFeedback({
            type: 'success',
            message: res.message || 'Submitted Page Access Tokens verified and synced.',
          });
          onClose();
        } else {
          setModalError(
            res.message ||
              'Some tokens were synced, while highlighted rows need a valid token.',
          );
        }
      } else {
        setModalError(res.message || 'Could not verify the submitted Page Access Tokens.');
      }
    } catch (err: any) {
      setModalError(err?.message || 'Failed to sync Page Access Tokens.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fb-sync-tokens-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_28px_70px_-24px_rgba(15,23,42,0.45)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                summary.errorCount > 0
                  ? 'bg-rose-100 text-rose-700'
                  : summary.unsyncedCount > 0
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h3 id="fb-sync-tokens-title" className="text-base font-extrabold text-slate-950">
                Manage Page Access Tokens &amp; Permanent Fix
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {summary.unsyncedCount > 0 && summary.errorCount > 0
                  ? `${summary.errorCount} page(s) have Meta token/access errors and need local sync. Save Permanent / System User Tokens once below — this fixes the errors and enables direct MP4 upload & logo watermarking in one step.`
                  : summary.unsyncedCount > 0
                    ? `${summary.unsyncedCount} page(s) need initial sync for direct MP4 upload & logo watermarking. Leave green Connected rows untouched.`
                    : summary.errorCount > 0
                      ? `${summary.errorCount} page(s) reported Meta token or access errors (code 190/200). Fix only the red rows below — working green rows do not need re-entering.`
                      : 'All active pages are connected & synced. No action needed unless rotating a token.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            aria-label="Close token sync modal"
            onClick={onClose}
            className="cursor-pointer rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5 sm:px-6">
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200/90 bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('list');
                setModalError(null);
              }}
              className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                mode === 'list'
                  ? 'bg-[#1877F2] font-bold text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Replace Expired / Per Page ({orderedPages.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('permanent');
                setModalError(null);
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-3 py-1.5 transition ${
                mode === 'permanent'
                  ? 'bg-[#1877F2] font-bold text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>Auto-Get Permanent Tokens</span>
            </button>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Encrypted server-side</span>
          </span>
        </div>

        {modalError && (
          <div
            role="alert"
            className="mx-5 mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 sm:mx-6"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span className="break-words">{modalError}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 sm:px-6">

          {mode === 'list' ? (
            orderedPages.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No Facebook Pages connected yet. Add or bulk-import your pages first.
              </p>
            ) : (
              <div className="space-y-2.5">
                {orderedPages.map((page) => {
                  const needsSync = page.localUploadSynced === false;
                  const result = rowResults[page._id];
                  const isErrorRow =
                    (result && !result.success) ||
                    (!result?.success && page.lastStatus === 'error');
                  const isHealthyRow =
                    result?.success || (!needsSync && page.lastStatus !== 'error');
                  const val = tokensByPageId[page._id] || '';
                  const revealed = Boolean(revealedIds[page._id]);

                  return (
                    <div
                      key={page._id}
                      className={`rounded-2xl border p-3 transition ${
                        isErrorRow
                          ? 'border-rose-300 bg-rose-50/45'
                          : isHealthyRow
                            ? 'border-emerald-200/90 bg-emerald-50/35'
                            : 'border-amber-200/90 bg-amber-50/45'
                      }`}
                    >
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-xs font-extrabold text-slate-900">
                              {page.name}
                            </p>
                            {isErrorRow ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                <XCircle className="h-3 w-3" />
                                <span>Token Expired / Error</span>
                              </span>
                            ) : isHealthyRow ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Connected &amp; Synced</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                <AlertTriangle className="h-3 w-3" />
                                <span>Needs sync</span>
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                            Page ID: {page.fbPageId}
                            {page.tokenHint ? ` · Current hint: ${page.tokenHint}` : ''}
                          </p>
                        </div>

                        <div className="relative w-full sm:w-80">
                          <input
                            type={revealed ? 'text' : 'password'}
                            aria-label={`Page Access Token for ${page.name}`}
                            value={val}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setTokensByPageId((prev) => ({ ...prev, [page._id]: nextVal }));
                              if (rowResults[page._id]) {
                                setRowResults((prev) => {
                                  const copy = { ...prev };
                                  delete copy[page._id];
                                  return copy;
                                });
                              }
                            }}
                            placeholder={
                              isErrorRow || needsSync
                                ? 'Paste fresh Page Access Token (EAAG...)'
                                : 'Already working — leave blank to keep'
                            }
                            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-3 pr-9 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 outline-none focus:border-[#1877F2] focus:ring-2 focus:ring-[#1877F2]/15"
                          />
                          <button
                            type="button"
                            aria-label={revealed ? `Hide token for ${page.name}` : `Show token for ${page.name}`}
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [page._id]: !prev[page._id] }))
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
                          >
                            {revealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {result && !result.success && result.error ? (
                        <div className="mt-2 space-y-0.5 text-[11px]">
                          <p className="flex items-start gap-1.5 font-semibold text-rose-700">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{result.error}</span>
                          </p>
                          {getFacebookGraphErrorActionHint(result.error) && (
                            <p className="pl-5 text-slate-600">
                              {getFacebookGraphErrorActionHint(result.error)}
                            </p>
                          )}
                        </div>
                      ) : !result?.success && page.lastStatus === 'error' && page.lastError ? (
                        <div className="mt-2 space-y-0.5 text-[11px]">
                          <p className="flex items-start gap-1.5 font-semibold text-rose-700">
                            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{page.lastError}</span>
                          </p>
                          {getFacebookGraphErrorActionHint(page.lastError) && (
                            <p className="pl-5 text-slate-600">
                              {getFacebookGraphErrorActionHint(page.lastError)}
                            </p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-blue-200/90 bg-blue-50/70 p-3.5 text-xs text-slate-700 space-y-1.5">
                <p className="flex items-center gap-1.5 font-extrabold text-slate-900">
                  <Info className="h-4 w-4 shrink-0 text-[#1877F2]" />
                  <span>Why &ldquo;code 190 / logged out&rdquo; happens &amp; how to fix permanently</span>
                </p>
                <p className="leading-relaxed">
                  Short-lived Page Tokens expire in ~2 hours, or get revoked instantly if your Facebook account logs out. Convert a User Token into <strong>Never-Expiring Permanent Page Tokens</strong> below (your App Secret is never saved), or generate a <strong>System User Token</strong> in Meta Business Manager (survives even if you log out of Facebook).
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="fb-perm-app-id" className="mb-1 block text-xs font-bold text-slate-700">
                    Meta App ID
                  </label>
                  <input
                    id="fb-perm-app-id"
                    type="text"
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                    placeholder="e.g. 123456789012345"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:font-sans outline-none focus:border-[#1877F2] focus:bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="fb-perm-app-secret" className="mb-1 block text-xs font-bold text-slate-700">
                    Meta App Secret <span className="font-normal text-slate-400">(used once, never saved)</span>
                  </label>
                  <div className="relative">
                    <input
                      id="fb-perm-app-secret"
                      type={showAppSecret ? 'text' : 'password'}
                      value={appSecret}
                      onChange={(e) => setAppSecret(e.target.value)}
                      placeholder="Paste App Secret from Meta App Settings"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 font-mono text-xs text-slate-900 placeholder:font-sans outline-none focus:border-[#1877F2] focus:bg-white"
                    />
                    <button
                      type="button"
                      aria-label={showAppSecret ? 'Hide App Secret' : 'Show App Secret'}
                      onClick={() => setShowAppSecret((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
                    >
                      {showAppSecret ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="fb-perm-user-token" className="mb-1 block text-xs font-bold text-slate-700">
                  User Access Token <span className="font-normal text-slate-500">(from Graph API Explorer with pages_show_list &amp; pages_manage_posts)</span>
                </label>
                <div className="relative">
                  <input
                    id="fb-perm-user-token"
                    type={showUserToken ? 'text' : 'password'}
                    value={userAccessToken}
                    onChange={(e) => setUserAccessToken(e.target.value)}
                    placeholder="EAAG..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-3 pr-9 font-mono text-xs text-slate-900 placeholder:font-sans outline-none focus:border-[#1877F2] focus:bg-white"
                  />
                  <button
                    type="button"
                    aria-label={showUserToken ? 'Hide User Access Token' : 'Show User Access Token'}
                    onClick={() => setShowUserToken((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-slate-700"
                  >
                    {showUserToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {!canSubmitPermanent && (
                <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] font-semibold text-amber-900">
                  Fill all 3 fields above to enable the button:{' '}
                  {[
                    appId.trim().length < 5 ? 'Meta App ID (5+ chars)' : null,
                    appSecret.trim().length < 8 ? 'Meta App Secret (8+ chars)' : null,
                    userAccessToken.trim().length < 10 ? 'User Access Token (10+ chars)' : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              )}

              <p className="text-[11px] text-slate-500">
                Tip: If your 6 pages belong to 2 different Facebook accounts, run this once while logged in as Account A (updates its pages), then run once for Account B (updates the rest — existing healthy pages stay untouched).
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5 sm:px-6">
          <p className="text-[11px] font-medium text-slate-500 tabular-nums">
            {mode === 'list'
              ? `${enteredCount} token${enteredCount === 1 ? '' : 's'} ready to verify`
              : 'Fetches & activates never-expiring tokens for all matched pages'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting || (mode === 'list' ? enteredCount === 0 : !canSubmitPermanent)
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-4 py-2 text-xs font-bold text-white shadow-xs disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                {submitting
                  ? mode === 'permanent'
                    ? 'Generating & Syncing...'
                    : 'Verifying & Saving...'
                  : mode === 'permanent'
                    ? 'Generate & Sync Permanent Tokens'
                    : 'Save & Verify Tokens'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
