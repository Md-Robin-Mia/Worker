import React from 'react';

interface BrandLogoProps {
  showName?: boolean;
  size?: 'sm' | 'md' | 'lg';
  inverse?: boolean;
}

const sizes = {
  sm: 'h-9 w-9',
  md: 'h-11 w-11',
  lg: 'h-14 w-14',
};

export function BrandLogo({ showName = false, size = 'md', inverse = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-3">
      <div className={`${sizes[size]} shrink-0`}>
        <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg" className="h-full w-full">
          <rect width="48" height="48" rx="14" fill="url(#newswork-gradient)" />
          <rect x="1" y="1" width="46" height="46" rx="13" stroke="white" strokeOpacity="0.18" strokeWidth="2" />
          <path
            d="M13 33V15.5C13 14.67 13.67 14 14.5 14C15.09 14 15.63 14.33 15.9 14.85L23.1 28.15C23.37 28.67 23.91 29 24.5 29C25.33 29 26 28.33 26 27.5V15.5C26 14.67 26.67 14 27.5 14C28.33 14 29 14.67 29 15.5V33C29 33.83 28.33 34.5 27.5 34.5C26.91 34.5 26.37 34.17 26.1 33.65L18.9 20.35C18.63 19.83 18.09 19.5 17.5 19.5C16.67 19.5 16 20.17 16 21V33C16 33.83 15.33 34.5 14.5 34.5C13.67 34.5 13 33.83 13 33Z"
            fill="white"
          />
          <circle cx="34.5" cy="33" r="3.5" fill="#A5B4FF" />
          <defs>
            <linearGradient id="newswork-gradient" x1="5" y1="3" x2="43" y2="45" gradientUnits="userSpaceOnUse">
              <stop stopColor="#7187FF" />
              <stop offset="1" stopColor="#394CC8" />
            </linearGradient>
          </defs>
        </svg>
      </div>
      {showName && (
        <div>
          <h1 className={`text-xl font-extrabold leading-none tracking-[-0.055em] ${inverse ? 'text-white' : 'text-slate-900'}`}>
            News<span className="font-medium">Work</span><span className={`ml-0.5 inline-block ${inverse ? 'text-[#AAB6FF]' : 'text-[#4E6BFF]'}`}>.</span>
          </h1>
        </div>
      )}
    </div>
  );
}
