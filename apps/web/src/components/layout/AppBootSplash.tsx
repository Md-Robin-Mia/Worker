'use client';

import React, { useEffect, useId, useState } from 'react';

/**
 * Flagship full-screen midnight brand reveal shown on initial website open / reload.
 * Lives in [locale]/layout.tsx so internal SPA navigations remain instantaneous.
 */
export function AppBootSplash() {
  const [stage, setStage] = useState<'visible' | 'exiting' | 'gone'>('visible');
  const uid = useId().replace(/:/g, '');
  const shellGradId = `nw-boot-shell-${uid}`;
  const ribbonGradId = `nw-boot-ribbon-${uid}`;
  const highlightGradId = `nw-boot-shine-${uid}`;
  const ringGradId = `nw-boot-ring-${uid}`;

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const holdMs = prefersReduced ? 280 : 1620;
    const exitMs = prefersReduced ? 220 : 620;

    const exitTimer = window.setTimeout(() => {
      setStage('exiting');
    }, holdMs);

    const removeTimer = window.setTimeout(() => {
      setStage('gone');
    }, holdMs + exitMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(removeTimer);
    };
  }, []);

  if (stage === 'gone') return null;

  const isExiting = stage === 'exiting';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading NewsWork Operations"
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden bg-[#04070F] text-white transition-[opacity,transform] duration-[620ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isExiting
          ? 'pointer-events-none scale-[1.045] opacity-0'
          : 'opacity-100'
      }`}
    >
      {/* Architectural deep midnight gradient canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(75%_65%_at_50%_40%,#14254E_0%,#080F22_52%,#04070F_100%)]"
      />

      {/* Precision fine grid texture softly masked toward viewport edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.16] [background-image:linear-gradient(to_right,rgba(148,163,184,0.3)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.3)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_55%_48%_at_50%_46%,#000_0%,transparent_80%)]"
      />

      {/* Dual counter-drifting volumetric light blooms */}
      <div
        aria-hidden="true"
        className="nw-splash-bloom-drift pointer-events-none absolute left-[18%] top-[14%] h-[380px] w-[420px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,189,248,0.18),rgba(46,91,255,0.08)_46%,transparent_72%)]"
      />
      <div
        aria-hidden="true"
        className="nw-aura-breathe pointer-events-none absolute bottom-[8%] left-1/2 h-[320px] w-[620px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(79,70,229,0.16),rgba(251,191,36,0.04)_50%,transparent_74%)]"
      />

      {/* Subtle top optical specular edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-[#60A5FA]/50 to-transparent"
      />

      {/* Diagonal volumetric broadcast ray */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-[140vh] w-[260px] -translate-x-1/2 rotate-[24deg] bg-gradient-to-b from-white/[0.045] via-sky-300/[0.02] to-transparent"
      />

      {/* Center Stage Lockup */}
      <div
        className={`relative flex flex-col items-center px-6 text-center transition-transform duration-[620ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isExiting ? '-translate-y-4 scale-[0.98]' : 'translate-y-0 scale-100'
        }`}
      >
        {/* Converging Orbital Lens + Self-Assembling NewsWork Prism Emblem */}
        <div className="relative flex h-[176px] w-[176px] items-center justify-center">
          {/* Expanding precision shockwave ripple */}
          <span
            aria-hidden="true"
            className="nw-splash-ripple pointer-events-none absolute h-[148px] w-[148px] rounded-full border border-[#38BDF8]/40"
          />

          {/* Outer micro compass dial */}
          <div className="nw-splash-ring-converge absolute inset-0">
            <svg
              viewBox="0 0 176 176"
              className="nw-orbit-spin-reverse h-full w-full opacity-30"
              aria-hidden="true"
            >
              <circle
                cx="88"
                cy="88"
                r="82"
                fill="none"
                stroke="#93C5FD"
                strokeWidth="1"
                strokeDasharray="1.5 9.5"
                strokeLinecap="round"
              />
            </svg>
          </div>

          {/* Inner gradient sweep orbital arc */}
          <div className="nw-splash-ring-converge absolute inset-[12px]">
            <svg
              viewBox="0 0 152 152"
              className="nw-orbit-spin h-full w-full"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={ringGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38BDF8" />
                  <stop offset="52%" stopColor="#4E6BFF" />
                  <stop offset="100%" stopColor="#FBBF24" />
                </linearGradient>
              </defs>
              <circle
                cx="76"
                cy="76"
                r="68"
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1.5"
              />
              <circle
                cx="76"
                cy="76"
                r="68"
                fill="none"
                stroke={`url(#${ringGradId})`}
                strokeWidth="2.25"
                strokeLinecap="round"
                strokeDasharray="116 320"
              />
            </svg>
          </div>

          {/* Dark Frosted Glass Bezel Pedestal */}
          <div className="nw-splash-emblem-in relative flex h-[108px] w-[108px] items-center justify-center rounded-[30px] bg-white/[0.04] p-2 shadow-[0_24px_60px_-14px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(255,255,255,0.18)] ring-1 ring-white/[0.12] backdrop-blur-md">
            {/* Soft royal-cyan glow cushion behind squircle */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-2 rounded-[22px] bg-[#2E5BFF]/40 blur-xl"
            />

            {/* Self-Assembling Scaled NewsWork Prism Emblem */}
            <div className="relative h-[84px] w-[84px] overflow-hidden rounded-[24px] shadow-[0_18px_40px_-12px_rgba(37,99,235,0.72)]">
              <svg
                viewBox="0 0 44 44"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-full w-full"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient
                    id={shellGradId}
                    x1="4"
                    y1="2"
                    x2="40"
                    y2="42"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#60A5FA" />
                    <stop offset="36%" stopColor="#2E5BFF" />
                    <stop offset="100%" stopColor="#0F172A" />
                  </linearGradient>
                  <linearGradient
                    id={ribbonGradId}
                    x1="12"
                    y1="12"
                    x2="33"
                    y2="33"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#A5F3FC" />
                    <stop offset="100%" stopColor="#38BDF8" />
                  </linearGradient>
                  <linearGradient
                    id={highlightGradId}
                    x1="22"
                    y1="2"
                    x2="22"
                    y2="24"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                  </linearGradient>
                </defs>

                <rect x="0" y="0" width="44" height="44" rx="13" fill={`url(#${shellGradId})`} />
                <rect
                  x="0.9"
                  y="0.9"
                  width="42.2"
                  height="42.2"
                  rx="12.2"
                  stroke="#FFFFFF"
                  strokeOpacity="0.32"
                  strokeWidth="1.1"
                />
                <path
                  d="M14 2H30C36.6 2 42 7.4 42 14V19.5C34.5 16.8 28 16 22 16C16 16 9.5 16.8 2 19.5V14C2 7.4 7.4 2 14 2Z"
                  fill={`url(#${highlightGradId})`}
                />
                <path
                  className="nw-prism-left"
                  d="M12.5 31.5V13.8C12.5 12.7 13.4 11.8 14.5 11.8H16.6C17.4 11.8 18.1 12.2 18.5 12.9L18.5 31.5C18.5 32.1 18 32.5 17.4 32.5H13.6C13 32.5 12.5 32.1 12.5 31.5Z"
                  fill="#FFFFFF"
                />
                <path
                  className="nw-prism-ribbon"
                  d="M14.2 12.4C15.1 11.6 16.5 11.7 17.3 12.6L29.9 28.4C30.8 29.5 30.2 31.2 28.8 31.5L26.9 31.8C26 32 25.1 31.6 24.5 30.9L13.8 16.4C12.9 15.2 13.1 13.4 14.2 12.4Z"
                  fill={`url(#${ribbonGradId})`}
                />
                <path
                  className="nw-prism-right"
                  d="M25.5 18.2C25.5 17.5 26 17 26.7 17H30.3C31 17 31.5 17.5 31.5 18.2V30.5C31.5 31.6 30.6 32.5 29.5 32.5H27.4C26.4 32.5 25.5 31.6 25.5 30.5V18.2Z"
                  fill="#FFFFFF"
                />
                <path
                  className="nw-splash-spark"
                  d="M28.5 9.2L30.2 11.8L32.8 13.5L30.2 15.2L28.5 17.8L26.8 15.2L24.2 13.5L26.8 11.8L28.5 9.2Z"
                  fill="#FBBF24"
                />
              </svg>

              {/* Specular angled glass sheen sweep */}
              <span
                aria-hidden="true"
                className="nw-shimmer-beam pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent"
              />
            </div>
          </div>
        </div>

        {/* Masked Editorial Wordmark Reveal */}
        <div className="mt-7 overflow-hidden px-2">
          <h1 className="nw-splash-mask-up text-[40px] font-extrabold leading-none tracking-[-0.04em] sm:text-[48px]">
            <span className="text-white">News</span>
            <span className="bg-gradient-to-r from-[#BAE6FD] via-[#60A5FA] to-[#38BDF8] bg-clip-text text-transparent">
              Work
            </span>
          </h1>
        </div>

        {/* Expanding Flanking Rules + Tracked Descriptor */}
        <div className="mt-3 flex items-center gap-3">
          <span
            aria-hidden="true"
            className="nw-splash-rule-expand-l h-[1px] w-10 bg-gradient-to-r from-transparent via-[#38BDF8]/80 to-[#FBBF24]"
          />
          <span className="nw-splash-sub-in text-[10px] font-bold uppercase tracking-[0.4em] text-slate-300/90">
            Operations
          </span>
          <span
            aria-hidden="true"
            className="nw-splash-rule-expand-r h-[1px] w-10 bg-gradient-to-r from-[#FBBF24] via-[#38BDF8]/80 to-transparent"
          />
        </div>

        {/* Razor-Thin Luminous Progress Blade with Riding Glowing Tip */}
        <div className="nw-splash-sub-in relative mt-9 h-[2px] w-[224px] rounded-full bg-white/10">
          <div className="nw-splash-fill h-full w-full rounded-full bg-gradient-to-r from-[#2E5BFF] via-[#38BDF8] to-[#34D399]" />
          <span
            aria-hidden="true"
            className="nw-splash-tip-ride pointer-events-none absolute -top-[3px] left-0 h-2 w-2 -translate-x-1/2 rounded-full bg-white shadow-[0_0_12px_3px_rgba(56,189,248,0.9)]"
          />
        </div>
      </div>
    </div>
  );
}
