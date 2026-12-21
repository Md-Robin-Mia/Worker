'use client';

import React, { useEffect } from 'react';
import type { IWordPressBroadcast } from '@newswork/shared';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';

interface DeleteBroadcastModalProps {
  broadcast: IWordPressBroadcast | null;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteBroadcastModal({
  broadcast,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteBroadcastModalProps) {
  useEffect(() => {
    if (!broadcast) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDeleting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [broadcast, isDeleting, onCancel]);

  if (!broadcast) return null;

  const activeSiteResults = broadcast.results.filter(
    (r) =>
      r.wpStatus !== 'deleted' &&
      (r.publishSuccess || Boolean(r.wpPostId) || Boolean(r.publishedUrl)),
  );
  const siteCount = activeSiteResults.length;
  const submittedCount = broadcast.results.filter((r) => r.submitSuccess).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-broadcast-title"
      onClick={() => {
        if (!isDeleting) onCancel();
      }}
    >
      <div
        className="relative w-full max-w-md overflow-hidden rounded-[24px] border border-slate-200/90 bg-white shadow-[0_28px_70px_-24px_rgba(15,23,42,0.45)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-rose-100 bg-gradient-to-b from-rose-50/90 to-white px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-rose-200/80 bg-rose-100 text-rose-700">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="delete-broadcast-title"
                className="text-base font-extrabold tracking-tight text-slate-950"
              >
                Delete from all WordPress sites?
              </h2>
              <p className="mt-0.5 text-xs font-medium text-slate-600">
                Permanently removes this post from every site.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isDeleting}
            aria-label="Close delete confirmation"
            onClick={onCancel}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4 sm:px-6">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3">
            <p className="line-clamp-2 text-sm font-bold text-slate-900">
              {broadcast.title}
            </p>
            <p className="mt-1 text-xs font-medium text-slate-500 tabular-nums">
              {broadcast.category}
              <span aria-hidden="true"> · </span>
              {siteCount > 0
                ? `Will remove post from ${siteCount} WordPress site${siteCount === 1 ? '' : 's'}`
                : 'No live WordPress posts remaining (will remove History entry)'}
            </p>
          </div>

          {siteCount > 0 && (
            <p className="text-xs leading-relaxed text-slate-600">
              The published article will be permanently deleted from every connected WordPress site listed above
              {submittedCount > 0
                ? ` and ${submittedCount} matching NewsWork submission record${submittedCount === 1 ? '' : 's'} will also be removed.`
                : '.'}{' '}
              This cannot be undone.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 sm:px-6">
          <button
            type="button"
            disabled={isDeleting}
            onClick={onCancel}
            className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isDeleting}
            onClick={onConfirm}
            className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:from-rose-700 hover:to-red-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isDeleting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {siteCount > 0
                    ? `Deleting from ${siteCount} site${siteCount === 1 ? '' : 's'}...`
                    : 'Removing...'}
                </span>
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5" />
                <span>{siteCount > 0 ? 'Delete Everywhere' : 'Remove Entry'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
