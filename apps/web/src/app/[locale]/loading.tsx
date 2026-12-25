import React from 'react';
import { BrandLogo } from '@/components/BrandLogo';

export default function LocaleLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading page"
      className="flex min-h-[70vh] w-full flex-col items-center justify-center px-6"
    >
      <div className="flex flex-col items-center gap-5">
        <div className="relative flex items-center justify-center">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute h-16 w-40 rounded-full bg-[#4E6BFF]/10 blur-xl"
          />
          <BrandLogo className="relative" />
        </div>
        <div className="relative h-[3px] w-36 overflow-hidden rounded-full bg-slate-200/80">
          <div className="nw-indeterminate-bar absolute inset-y-0 left-0 w-1/2 rounded-full bg-gradient-to-r from-[#1877F2] via-[#38BDF8] to-[#10B981]" />
        </div>
      </div>
    </div>
  );
}
