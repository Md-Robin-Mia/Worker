import React from 'react';

interface BrandLogoProps {
  showName?: boolean;
  size?: 'sm' | 'md' | 'lg';
  inverse?: boolean;
}

const sizes = {
  sm: 'h-10 w-[150px]',
  md: 'h-12 w-[180px]',
  lg: 'h-20 w-[300px]',
};

export function BrandLogo({ showName = false, size = 'md', inverse = false }: BrandLogoProps) {
  return (
    <div className={`flex items-center ${sizes[size]} shrink-0`} aria-label="NewsWork Manager">
      <img
        src="/newswork-modern-logo.svg"
        alt="NewsWork Manager"
        className="h-full w-full object-contain"
      />
    </div>
  );
}
