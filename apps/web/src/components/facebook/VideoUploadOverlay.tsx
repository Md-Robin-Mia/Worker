'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatVideoFileSize, type IFacebookPublisherPage } from '@newswork/shared';
import { formatUploadEta, formatUploadSpeed } from '@/lib/fb-upload-speed';
import { Check, Film, Maximize2, Minimize2, Send, UploadCloud } from 'lucide-react';

export type VideoUploadPhase = 'preparing' | 'uploading' | 'publishing';

export interface VideoUploadProgressState {
  loaded: number;
  total: number;
  percent: number;
  speedBytesPerSec?: number;
  etaSeconds?: number;
  dedupSavedBytes?: number;
  phase?: VideoUploadPhase;
  statusNote?: string;
}

interface VideoUploadOverlayProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  title: string;
  targetPages: IFacebookPublisherPage[];
  progress: VideoUploadProgressState | null;
  hasFileUpload: boolean;
  postStatus: 'publish' | 'draft';
}

interface VideoUploadInlineCardProps {
  progress: VideoUploadProgressState | null;
  targetCount: number;
  hasFileUpload: boolean;
  postStatus: 'publish' | 'draft';
  onExpand?: () => void;
}

function getPageInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9\u0980-\u09FF]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return 'FB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function resolvePhase(
  progress: VideoUploadProgressState | null,
  hasFileUpload: boolean,
): VideoUploadPhase {
  if (progress?.phase) return progress.phase;
  if (!hasFileUpload) return 'publishing';
  if (!progress) return 'preparing';
  return progress.percent >= 100 ? 'publishing' : 'uploading';
}

function getPhaseCopy(
  phase: VideoUploadPhase,
  targetCount: number,
  postStatus: 'publish' | 'draft',
  hasFileUpload: boolean,
) {
  const pageLabel = `${targetCount} page${targetCount === 1 ? '' : 's'}`;
  if (phase === 'preparing') {
    return {
      heading: 'Preparing upload session',
      subheading: `Connecting securely to Facebook for ${pageLabel}. Keep this tab open.`,
    };
  }
  if (phase === 'uploading') {
    return {
      heading: 'Uploading video broadcast',
      subheading: `Streaming high-quality video bytes to ${pageLabel}. Keep this tab open until finished.`,
    };
  }
  return {
    heading:
      postStatus === 'draft'
        ? `Saving draft to ${pageLabel}`
        : `Publishing to ${pageLabel}`,
    subheading: hasFileUpload
      ? 'Finalizing on Facebook and verifying live video links.'
      : 'Sending video links to Facebook and verifying availability.',
  };
}

function BroadcastWaveform({ active }: { active: boolean }) {
  const delays = ['0ms', '140ms', '280ms', '90ms', '220ms'];
  const heights = [12, 18, 22, 16, 11];
  return (
    <span className="inline-flex items-end gap-[3px]" aria-hidden="true">
      {delays.map((delay, idx) => (
        <span
          key={delay}
          className={`w-[3px] rounded-full bg-gradient-to-t from-[#1877F2] to-[#6366F1] ${
            active ? 'nw-wave-bar' : 'opacity-40'
          }`}
          style={{
            height: `${heights[idx]}px`,
            animationDelay: delay,
          }}
        />
      ))}
    </span>
  );
}

