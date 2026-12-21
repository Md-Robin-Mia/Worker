'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  parseBulkFacebookPagesText,
  summarizeLocalTokenSyncReadiness,
  type IFacebookPublisherPage,
} from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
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

export function SyncPageTokensModal({
  open,
  pages,
  onClose,
  onSynced,
  onFeedback,
}: SyncPageTokensModalProps) {
  const [mode, setMode] = useState<'list' | 'bulk'>('list');
  const [tokensByPageId, setTokensByPageId] = useState<Record<string, string>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [bulkText, setBulkText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [rowResults, setRowResults] = useState<Record<string, SyncRowResult>>({});

  const summary = useMemo(() => summarizeLocalTokenSyncReadiness(pages), [pages]);

  const orderedPages = useMemo(() => {
    return [...pages].sort((a, b) => {
      const aUnsynced = a.localUploadSynced === false ? 0 : 1;
      const bUnsynced = b.localUploadSynced === false ? 0 : 1;
      if (aUnsynced !== bUnsynced) return aUnsynced - bUnsynced;
      return a.name.localeCompare(b.name);
    });
  }, [pages]);

  const bulkParsed = useMemo(() => parseBulkFacebookPagesText(bulkText), [bulkText]);

  const enteredCount = useMemo(
    () => Object.values(tokensByPageId).filter((v) => v.trim().length > 0).length,
    [tokensByPageId],
  );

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

    const payload =
      mode === 'bulk'
        ? { bulkText }
        : {
            items: orderedPages
              .map((p) => ({
                pageId: p._id,
                fbPageId: p.fbPageId,
                accessToken: (tokensByPageId[p._id] || '').trim(),
              }))
              .filter((item) => item.accessToken.length > 0),
          };

    if (mode === 'list' && payload.items && payload.items.length === 0) {
      setModalError('Paste at least one Page Access Token before saving.');
      return;
    }
    if (mode === 'bulk' && bulkParsed.pages.length === 0) {
      setModalError('Paste at least one valid line with a Page Access Token.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{
        syncedCount: number;
        failedCount: number;
        results: SyncRowResult[];
      }>('/facebook-publisher/pages/sync-tokens', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const nextMap: Record<string, SyncRowResult> = {};
      if (Array.isArray(res.data?.results)) {
        for (const r of res.data.results) {
          if (r.pageId) nextMap[r.pageId] = r;
        }
      }
      setRowResults(nextMap);

      if (res.success && (res.data?.syncedCount || 0) > 0) {
        // Clear succeeded inputs while keeping any failed ones editable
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
            message: res.message || 'All submitted Page Access Tokens verified and synced.',
          });
          setBulkText('');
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
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h3 id="fb-sync-tokens-title" className="text-base font-extrabold text-slate-950">
                Sync Page Access Tokens for Direct Upload &amp; Watermarking
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {summary.unsyncedCount > 0
                  ? `${summary.unsyncedCount} of ${summary.totalActive} active page(s) need their Access Token synced here once. Tokens are verified live with Meta and encrypted server-side.`
                  : 'All active pages are synced and ready. Paste a fresh token below anytime to rotate or renew.'}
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
          <div className="inline-flex rounded-xl border border-slate-200/90 bg-white p-0.5 text-xs font-semibold">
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
              Paste per Page ({orderedPages.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('bulk');
                setModalError(null);
              }}
              className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                mode === 'bulk'
                  ? 'bg-[#1877F2] font-bold text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulk Paste Lines
            </button>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Encrypted server-side · never exposed in browser</span>
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
          {modalError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{modalError}</span>
            </div>
          )}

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
                  const val = tokensByPageId[page._id] || '';
                  const revealed = Boolean(revealedIds[page._id]);
                  return (
                    <div
                      key={page._id}
                      className={`rounded-2xl border p-3 transition ${
                        result && !result.success
                          ? 'border-rose-300 bg-rose-50/40'
                          : result?.success || !needsSync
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
                            {result?.success || !needsSync ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Synced</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                <AlertTriangle className="h-3 w-3" />
                                <span>Needs token</span>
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
                              needsSync
                                ? 'Paste Page Access Token (EAAG...)'
                                : 'Optional: paste new token to update'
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

                      {result && !result.success && result.error && (
                        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{result.error}</span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-600">
                Paste one line per page using the same bulk format:{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800">
                  Page Name | Numeric Page ID | Page Access Token
                </code>{' '}
                (or 4-column with Page URL).
              </p>
              <textarea
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`দৈনিক সবুজ বিপ্লব | 102938475612341 | EAAG...\nAmader SomoyKal | 102938475612342 | EAAG...`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
              />
              {bulkText.trim() && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                  <span className="font-bold text-emerald-700 tabular-nums">
                    {bulkParsed.pages.length} valid token line
                    {bulkParsed.pages.length === 1 ? '' : 's'} detected
                  </span>
                  {bulkParsed.errors.length > 0 && (
                    <span className="ml-3 font-bold text-rose-700 tabular-nums">
                      · {bulkParsed.errors.length} line{bulkParsed.errors.length === 1 ? '' : 's'} invalid
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5 sm:px-6">
          <p className="text-[11px] font-medium text-slate-500 tabular-nums">
            {mode === 'list'
              ? `${enteredCount} token${enteredCount === 1 ? '' : 's'} ready to verify`
              : `${bulkParsed.pages.length} bulk row${bulkParsed.pages.length === 1 ? '' : 's'} ready`}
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
                submitting ||
                (mode === 'list' ? enteredCount === 0 : bulkParsed.pages.length === 0)
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-4 py-2 text-xs font-bold text-white shadow-xs disabled:cursor-not-allowed disabled:opacity-55"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Save &amp; Verify Tokens</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
