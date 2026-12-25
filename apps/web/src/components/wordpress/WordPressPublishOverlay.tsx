'use client';

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  FileText,
  Globe,
  Maximize2,
  Minimize2,
  Send,
} from 'lucide-react';

export type WordPressPublishPhase = 'preparing' | 'publishing' | 'submitting';

export interface WordPressPublishTarget {
  id: string;
  name: string;
  host?: string;
}

interface WordPressPublishOverlayProps {
  open: boolean;
  minimized: boolean;
  onMinimize: () => void;
  title: string;
  category: string;
  wordCount: number;
  hasFeaturedImage: boolean;
  targetSites: WordPressPublishTarget[];
  postStatus: 'publish' | 'draft';
  autoSubmit: boolean;
  isEditing?: boolean;
  phase: WordPressPublishPhase;
  elapsedSeconds: number;
}

interface WordPressPublishInlineCardProps {
  targetCount: number;
  postStatus: 'publish' | 'draft';
  autoSubmit: boolean;
  isEditing?: boolean;
  phase: WordPressPublishPhase;
  elapsedSeconds: number;
  onExpand?: () => void;
}

function getSiteInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9\u0980-\u09FF]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return 'WP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
}

function getPhaseHeading(
  phase: WordPressPublishPhase,
  targetCount: number,
  postStatus: 'publish' | 'draft',
  isEditing: boolean,
): string {
  const siteLabel = `${targetCount} site${targetCount === 1 ? '' : 's'}`;
  if (isEditing) {
    if (phase === 'preparing') return `Preparing update for ${siteLabel}`;
    if (phase === 'publishing') return `Updating ${siteLabel}`;
    return `Verifying ${siteLabel}`;
  }
  if (phase === 'preparing') return `Preparing ${siteLabel}`;
  if (phase === 'publishing') {
    return postStatus === 'draft'
      ? `Saving draft to ${siteLabel}`
      : `Publishing to ${siteLabel}`;
  }
  return postStatus === 'draft'
    ? `Finalizing ${siteLabel}`
    : `Finalizing & submitting`;
}

