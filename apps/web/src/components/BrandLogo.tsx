import React, { useId } from 'react';

interface BrandLogoProps {
  inverse?: boolean;
  className?: string;
}

export function BrandLogo({ inverse = false, className = '' }: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const shellGradId = `nw-shell-${uid}`;
  const ribbonGradId = `nw-ribbon-${uid}`;
  const highlightGradId = `nw-shine-${uid}`;

  return (
    <div
      className={`group inline-flex select-none items-center gap-3 whitespace-nowrap ${className}`}
      aria-label="NewsWork Operations"
    >
      {/* Bespoke Architectural N-Fold Prism Emblem */}
      <div className="relative flex h-10 w-10 shrink-0 items-center justify-center">
        {inverse && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[13px] bg-[#4E6BFF]/35 blur-md transition-opacity duration-200 group-hover:opacity-90"
          />
        )}
        <svg
          viewBox="0 0 44 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative h-10 w-10 drop-shadow-[0_6px_14px_rgba(37,99,235,0.28)]"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={shellGradId} x1="4" y1="3" x2="40" y2="41" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={inverse ? '#5B7CFA' : '#2E5BFF'} />
              <stop offset="52%" stopColor={inverse ? '#3451D1' : '#1E3A8A'} />
              <stop offset="100%" stopColor={inverse ? '#162454' : '#0F172A'} />
            </linearGradient>
            <linearGradient id={ribbonGradId} x1="12" y1="12" x2="33" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#67E8F9" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
            <linearGradient id={highlightGradId} x1="22" y1="3" x2="22" y2="24" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/*Outer precision squircle*/}
          <rect x="2" y="2" width="40" height="40" rx="13" fill={`url(#${shellGradId})`} />
          <rect
            x="2.75"
            y="2.75"
            width="38.5"
            height="38.5"
            rx="12.25"
            stroke="#FFFFFF"
            strokeOpacity={inverse ? '0.26' : '0.18'}
            strokeWidth="1.5"
          />
          {/* Subtle top specular glass sheen */}
          <path
            d="M14 3.5H30C35.8 3.5 40.5 8.2 40.5 14V19.5C33.5 17 27.5 16.2 22 16.2C16.5 16.2 10.5 17 3.5 19.5V14C3.5 8.2 8.2 3.5 14 3.5Z"
            fill={`url(#${highlightGradId})`}
          />

          {/* Left broadsheet column */}
          <path
            d="M12.5 31.5V13.8C12.5 12.7 13.4 11.8 14.5 11.8H16.6C17.4 11.8 18.1 12.2 18.5 12.9L18.5 31.5C18.5 32.1 18 32.5 17.4 32.5H13.6C13 32.5 12.5 32.1 12.5 31.5Z"
            fill="#FFFFFF"
          />

          {/* Kinetic diagonal newsroom ribbon */}
          <path
            d="M14.2 12.4C15.1 11.6 16.5 11.7 17.3 12.6L29.9 28.4C30.8 29.5 30.2 31.2 28.8 31.5L26.9 31.8C26 32 25.1 31.6 24.5 30.9L13.8 16.4C12.9 15.2 13.1 13.4 14.2 12.4Z"
            fill={`url(#${ribbonGradId})`}
          />

          {/* Right rising editorial column */}
          <path
            d="M25.5 18.2C25.5 17.5 26 17 26.7 17H30.3C31 17 31.5 17.5 31.5 18.2V30.5C31.5 31.6 30.6 32.5 29.5 32.5H27.4C26.4 32.5 25.5 31.6 25.5 30.5V18.2Z"
            fill="#FFFFFF"
          />

          {/* Precision gold velocity spark at summit */}
          <path
            d="M28.5 9.2L30.2 11.8L32.8 13.5L30.2 15.2L28.5 17.8L26.8 15.2L24.2 13.5L26.8 11.8L28.5 9.2Z"
            fill="#FBBF24"
          />
        </svg>
      </div>

      {/* Crisp Editorial Wordmark + Tracked Sub-label */}
      <div className="flex min-w-0 flex-col leading-none">
        <div className="flex items-baseline text-[21px] font-extrabold tracking-[-0.03em]">
          <span className={inverse ? 'text-white' : 'text-[#0F172A]'}>News</span>
          <span
            className={`bg-gradient-to-r bg-clip-text text-transparent ${
              inverse
                ? 'from-[#93C5FD] via-[#60A5FA] to-[#38BDF8]'
                : 'from-[#4E6BFF] via-[#3B55E6] to-[#0284C7]'
            }`}
          >
            Work
          </span>
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`h-[2px] w-3 rounded-full bg-gradient-to-r ${
              inverse ? 'from-[#38BDF8] to-[#FBBF24]' : 'from-[#4E6BFF] to-[#38BDF8]'
            }`}
          />
          <span
            className={`text-[8.5px] font-extrabold uppercase tracking-[0.26em] ${
              inverse ? 'text-slate-300/85' : 'text-slate-500'
            }`}
          >
            Operations
          </span>
        </div>
      </div>
    </div>
  );
}
