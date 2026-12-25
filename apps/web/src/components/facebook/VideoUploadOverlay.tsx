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

const AVATAR_GRADIENTS = [
  'from-[#1877F2] to-[#1D4ED8]',
  'from-[#3B5BDB] to-[#253B9A]',
  'from-[#0EA5E9] to-[#1877F2]',
  'from-[#1E293B] to-[#334155]',
  'from-[#4F46E5] to-[#2563EB]',
  'from-[#0F766E] to-[#1D4ED8]',
];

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
      subheading: `Securing Facebook upload slots for ${pageLabel}. Keep this tab open.`,
    };
  }
  if (phase === 'uploading') {
    return {
      heading: 'Uploading video broadcast',
      subheading: `Streaming original-quality video to ${pageLabel}. Keep this tab open.`,
    };
  }
  return {
    heading:
      postStatus === 'draft'
        ? `Saving draft to ${pageLabel}`
        : `Publishing to ${pageLabel}`,
    subheading: hasFileUpload
      ? 'Finalizing on Facebook and verifying live video links.'
      : 'Sending video links to Facebook and checking availability.',
  };
}

function BroadcastWaveform({ active, light = false }: { active: boolean; light?: boolean }) {
  const delays = ['0ms', '140ms', '280ms', '90ms', '220ms'];
  const heights = [10, 15, 19, 13, 9];
  return (
    <span className="inline-flex items-end gap-[2.5px]" aria-hidden="true">
      {delays.map((delay, idx) => (
        <span
          key={delay}
          className={`w-[2.5px] rounded-full ${
            light
              ? 'bg-gradient-to-t from-[#38BDF8] to-[#818CF8]'
              : 'bg-gradient-to-t from-[#1877F2] to-[#4F46E5]'
          } ${active ? 'nw-wave-bar' : 'opacity-40'}`}
          style={{
            height: `${heights[idx]}px`,
            animationDelay: delay,
          }}
        />
      ))}
    </span>
  );
}