const RING_SIZE = 152;
const RING_STROKE = 7;
const RING_RADIUS = (RING_SIZE - RING_STROKE * 2) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function VideoUploadInlineCard({
  progress,
  targetCount,
  hasFileUpload,
  postStatus,
  onExpand,
}: VideoUploadInlineCardProps) {
  const phase = resolvePhase(progress, hasFileUpload);
  const percent = progress ? Math.max(0, Math.min(100, progress.percent)) : 0;
  const isDeterminate = hasFileUpload && phase === 'uploading';
  const isFinalizing = phase === 'publishing';
  const copy = getPhaseCopy(phase, targetCount, postStatus, hasFileUpload);

  return (
    <div
      aria-live="polite"
      className="relative overflow-hidden rounded-2xl border border-blue-200/90 bg-gradient-to-br from-[#F4F8FF] via-white to-[#EEF2FF] p-3.5 text-xs shadow-[0_12px_32px_-20px_rgba(24,119,242,0.55)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-white shadow-sm">
            {isFinalizing ? (
              <Send className="h-3.5 w-3.5" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate font-extrabold text-[#14213D]">{copy.heading}</p>
            <p className="mt-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
              {isDeterminate && progress
                ? `${formatVideoFileSize(progress.loaded)} of ${formatVideoFileSize(progress.total)}`
                : phase === 'preparing'
                  ? 'Initializing upload sessions...'
                  : 'Verifying live video links...'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isDeterminate ? (
            <span className="text-sm font-extrabold text-[#1877F2] tabular-nums">{percent}%</span>
          ) : (
            <BroadcastWaveform active />
          )}
          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              aria-label="Open full upload progress view"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-blue-200/90 bg-white text-[#1877F2] transition hover:bg-blue-50"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Shimmering GPU progress rail */}
      <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-blue-100/90">
        {isDeterminate ? (
          <div
            className="relative h-full w-full origin-left overflow-hidden rounded-full bg-gradient-to-r from-[#1877F2] via-[#3B82F6] to-[#4E6BFF] transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${Math.max(0.02, percent / 100)})` }}
          >
            <span className="nw-shimmer-beam absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent" />
          </div>
        ) : (
          <div className="nw-indeterminate-bar absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-[#1877F2] via-[#4E6BFF] to-[#10B981]" />
        )}
      </div>

      {progress?.statusNote ? (
        <p className="mt-2 truncate text-[11px] font-medium text-[#1877F2]">
          {progress.statusNote}
        </p>
      ) : isDeterminate && progress && (progress.speedBytesPerSec || progress.etaSeconds) ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-600 tabular-nums">
          {progress.speedBytesPerSec ? (
            <span>{formatUploadSpeed(progress.speedBytesPerSec)}</span>
          ) : null}
          {progress.speedBytesPerSec && progress.etaSeconds ? (
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
          ) : null}
          {progress.etaSeconds ? (
            <span>
              {formatUploadEta(
                Math.max(0, progress.total - progress.loaded),
                progress.speedBytesPerSec || 0,
              )}
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

export function VideoUploadOverlay({
  open,
  minimized,
  onMinimize,
  title,
  targetPages,
  progress,
  hasFileUpload,
  postStatus,
}: VideoUploadOverlayProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !open || minimized) return null;

  const phase = resolvePhase(progress, hasFileUpload);
  const percent = progress ? Math.max(0, Math.min(100, progress.percent)) : 0;
  const isDeterminate = hasFileUpload && phase === 'uploading';
  const copy = getPhaseCopy(phase, targetPages.length, postStatus, hasFileUpload);

  const dashOffset =
    RING_CIRCUMFERENCE - (RING_CIRCUMFERENCE * (phase === 'publishing' ? 100 : percent)) / 100;

  const stages: Array<{ id: VideoUploadPhase; label: string }> = hasFileUpload
    ? [
        { id: 'preparing', label: 'Prepare' },
        { id: 'uploading', label: 'Upload' },
        { id: 'publishing', label: postStatus === 'draft' ? 'Save draft' : 'Publish' },
      ]
    : [
        { id: 'preparing', label: 'Validate' },
        { id: 'publishing', label: postStatus === 'draft' ? 'Save draft' : 'Publish' },
      ];

  const activeStageIndex = Math.max(
    0,
    stages.findIndex((s) => s.id === phase),
  );

  const displayTitle = title.trim() || 'Untitled video broadcast';
  const visiblePages = targetPages.slice(0, 6);
  const extraPageCount = Math.max(0, targetPages.length - visiblePages.length);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      aria-label={copy.heading}
      className="nw-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#091124]/68 p-4 backdrop-blur-md"
    >
      <div className="nw-overlay-in relative w-full max-w-[540px] overflow-hidden rounded-[28px] border border-white/25 bg-white/95 shadow-[0_32px_90px_-24px_rgba(9,17,36,0.7)] backdrop-blur-xl">
        {/* Top subtle reflective highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#4E6BFF]/55 to-transparent"
        />

        {/* Ambient radial sheen behind ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 left-1/2 h-56 w-80 -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(24,119,242,0.16),transparent_70%)]"
        />

        {/* Header Row */}
        <div className="relative flex items-center justify-between gap-3 px-6 pt-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 min-w-0">
            <BroadcastWaveform active />
            <span className="truncate">NewsWork Video Broadcast</span>
          </div>
          <button
            type="button"
            onClick={onMinimize}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/90 px-3 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 whitespace-nowrap shrink-0"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            <span>Hide</span>
          </button>
        </div>

        {/* Center Orbital Gauge */}
        <div className="relative flex flex-col items-center px-6 pb-6 pt-5 text-center">
          <div className="relative flex h-[152px] w-[152px] items-center justify-center">
            {/* Subtle outer orbital arc */}
            <svg
              className="nw-orbit-spin-reverse absolute inset-0 h-full w-full opacity-45"
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              aria-hidden="true"
            >
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS + 5}
                fill="none"
                stroke="#4E6BFF"
                strokeWidth="1.25"
                strokeDasharray="24 72 12 96"
                strokeLinecap="round"
              />
            </svg>

            {/* Primary SVG Progress Ring */}
            <svg
              className={`h-full w-full -rotate-90 ${
                !isDeterminate && phase !== 'publishing' ? 'nw-orbit-spin' : ''
              }`}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="nw-upload-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#1877F2" />
                  <stop offset="55%" stopColor="#4E6BFF" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke="#E2E8F0"
                strokeWidth={RING_STROKE}
              />
              {isDeterminate || phase === 'publishing' ? (
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="url(#nw-upload-ring-grad)"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
              ) : (
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="url(#nw-upload-ring-grad)"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${RING_CIRCUMFERENCE * 0.28} ${RING_CIRCUMFERENCE * 0.72}`}
                />
              )}
            </svg>

            {/* Soft spinning sweep halo while finalizing */}
            {phase === 'publishing' && (
              <svg
                className="nw-orbit-spin absolute inset-0 h-full w-full"
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                aria-hidden="true"
              >
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(255,255,255,0.75)"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray="28 380"
                />
              </svg>
            )}

            {/* Center Readout */}
            <div className="absolute inset-[18px] flex flex-col items-center justify-center rounded-full bg-white/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_10px_28px_-14px_rgba(20,33,61,0.3)]">
              {isDeterminate ? (
                <>
                  <span className="text-[34px] font-extrabold leading-none tracking-tight text-[#14213D] tabular-nums">
                    {percent}
                    <span className="ml-0.5 text-lg font-bold text-[#1877F2]">%</span>
                  </span>
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-500">
                    Uploading
                  </span>
                </>
              ) : phase === 'publishing' ? (
                <>
                  <Send className="h-7 w-7 text-[#1877F2]" />
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-600">
                    {postStatus === 'draft' ? 'Saving' : 'Publishing'}
                  </span>
                </>
              ) : (
                <>
                  <Film className="h-7 w-7 text-[#1877F2]" />
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-600">
                    Preparing
                  </span>
                </>
              )}
            </div>
          </div>

          <h2 className="mt-5 text-lg font-extrabold tracking-tight text-[#14213D]">
            {copy.heading}
          </h2>
          <p className="mt-1 max-w-[38ch] text-xs leading-relaxed text-slate-600">
            {copy.subheading}
          </p>
          <p className="mt-2 max-w-full truncate text-xs font-semibold text-slate-900">
            {displayTitle}
          </p>

          {/* Linear Shimmer Progress Rail */}
          <div className="relative mt-5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/80">
            {isDeterminate ? (
              <div
                className="relative h-full w-full origin-left overflow-hidden rounded-full bg-gradient-to-r from-[#1877F2] via-[#3B82F6] to-[#4E6BFF] transition-transform duration-200 ease-out"
                style={{ transform: `scaleX(${Math.max(0.02, percent / 100)})` }}
              >
                <span className="nw-shimmer-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
              </div>
            ) : (
              <div className="nw-indeterminate-bar absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-[#1877F2] via-[#4E6BFF] to-[#10B981]" />
            )}
          </div>

          {progress?.statusNote && (
            <p className="mt-2.5 text-[11px] font-semibold text-[#1877F2]">
              {progress.statusNote}
            </p>
          )}

          {/* Real 3-Stage Stepper */}
          <div
            className={`mt-5 grid w-full gap-2 border-t border-slate-100 pt-4 ${
              hasFileUpload ? 'grid-cols-3' : 'grid-cols-2'
            }`}
          >
            {stages.map((stage, idx) => {
              const isDone = idx < activeStageIndex;
              const isActive = idx === activeStageIndex;
              return (
                <div
                  key={stage.id}
                  className={`flex items-center justify-center gap-1.5 text-xs font-semibold ${
                    isDone
                      ? 'text-emerald-700'
                      : isActive
                        ? 'text-[#1877F2]'
                        : 'text-slate-400'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums ${
                      isDone
                        ? 'bg-emerald-600 text-white'
                        : isActive
                          ? 'bg-[#1877F2] text-white'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {isDone ? <Check className="h-3 w-3" /> : idx + 1}
                  </span>
                  <span className="whitespace-nowrap">{stage.label}</span>
                </div>
              );
            })}
          </div>

          {/* Tabular Live Metrics Row */}
          {hasFileUpload && progress && (
            <div className="mt-4 grid w-full grid-cols-3 divide-x divide-slate-200/80 border-t border-slate-100 pt-4 text-center">
              <div className="px-2">
                <p className="text-[11px] font-medium text-slate-500">Transferred</p>
                <p className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                  {formatVideoFileSize(progress.loaded)}
                  <span className="font-medium text-slate-400">
                    {' '}
                    / {formatVideoFileSize(progress.total)}
                  </span>
                </p>
              </div>
              <div className="px-2">
                <p className="text-[11px] font-medium text-slate-500">Speed</p>
                <p className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                  {phase === 'uploading' && progress.speedBytesPerSec
                    ? formatUploadSpeed(progress.speedBytesPerSec)
                    : phase === 'publishing'
                      ? 'Uploaded'
                      : 'Starting'}
                </p>
              </div>
              <div className="px-2">
                <p className="text-[11px] font-medium text-slate-500">Time left</p>
                <p className="mt-0.5 text-xs font-extrabold text-slate-900 tabular-nums">
                  {phase === 'uploading' && progress.speedBytesPerSec
                    ? formatUploadEta(
                        Math.max(0, progress.total - progress.loaded),
                        progress.speedBytesPerSec,
                      ).replace(/^~/, '').replace(/\s+left$/, '')
                    : phase === 'publishing'
                      ? 'Finishing'
                      : 'Calculating'}
                </p>
              </div>
            </div>
          )}

          {/* Target Facebook Pages Strip */}
          {targetPages.length > 0 && (
            <div className="mt-4 w-full border-t border-slate-100 pt-4 text-left">
              <p className="mb-2.5 text-[11px] font-semibold text-slate-500 tabular-nums">
                Target Facebook pages ({targetPages.length})
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {visiblePages.map((page) => (
                  <div
                    key={page._id}
                    className="inline-flex max-w-[160px] items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50/90 px-2 py-1 text-[11px] font-semibold text-slate-800"
                  >
                    {page.watermarkLogoDataUrl ? (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded bg-slate-900 p-0.5">
                        <img
                          src={page.watermarkLogoDataUrl}
                          alt={`${page.name} logo`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-contain"
                        />
                      </span>
                    ) : (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-[9px] font-black text-white">
                        {getPageInitials(page.name)}
                      </span>
                    )}
                    <span className="truncate">{page.name}</span>
                  </div>
                ))}
                {extraPageCount > 0 && (
                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                    +{extraPageCount} more
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
