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

function getPhaseHeading(
  phase: VideoUploadPhase,
  targetCount: number,
  postStatus: 'publish' | 'draft',
): string {
  const pageLabel = `${targetCount} page${targetCount === 1 ? '' : 's'}`;
  if (phase === 'preparing') return `Preparing ${pageLabel}`;
  if (phase === 'uploading') return `Uploading to ${pageLabel}`;
  return postStatus === 'draft'
    ? `Saving draft to ${pageLabel}`
    : `Publishing to ${pageLabel}`;
}

function BroadcastWaveform({ active }: { active: boolean }) {
  const delays = ['0ms', '150ms', '300ms', '110ms'];
  const heights = [9, 14, 11, 7];
  return (
    <span className="inline-flex items-end gap-[2.5px]" aria-hidden="true">
      {delays.map((delay, idx) => (
        <span
          key={delay}
          className={`w-[2px] rounded-full bg-gradient-to-t from-[#3B82F6] to-[#BAE6FD] ${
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

const RING_SIZE = 168;
const RING_STROKE = 4.5;
const RING_RADIUS = (RING_SIZE - 16) / 2; // 76px -> top edge at y = 8px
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
  const heading = getPhaseHeading(phase, targetCount, postStatus);

  return (
    <div
      aria-live="polite"
      className="relative overflow-hidden rounded-2xl bg-[#0B1020] p-4 text-xs text-white shadow-[0_20px_44px_-18px_rgba(6,10,22,0.8)] ring-1 ring-white/10"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[radial-gradient(circle,rgba(59,130,246,0.22),transparent_70%)]"
      />
      <div className="relative flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-[#93C5FD] ring-1 ring-white/10">
            {isFinalizing ? (
              <Send className="h-3.5 w-3.5" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold tracking-tight text-white">{heading}</p>
            <p className="mt-0.5 truncate text-[11px] text-slate-400 tabular-nums">
              {progress?.statusNote
                ? progress.statusNote
                : isDeterminate && progress
                  ? `${formatVideoFileSize(progress.loaded)} / ${formatVideoFileSize(progress.total)}`
                  : phase === 'preparing'
                    ? 'Connecting to Facebook...'
                    : 'Verifying live video links...'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {isDeterminate ? (
            <span className="text-sm font-bold text-white tabular-nums">
              {percent}
              <span className="ml-0.5 text-[11px] font-medium text-[#93C5FD]">%</span>
            </span>
          ) : (
            <BroadcastWaveform active />
          )}
          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              aria-label="Open full upload progress view"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/[0.07] text-slate-200 ring-1 ring-white/10 transition hover:bg-white/15 hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Slim luminous hairline progress track */}
      <div className="relative mt-3.5 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
        {isDeterminate ? (
          <div
            className="relative h-full w-full origin-left overflow-hidden rounded-full bg-gradient-to-r from-[#3B82F6] via-[#60A5FA] to-[#E0F2FE] transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${Math.max(0.02, percent / 100)})` }}
          >
            <span className="nw-shimmer-beam absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/80 to-transparent" />
          </div>
        ) : (
          <div className="nw-indeterminate-bar absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-[#2563EB] via-[#60A5FA] to-[#E0F2FE]" />
        )}
      </div>

      {isDeterminate && progress && (progress.speedBytesPerSec || progress.etaSeconds) ? (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-slate-400 tabular-nums">
          {progress.speedBytesPerSec ? (
            <span className="text-slate-200">{formatUploadSpeed(progress.speedBytesPerSec)}</span>
          ) : null}
          {progress.speedBytesPerSec && progress.etaSeconds ? (
            <span aria-hidden="true" className="text-white/20">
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
  const heading = getPhaseHeading(phase, targetPages.length, postStatus);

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
      aria-label={heading}
      className="nw-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-[#04070F]/75 p-4 backdrop-blur-lg"
    >
      {/* Single Unified Smoked-Glass Studio Window */}
      <div className="nw-overlay-in relative w-full max-w-[500px] overflow-hidden rounded-[32px] bg-[#0B101E] text-white shadow-[0_48px_120px_-24px_rgba(0,0,0,0.9),0_0_0_1px_rgba(255,255,255,0.1),inset_0_1px_0_rgba(255,255,255,0.14)]">
        {/* Soft atmospheric top sapphire spotlight */}
        <div
          aria-hidden="true"
          className="nw-aura-breathe pointer-events-none absolute -top-24 left-1/2 h-[300px] w-[420px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(59,130,246,0.22),rgba(37,99,235,0.06)_50%,transparent_72%)]"
        />
        {/* Subtle bottom-right silver-indigo edge lift */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 h-[220px] w-[220px] rounded-full bg-[radial-gradient(circle,rgba(148,163,184,0.09),transparent_70%)]"
        />

        {/* Delicate inner top specular sheen */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent"
        />

        {/* Top Header */}
        <div className="relative flex items-center justify-between gap-3 px-6 pt-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <BroadcastWaveform active />
            <span className="truncate text-[11.5px] font-medium tracking-[0.02em] text-slate-300">
              Video Broadcast
            </span>
          </div>
          <button
            type="button"
            onClick={onMinimize}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-slate-200 ring-1 ring-white/10 transition hover:bg-white/[0.12] hover:text-white whitespace-nowrap"
          >
            <Minimize2 className="h-3 w-3" />
            <span>Hide</span>
          </button>
        </div>

        {/* Center Hero Focal Gauge */}
        <div className="relative flex flex-col items-center px-6 pb-7 pt-6 text-center">
          <div className="relative flex h-[168px] w-[168px] items-center justify-center">
            {/* Soft breathing radial glow cushion behind active ring */}
            <div
              aria-hidden="true"
              className={`nw-ring-core-pulse pointer-events-none absolute inset-4 rounded-full ${
                phase === 'publishing'
                  ? 'bg-[radial-gradient(circle,rgba(16,185,129,0.22),rgba(59,130,246,0.06)_52%,transparent_72%)]'
                  : 'bg-[radial-gradient(circle,rgba(59,130,246,0.2),rgba(37,99,235,0.05)_55%,transparent_72%)]'
              }`}
            />

            {/* Delicate outward sonar ripple ring */}
            <div
              aria-hidden="true"
              className={`nw-ring-sonar pointer-events-none absolute inset-[8px] rounded-full border ${
                phase === 'publishing' ? 'border-[#34D399]/35' : 'border-[#60A5FA]/25'
              }`}
            />

            {/* Counter-rotating precision inner reticle */}
            <svg
              className="nw-ring-sweep-slow pointer-events-none absolute inset-0 h-full w-full"
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              aria-hidden="true"
            >
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS - 11}
                fill="none"
                stroke={
                  phase === 'publishing'
                    ? 'rgba(110,231,183,0.28)'
                    : 'rgba(147,197,253,0.22)'
                }
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeDasharray="18 28 6 36 22 44"
              />
            </svg>

            {/* Primary Progress Ring SVG */}
            <svg
              className={`absolute inset-0 h-full w-full -rotate-90 ${
                !isDeterminate && phase !== 'publishing' ? 'nw-orbit-spin' : ''
              }`}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="nw-luxury-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#2563EB" />
                  <stop offset="55%" stopColor="#60A5FA" />
                  <stop offset="100%" stopColor="#E0F2FE" />
                </linearGradient>
                <linearGradient id="nw-luxury-done" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#3B82F6" />
                  <stop offset="100%" stopColor="#34D399" />
                </linearGradient>
              </defs>

              {/* Hairline outer frame */}
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="2"
              />

              {/* Subtle inner bezel ring */}
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS - 11}
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1"
              />

              {isDeterminate || phase === 'publishing' ? (
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke={phase === 'publishing' ? 'url(#nw-luxury-done)' : 'url(#nw-luxury-ring)'}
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
                  stroke="url(#nw-luxury-ring)"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${RING_CIRCUMFERENCE * 0.24} ${RING_CIRCUMFERENCE * 0.76}`}
                />
              )}
            </svg>

            {/* Continuous orbital specular sweep riding around the ring (keeps 98% alive) */}
            {(isDeterminate || phase === 'publishing') && (
              <svg
                className={`${
                  phase === 'publishing' ? 'nw-ring-sweep-fast' : 'nw-ring-sweep'
                } pointer-events-none absolute inset-0 h-full w-full`}
                viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id="nw-sweep-beam"
                    gradientUnits="userSpaceOnUse"
                    x1="160"
                    y1="84"
                    x2="132"
                    y2="143"
                  >
                    <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                    <stop
                      offset="62%"
                      stopColor={
                        phase === 'publishing'
                          ? 'rgba(110,231,183,0.48)'
                          : 'rgba(186,230,253,0.48)'
                      }
                    />
                    <stop offset="100%" stopColor="rgba(255,255,255,0.95)" />
                  </linearGradient>
                </defs>
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="url(#nw-sweep-beam)"
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${RING_CIRCUMFERENCE * 0.14} ${RING_CIRCUMFERENCE * 0.86}`}
                  opacity="0.62"
                />
                <circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS + 6}
                  fill="none"
                  stroke={
                    phase === 'publishing'
                      ? 'rgba(52,211,153,0.28)'
                      : 'rgba(96,165,250,0.26)'
                  }
                  strokeWidth="1"
                  strokeLinecap="round"
                  strokeDasharray={`${RING_CIRCUMFERENCE * 0.1} ${RING_CIRCUMFERENCE * 0.9}`}
                />
              </svg>
            )}

            {/* Precision glowing white tip riding exactly on r = 76px (top = 8 - 4 = 4px) */}
            {isDeterminate && percent > 0 && percent < 100 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 transition-transform duration-300 ease-out"
                style={{ transform: `rotate(${tipAngleDeg}deg)` }}
              >
                <span className="nw-tip-halo absolute left-1/2 top-[8px] h-3.5 w-3.5 rounded-full bg-[#60A5FA]/50" />
                <span className="nw-tip-pulse absolute left-1/2 top-[4px] h-2 w-2 rounded-full bg-white shadow-[0_0_16px_5px_rgba(96,165,250,0.9)]" />
              </div>
            )}

            {/* Minimal Center Editorial Readout */}
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
              {isDeterminate ? (
                <>
                  <span className="text-[44px] font-semibold leading-none tracking-[-0.04em] text-white tabular-nums drop-shadow-[0_2px_18px_rgba(96,165,250,0.25)]">
                    {percent}
                    <span className="nw-pct-breathe ml-0.5 text-[20px] font-normal text-[#93C5FD]">
                      %
                    </span>
                  </span>
                  <span className="nw-step-label-pulse mt-2 text-[11px] font-medium tracking-[0.06em] text-slate-300/90">
                    Uploading
                  </span>
                </>
              ) : phase === 'publishing' ? (
                <>
                  <Send className="nw-step-active-breathe h-7 w-7 text-[#6EE7B7] drop-shadow-[0_0_14px_rgba(52,211,153,0.5)]" />
                  <span className="nw-step-label-pulse mt-2.5 text-[11px] font-medium tracking-[0.06em] text-emerald-200">
                    {postStatus === 'draft' ? 'Saving' : 'Publishing'}
                  </span>
                </>
              ) : (
                <>
                  <Film className="nw-step-active-breathe h-7 w-7 text-[#93C5FD] drop-shadow-[0_0_14px_rgba(96,165,250,0.45)]" />
                  <span className="nw-step-label-pulse mt-2.5 text-[11px] font-medium tracking-[0.06em] text-slate-200">
                    Preparing
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Crisp Centered Hierarchy */}
          <h2 className="mt-6 text-[19px] font-semibold tracking-[-0.02em] text-white">
            {heading}
          </h2>
          <p className="mt-1.5 max-w-[40ch] truncate text-[12.5px] font-normal text-slate-300/80">
            {displayTitle}
          </p>
          <p className="mt-1.5 h-4 text-[11.5px] font-medium text-[#93C5FD]">
            {progress?.statusNote
              ? progress.statusNote
              : phase === 'uploading'
                ? 'Keep this window open until complete'
                : phase === 'preparing'
                  ? 'Initializing secure Facebook sessions...'
                  : 'Verifying live video links...'}
          </p>

          {/* Seamless Glass Metrics Strip (single surface, whisper-thin dividers) */}
          {hasFileUpload && progress && (
            <div className="mt-6 grid w-full grid-cols-3 divide-x divide-white/[0.08] rounded-2xl bg-white/[0.04] py-3.5 ring-1 ring-white/[0.08]">
              <div className="px-2.5">
                <p className="text-[10.5px] font-medium text-slate-400">Transferred</p>
                <p className="mt-1 text-[13.5px] font-semibold text-white tabular-nums">
                  {formatVideoFileSize(progress.loaded)}
                  <span className="ml-1 text-[10.5px] font-normal text-slate-500">
                    / {formatVideoFileSize(progress.total)}
                  </span>
                </p>
              </div>
              <div className="px-2.5">
                <p className="text-[10.5px] font-medium text-slate-400">Speed</p>
                <p className="mt-1 text-[13.5px] font-semibold text-white tabular-nums">
                  {phase === 'uploading' && progress.speedBytesPerSec
                    ? formatUploadSpeed(progress.speedBytesPerSec)
                    : phase === 'publishing'
                      ? 'Done'
                      : '—'}
                </p>
              </div>
              <div className="px-2.5">
                <p className="text-[10.5px] font-medium text-slate-400">Remaining</p>
                <p className="mt-1 text-[13.5px] font-semibold text-white tabular-nums">
                  {phase === 'uploading' && progress.speedBytesPerSec
                    ? formatUploadEta(
                        Math.max(0, progress.total - progress.loaded),
                        progress.speedBytesPerSec,
                      )
                        .replace(/^~/, '')
                        .replace(/\s+left$/, '')
                    : phase === 'publishing'
                      ? 'Almost'
                      : '—'}
                </p>
              </div>
            </div>
          )}

          {/* Minimal Architectural 3-Stage Stepper */}
          <div className="relative mt-6 w-full px-1">
            {/* Base track + soft fiber-optic glow rail */}
            <div
              aria-hidden="true"
              className={`absolute top-[9px] h-[2px] rounded-full bg-white/10 ${
                hasFileUpload ? 'left-[16.67%] right-[16.67%]' : 'left-[25%] right-[25%]'
              }`}
            >
              {/* Soft blurred ambient glow under active connector */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#60A5FA] opacity-70 blur-[3px] transition-[width] duration-500 ease-out"
                style={{ width: `${Math.round(stepperProgressRatio * 100)}%` }}
              />
              {/* Crisp filled fiber-optic rail with traveling luminous beam */}
              <div
                className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#60A5FA] transition-[width] duration-500 ease-out"
                style={{ width: `${Math.round(stepperProgressRatio * 100)}%` }}
              >
                {stepperProgressRatio > 0 && (
                  <span className="nw-stepper-beam absolute inset-y-0 left-0 w-[40%] rounded-full bg-gradient-to-r from-transparent via-white to-transparent" />
                )}
              </div>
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
                    <span className="relative flex h-5 w-5 items-center justify-center">
                      {/* One-shot emerald burst ring when stage completes */}
                      {isDone && (
                        <span
                          key="done-burst"
                          aria-hidden="true"
                          className="nw-step-done-burst pointer-events-none absolute inset-0 rounded-full border border-[#34D399]/70"
                        />
                      )}

                      {/* Staggered live beacon ripple rings on the active stage node */}
                      {isActive && (
                        <>
                          <span
                            aria-hidden="true"
                            className="nw-step-ping pointer-events-none absolute inset-0 rounded-full border border-[#60A5FA]/75"
                          />
                          <span
                            aria-hidden="true"
                            className="nw-step-ping-delay pointer-events-none absolute inset-0 rounded-full border border-[#93C5FD]/50"
                          />
                          <span
                            aria-hidden="true"
                            className="nw-step-active-breathe pointer-events-none absolute -inset-1 rounded-full bg-[#3B82F6]/30 blur-[3px]"
                          />
                        </>
                      )}

                      {/* Node disc */}
                      <span
                        className={`relative z-10 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold transition-all duration-300 ${
                          isDone
                            ? 'bg-[#10B981] text-[#052E1C] shadow-[0_0_12px_rgba(16,185,129,0.4)] ring-4 ring-[#0B101E]'
                            : isActive
                              ? 'bg-[#3B82F6] text-white shadow-[0_0_18px_rgba(59,130,246,0.75)] ring-4 ring-[#0B101E]'
                              : 'bg-[#172033] text-slate-500 ring-4 ring-[#0B101E]'
                        }`}
                      >
                        {isDone ? (
                          <Check
                            key="check"
                            className="nw-step-check-pop h-3 w-3 stroke-[2.8]"
                          />
                        ) : (
                          idx + 1
                        )}
                      </span>
                    </span>
                    <span
                      className={`text-[11px] font-medium whitespace-nowrap transition-colors duration-300 ${
                        isDone
                          ? 'text-[#6EE7B7]'
                          : isActive
                            ? 'nw-step-label-pulse text-white'
                            : 'text-slate-500'
                      }`}
                    >
                      {stage.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Harmonized Target Facebook Pages Grid (Zero Rainbow Soup) */}
          {targetPages.length > 0 && (
            <div className="mt-6 w-full text-left">
              <div className="mb-2.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
                <span>
                  Destinations
                  <span aria-hidden="true" className="mx-1.5 text-white/20">
                    ·
                  </span>
                  <span className="text-slate-200 tabular-nums">{targetPages.length} pages</span>
                </span>
                {extraPageCount > 0 && (
                  <span className="tabular-nums text-slate-400">+{extraPageCount} more</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {visiblePages.map((page) => (
                  <div
                    key={page._id}
                    className="flex min-w-0 items-center gap-2 rounded-xl bg-white/[0.035] px-2.5 py-2 ring-1 ring-white/[0.06]"
                  >
                    {page.watermarkLogoDataUrl ? (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white/10 p-0.5">
                        <img
                          src={page.watermarkLogoDataUrl}
                          alt={`${page.name} logo`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-contain"
                        />
                      </span>
                    ) : (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/[0.09] text-[9px] font-semibold tracking-tight text-slate-200 ring-1 ring-white/10">
                        {getPageInitials(page.name)}
                      </span>
                    )}
                    <span className="truncate text-[11px] font-medium text-slate-200/90">
                      {page.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