const RING_SIZE = 136;
const RING_STROKE = 7;
const RING_RADIUS = (RING_SIZE - 22) / 2;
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
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0F172A] via-[#13203C] to-[#172554] p-4 text-xs text-white shadow-[0_18px_40px_-20px_rgba(15,23,42,0.75)] ring-1 ring-white/10"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 text-[#7DD3FC] ring-1 ring-white/15">
            {isFinalizing ? (
              <Send className="h-3.5 w-3.5" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate font-bold text-white">{copy.heading}</p>
            <p className="mt-0.5 text-[11px] font-medium text-slate-300 tabular-nums">
              {isDeterminate && progress
                ? `${formatVideoFileSize(progress.loaded)} / ${formatVideoFileSize(progress.total)}`
                : phase === 'preparing'
                  ? 'Initializing sessions...'
                  : 'Verifying live links...'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isDeterminate ? (
            <span className="text-sm font-extrabold text-white tabular-nums">
              {percent}
              <span className="ml-0.5 text-[11px] font-bold text-[#7DD3FC]">%</span>
            </span>
          ) : (
            <BroadcastWaveform active light />
          )}
          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              aria-label="Open full upload progress view"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/90 transition hover:bg-white/20"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Shimmering GPU progress rail */}
      <div className="relative mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
        {isDeterminate ? (
          <div
            className="relative h-full w-full origin-left overflow-hidden rounded-full bg-gradient-to-r from-[#38BDF8] via-[#3B82F6] to-[#34D399] transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${Math.max(0.02, percent / 100)})` }}
          >
            <span className="nw-shimmer-beam absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent" />
          </div>
        ) : (
          <div className="nw-indeterminate-bar absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-[#38BDF8] via-[#6366F1] to-[#34D399]" />
        )}
      </div>

      {progress?.statusNote ? (
        <p className="mt-2 truncate text-[11px] font-medium text-[#7DD3FC]">
          {progress.statusNote}
        </p>
      ) : isDeterminate && progress && (progress.speedBytesPerSec || progress.etaSeconds) ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-300 tabular-nums">
          {progress.speedBytesPerSec ? (
            <span>{formatUploadSpeed(progress.speedBytesPerSec)}</span>
          ) : null}
          {progress.speedBytesPerSec && progress.etaSeconds ? (
            <span aria-hidden="true" className="text-white/30">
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

  const ringPercent = phase === 'publishing' ? 100 : percent;
  const dashOffset = RING_CIRCUMFERENCE - (RING_CIRCUMFERENCE * ringPercent) / 100;
  const tipAngleDeg = (ringPercent / 100) * 360;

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
  const stepperProgressRatio =
    stages.length <= 1 ? 1 : Math.min(1, activeStageIndex / (stages.length - 1));

  const displayTitle = title.trim() || 'Untitled video broadcast';
  const visiblePages = targetPages.slice(0, 6);
  const extraPageCount = Math.max(0, targetPages.length - visiblePages.length);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      aria-label={copy.heading}
      className="nw-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#060B18]/72 p-4 backdrop-blur-md"
    >
      <div className="nw-overlay-in relative w-full max-w-[600px] overflow-hidden rounded-[28px] bg-white shadow-[0_40px_110px_-24px_rgba(6,11,24,0.8)] ring-1 ring-white/25">
        {/* Top Midnight Broadcast Studio Hero Stage */}
        <div className="relative overflow-hidden bg-gradient-to-br from-[#0B1224] via-[#111D3B] to-[#172652] px-6 pb-7 pt-5 text-white">
          {/* Specular top edge highlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#60A5FA]/60 to-transparent"
          />
          {/* Breathing radial studio spotlight */}
          <div
            aria-hidden="true"
            className="nw-aura-breathe pointer-events-none absolute -top-12 left-1/2 h-52 w-96 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.22),rgba(79,70,229,0.1)_45%,transparent_72%)]"
          />

          {/* Top Bar */}
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BroadcastWaveform active light />
              <span className="truncate text-xs font-semibold tracking-wide text-slate-200">
                NewsWork Video Broadcast
              </span>
            </div>
            <button
              type="button"
              onClick={onMinimize}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white/90 backdrop-blur-sm transition hover:bg-white/20 whitespace-nowrap shrink-0"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              <span>Hide</span>
            </button>
          </div>

          {/* Horizontal Studio Readout: Orbital Gauge + Headline Monitor */}
          <div className="relative mt-6 flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-7">
            {/* Precision Orbital Progress Gauge */}
            <div className="relative flex h-[136px] w-[136px] shrink-0 items-center justify-center">
              {/* Micro degree tick dial */}
              <svg
                className="absolute inset-0 h-full w-full opacity-35"
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                aria-hidden="true"
              >
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS + 8}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="1.5"
                  strokeDasharray="1.5 9.2"
                />
              </svg>

              {/* Progress Track & Gradient Arc */}
              <svg
                className={`h-full w-full -rotate-90 ${
                  !isDeterminate && phase !== 'publishing' ? 'nw-orbit-spin' : ''
                }`}
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="nw-studio-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="50%" stopColor="#3B82F6" />
                    <stop offset="100%" stopColor="#34D399" />
                  </linearGradient>
                </defs>
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth={RING_STROKE}
                />
                {isDeterminate || phase === 'publishing' ? (
                  <circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_RADIUS}
                    fill="none"
                    stroke="url(#nw-studio-ring-grad)"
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
                    stroke="url(#nw-studio-ring-grad)"
                    strokeWidth={RING_STROKE}
                    strokeLinecap="round"
                    strokeDasharray={`${RING_CIRCUMFERENCE * 0.28} ${RING_CIRCUMFERENCE * 0.72}`}
                  />
                )}
              </svg>

              {/* Live Luminous Endpoint Knob */}
              {isDeterminate && percent > 0 && percent < 100 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 transition-transform duration-300 ease-out"
                  style={{ transform: `rotate(${tipAngleDeg}deg)` }}
                >
                  <span className="absolute left-1/2 top-[5px] h-3 w-3 -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_3px_rgba(56,189,248,0.85)]" />
                </div>
              )}

              {/* Inner Dark Lens Readout */}
              <div className="absolute inset-[19px] flex flex-col items-center justify-center rounded-full bg-[#0C152B]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] ring-1 ring-white/10">
                {isDeterminate ? (
                  <>
                    <span className="text-[32px] font-extrabold leading-none tracking-tight text-white tabular-nums">
                      {percent}
                      <span className="ml-0.5 text-base font-bold text-[#7DD3FC]">%</span>
                    </span>
                    <span className="mt-1.5 text-[11px] font-medium text-slate-300">
                      Uploading
                    </span>
                  </>
                ) : phase === 'publishing' ? (
                  <>
                    <Send className="h-6 w-6 text-[#34D399]" />
                    <span className="mt-1.5 text-[11px] font-medium text-slate-200">
                      {postStatus === 'draft' ? 'Saving' : 'Publishing'}
                    </span>
                  </>
                ) : (
                  <>
                    <Film className="h-6 w-6 text-[#7DD3FC]" />
                    <span className="mt-1.5 text-[11px] font-medium text-slate-200">
                      Preparing
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Right Status & Video Title Monitor */}
            <div className="min-w-0 flex-1 text-center sm:text-left">
              <h2 className="text-[20px] font-extrabold leading-snug tracking-tight text-white">
                {copy.heading}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                {copy.subheading}
              </p>

              {progress?.statusNote && (
                <p className="mt-2.5 text-xs font-semibold text-[#7DD3FC]">
                  {progress.statusNote}
                </p>
              )}

              <div className="mt-3.5 border-t border-white/12 pt-3">
                <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-white/95">
                  {displayTitle}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Engineered Full-Width Shimmer Progress Seam */}
        <div className="relative h-1.5 w-full overflow-hidden bg-slate-200/80">
          {isDeterminate ? (
            <div
              className="relative h-full w-full origin-left overflow-hidden bg-gradient-to-r from-[#1877F2] via-[#38BDF8] to-[#10B981] transition-transform duration-200 ease-out"
              style={{ transform: `scaleX(${Math.max(0.02, percent / 100)})` }}
            >
              <span className="nw-shimmer-beam absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
            </div>
          ) : (
            <div className="nw-indeterminate-bar absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-[#1877F2] via-[#38BDF8] to-[#10B981]" />
          )}
        </div>

        {/* Bottom Crisp White Control Deck */}
        <div className="bg-white px-6 pb-6 pt-5">
          {/* Connected Pipeline Stepper */}
          <div className="relative">
            <div
              aria-hidden="true"
              className={`absolute top-[11px] h-[2px] rounded-full bg-slate-200 ${
                hasFileUpload ? 'left-[16.67%] right-[16.67%]' : 'left-[25%] right-[25%]'
              }`}
            >
              <div
                className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#10B981] to-[#1877F2] transition-transform duration-300 ease-out"
                style={{ transform: `scaleX(${stepperProgressRatio})` }}
              />
            </div>

            <div
              className={`relative grid gap-2 ${
                hasFileUpload ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              {stages.map((stage, idx) => {
                const isDone = idx < activeStageIndex;
                const isActive = idx === activeStageIndex;
                return (
                  <div key={stage.id} className="flex flex-col items-center gap-1.5">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ring-4 ring-white transition-colors ${
                        isDone
                          ? 'bg-emerald-600 text-white'
                          : isActive
                            ? 'bg-[#1877F2] text-white shadow-[0_0_0_4px_rgba(24,119,242,0.16)]'
                            : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {isDone ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                    </span>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        isDone
                          ? 'text-emerald-700'
                          : isActive
                            ? 'text-[#14213D]'
                            : 'text-slate-400'
                      }`}
                    >
                      {stage.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Clean Borderless Tonal Metrics Strip */}
          {hasFileUpload && progress && (
            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-[#F4F7FC] px-3 py-3 text-center">
                <p className="text-[11px] font-medium text-slate-500">Transferred</p>
                <p className="mt-1 text-sm font-extrabold text-[#14213D] tabular-nums">
                  {formatVideoFileSize(progress.loaded)}
                  <span className="ml-1 text-[11px] font-medium text-slate-400">
                    / {formatVideoFileSize(progress.total)}
                  </span>
                </p>
              </div>
              <div className="rounded-2xl bg-[#F4F7FC] px-3 py-3 text-center">
                <p className="text-[11px] font-medium text-slate-500">Speed</p>
                <p className="mt-1 text-sm font-extrabold text-[#14213D] tabular-nums">
                  {phase === 'uploading' && progress.speedBytesPerSec
                    ? formatUploadSpeed(progress.speedBytesPerSec)
                    : phase === 'publishing'
                      ? 'Uploaded'
                      : 'Starting'}
                </p>
              </div>
              <div className="rounded-2xl bg-[#F4F7FC] px-3 py-3 text-center">
                <p className="text-[11px] font-medium text-slate-500">Time left</p>
                <p className="mt-1 text-sm font-extrabold text-[#14213D] tabular-nums">
                  {phase === 'uploading' && progress.speedBytesPerSec
                    ? formatUploadEta(
                        Math.max(0, progress.total - progress.loaded),
                        progress.speedBytesPerSec,
                      )
                        .replace(/^~/, '')
                        .replace(/\s+left$/, '')
                    : phase === 'publishing'
                      ? 'Finishing'
                      : 'Calculating'}
                </p>
              </div>
            </div>
          )}

          {/* Balanced Target Facebook Pages Grid */}
          {targetPages.length > 0 && (
            <div className="mt-5">
              <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                <span>
                  Target Facebook pages
                  <span aria-hidden="true"> · </span>
                  <span className="text-slate-700 tabular-nums">{targetPages.length}</span>
                </span>
                {extraPageCount > 0 && (
                  <span className="tabular-nums">+{extraPageCount} more</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {visiblePages.map((page, index) => {
                  const gradient = AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length];
                  return (
                    <div
                      key={page._id}
                      className="flex min-w-0 items-center gap-2 rounded-xl bg-slate-50/95 px-2.5 py-2 ring-1 ring-inset ring-slate-200/75"
                    >
                      {page.watermarkLogoDataUrl ? (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-900 p-0.5">
                          <img
                            src={page.watermarkLogoDataUrl}
                            alt={`${page.name} logo`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-contain"
                          />
                        </span>
                      ) : (
                        <span
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${gradient} text-[10px] font-extrabold text-white`}
                        >
                          {getPageInitials(page.name)}
                        </span>
                      )}
                      <span className="truncate text-[11.5px] font-semibold text-slate-800">
                        {page.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