function getPhaseNote(
  phase: WordPressPublishPhase,
  postStatus: 'publish' | 'draft',
  autoSubmit: boolean,
  hasFeaturedImage: boolean,
  isEditing: boolean,
): string {
  if (phase === 'preparing') {
    return hasFeaturedImage
      ? 'Packaging article & featured image...'
      : 'Validating headline, category & content...';
  }
  if (phase === 'publishing') {
    if (isEditing) return 'Updating existing WordPress posts in place...';
    return postStatus === 'draft'
      ? 'Saving drafts via WordPress REST API...'
      : 'Publishing news across connected WordPress portals...';
  }
  if (isEditing) return 'Confirming updated post links...';
  return autoSubmit && postStatus === 'publish'
    ? 'Syncing published URLs to NewsWork Submissions...'
    : 'Confirming live post links...';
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
const RING_RADIUS = (RING_SIZE - 16) / 2; // 76px -> top edge centerline at y = 8px
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function WordPressPublishInlineCard({
  targetCount,
  postStatus,
  autoSubmit,
  isEditing = false,
  phase,
  elapsedSeconds,
  onExpand,
}: WordPressPublishInlineCardProps) {
  const isFinalizing = phase === 'submitting';
  const heading = getPhaseHeading(phase, targetCount, postStatus, isEditing);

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
              <Send className="h-3.5 w-3.5 text-[#6EE7B7]" />
            ) : (
              <Globe className="h-3.5 w-3.5" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold tracking-tight text-white">{heading}</p>
            <p className="mt-0.5 truncate text-[11px] text-slate-400 tabular-nums">
              {getPhaseNote(phase, postStatus, autoSubmit, false, isEditing)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-200 tabular-nums">
            {formatElapsed(elapsedSeconds)}
          </span>
          <BroadcastWaveform active />
          {onExpand && (
            <button
              type="button"
              onClick={onExpand}
              aria-label="Open full publishing progress view"
              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-white/[0.07] text-slate-200 ring-1 ring-white/10 transition hover:bg-white/15 hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Slim luminous hairline progress track */}
      <div className="relative mt-3.5 h-[3px] w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={`nw-indeterminate-bar absolute inset-y-0 left-0 w-1/2 rounded-full ${
            isFinalizing
              ? 'bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#A7F3D0]'
              : 'bg-gradient-to-r from-[#2563EB] via-[#60A5FA] to-[#E0F2FE]'
          }`}
        />
      </div>
    </div>
  );
}

export function WordPressPublishOverlay({
  open,
  minimized,
  onMinimize,
  title,
  category,
  wordCount,
  hasFeaturedImage,
  targetSites,
  postStatus,
  autoSubmit,
  isEditing = false,
  phase,
  elapsedSeconds,
}: WordPressPublishOverlayProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !open || minimized) return null;

  const isFinalizing = phase === 'submitting';
  const heading = getPhaseHeading(phase, targetSites.length, postStatus, isEditing);
  const statusNote = getPhaseNote(phase, postStatus, autoSubmit, hasFeaturedImage, isEditing);

  const stages: Array<{ id: WordPressPublishPhase; label: string }> = isEditing
    ? [
        { id: 'preparing', label: 'Prepare' },
        { id: 'publishing', label: 'Update' },
        { id: 'submitting', label: 'Verify' },
      ]
    : [
        { id: 'preparing', label: 'Prepare' },
        { id: 'publishing', label: postStatus === 'draft' ? 'Save draft' : 'Publish' },
        {
          id: 'submitting',
          label: autoSubmit && postStatus === 'publish' ? 'Auto-submit' : 'Verify',
        },
      ];

  const activeStageIndex = Math.max(
    0,
    stages.findIndex((s) => s.id === phase),
  );
  const stepperProgressRatio =
    stages.length <= 1 ? 1 : Math.min(1, activeStageIndex / (stages.length - 1));

  const displayTitle = title.trim() || 'Untitled news article';
  const visibleSites = targetSites.slice(0, 6);
  const extraSiteCount = Math.max(0, targetSites.length - visibleSites.length);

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
              {isEditing ? 'WordPress Update' : 'WordPress Broadcast'}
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

        {/* Center Hero Focal Orbital Gauge */}
        <div className="relative flex flex-col items-center px-6 pb-7 pt-6 text-center">
          <div className="relative flex h-[168px] w-[168px] items-center justify-center">
            {/* Soft breathing radial glow cushion behind active ring */}
            <div
              aria-hidden="true"
              className={`nw-ring-core-pulse pointer-events-none absolute inset-4 rounded-full ${
                isFinalizing
                  ? 'bg-[radial-gradient(circle,rgba(16,185,129,0.22),rgba(59,130,246,0.06)_52%,transparent_72%)]'
                  : 'bg-[radial-gradient(circle,rgba(59,130,246,0.2),rgba(37,99,235,0.05)_55%,transparent_72%)]'
              }`}
            />

            {/* Delicate outward sonar ripple ring */}
            <div
              aria-hidden="true"
              className={`nw-ring-sonar pointer-events-none absolute inset-[8px] rounded-full border ${
                isFinalizing ? 'border-[#34D399]/35' : 'border-[#60A5FA]/25'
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
                  isFinalizing ? 'rgba(110,231,183,0.28)' : 'rgba(147,197,253,0.22)'
                }
                strokeWidth="1.25"
                strokeLinecap="round"
                strokeDasharray="18 28 6 36 22 44"
              />
            </svg>

            {/* Primary Orbital Ring SVG */}
            <svg
              className="nw-orbit-spin absolute inset-0 h-full w-full"
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="nw-wp-ring" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#2563EB" />
                  <stop offset="55%" stopColor="#60A5FA" />
                  <stop offset="100%" stopColor="#E0F2FE" />
                </linearGradient>
                <linearGradient id="nw-wp-done" x1="0%" y1="0%" x2="100%" y2="100%">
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

              {/* Primary sweeping orbital arc */}
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill="none"
                stroke={isFinalizing ? 'url(#nw-wp-done)' : 'url(#nw-wp-ring)'}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={`${RING_CIRCUMFERENCE * 0.28} ${RING_CIRCUMFERENCE * 0.72}`}
              />
            </svg>

            {/* Secondary trailing specular sweep aligned along clockwise tangent */}
            <svg
              className={`${
                isFinalizing ? 'nw-ring-sweep-fast' : 'nw-ring-sweep'
              } pointer-events-none absolute inset-0 h-full w-full`}
              viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
              aria-hidden="true"
            >
              <defs>
                <linearGradient
                  id="nw-wp-sweep-beam"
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
                      isFinalizing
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
                stroke="url(#nw-wp-sweep-beam)"
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                strokeDasharray={`${RING_CIRCUMFERENCE * 0.14} ${RING_CIRCUMFERENCE * 0.86}`}
                opacity="0.65"
              />
              <circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS + 6}
                fill="none"
                stroke={
                  isFinalizing ? 'rgba(52,211,153,0.28)' : 'rgba(96,165,250,0.26)'
                }
                strokeWidth="1"
                strokeLinecap="round"
                strokeDasharray={`${RING_CIRCUMFERENCE * 0.1} ${RING_CIRCUMFERENCE * 0.9}`}
              />
            </svg>

            {/* Minimal Center Editorial Readout (strictly centered) */}
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
              {phase === 'preparing' ? (
                <>
                  <FileText className="nw-step-active-breathe h-7 w-7 text-[#93C5FD] drop-shadow-[0_0_14px_rgba(96,165,250,0.45)]" />
                  <span className="nw-step-label-pulse mt-2.5 text-[11px] font-medium tracking-[0.06em] text-slate-200">
                    Preparing
                  </span>
                </>
              ) : isFinalizing ? (
                <>
                  <Send className="nw-step-active-breathe h-7 w-7 text-[#6EE7B7] drop-shadow-[0_0_14px_rgba(52,211,153,0.5)]" />
                  <span className="nw-step-label-pulse mt-2.5 text-[11px] font-medium tracking-[0.06em] text-emerald-200">
                    {isEditing
                      ? 'Verifying'
                      : autoSubmit && postStatus === 'publish'
                        ? 'Submitting'
                        : 'Verifying'}
                  </span>
                </>
              ) : (
                <>
                  <Globe className="nw-step-active-breathe h-7 w-7 text-[#93C5FD] drop-shadow-[0_0_14px_rgba(96,165,250,0.5)]" />
                  <span className="nw-step-label-pulse mt-2.5 text-[11px] font-medium tracking-[0.06em] text-slate-200">
                    {isEditing
                      ? 'Updating'
                      : postStatus === 'draft'
                        ? 'Saving'
                        : 'Publishing'}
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
            {statusNote}
          </p>

          {/* Seamless Glass Metrics Strip (truthful article & elapsed metrics) */}
          <div className="mt-6 grid w-full grid-cols-3 divide-x divide-white/[0.08] rounded-2xl bg-white/[0.04] py-3.5 ring-1 ring-white/[0.08]">
            <div className="px-2.5">
              <p className="text-[10.5px] font-medium text-slate-400">Destinations</p>
              <p className="mt-1 text-[13.5px] font-semibold text-white tabular-nums">
                {targetSites.length}
                <span className="ml-1 text-[10.5px] font-normal text-slate-500">
                  site{targetSites.length === 1 ? '' : 's'}
                </span>
              </p>
            </div>
            <div className="px-2.5">
              <p className="text-[10.5px] font-medium text-slate-400">Article</p>
              <p className="mt-1 truncate text-[13.5px] font-semibold text-white tabular-nums">
                {wordCount}
                <span className="ml-1 text-[10.5px] font-normal text-slate-500">words</span>
              </p>
            </div>
            <div className="px-2.5">
              <p className="text-[10.5px] font-medium text-slate-400">Elapsed</p>
              <p className="mt-1 text-[13.5px] font-semibold text-white tabular-nums">
                {formatElapsed(elapsedSeconds)}
              </p>
            </div>
          </div>

          {/* Minimal Architectural 3-Stage Fiber-Optic Stepper */}
          <div className="relative mt-6 w-full px-1">
            <div
              aria-hidden="true"
              className="absolute left-[16.67%] right-[16.67%] top-[9px] h-[2px] rounded-full bg-white/10"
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

            <div className="relative grid grid-cols-3 gap-2">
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

          {/* Harmonized Target WordPress Sites Grid */}
          {targetSites.length > 0 && (
            <div className="mt-6 w-full text-left">
              <div className="mb-2.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
                <span>
                  Destinations
                  <span aria-hidden="true" className="mx-1.5 text-white/20">
                    ·
                  </span>
                  <span className="text-slate-200 tabular-nums">
                    {category || 'WordPress'}
                  </span>
                </span>
                {extraSiteCount > 0 && (
                  <span className="tabular-nums text-slate-400">+{extraSiteCount} more</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {visibleSites.map((site) => (
                  <div
                    key={site.id}
                    className="flex min-w-0 items-center gap-2 rounded-xl bg-white/[0.035] px-2.5 py-2 ring-1 ring-white/[0.06]"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/[0.09] text-[9px] font-semibold tracking-tight text-slate-200 ring-1 ring-white/10">
                      {getSiteInitials(site.name)}
                    </span>
                    <span className="truncate text-[11px] font-medium text-slate-200/90">
                      {site.name}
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
