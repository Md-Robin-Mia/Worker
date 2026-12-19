'use client';

import React, { useEffect, useState } from 'react';
import { getAvatarInitials, isSafeAvatarSrc } from '@newswork/shared';

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  shape?: 'circle' | 'rounded';
  className?: string;
  fallbackClassName?: string;
}

export function UserAvatar({
  src,
  name,
  shape = 'circle',
  className = 'h-9 w-9 text-xs',
  fallbackClassName = 'border border-indigo-200 bg-gradient-to-br from-indigo-50 to-blue-100/80 text-[#2D49D8]',
}: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc(null);
  }, [src]);

  const trimmedSrc = typeof src === 'string' ? src.trim() : '';
  const showImage = Boolean(trimmedSrc && isSafeAvatarSrc(trimmedSrc) && failedSrc !== trimmedSrc);
  const shapeClass = shape === 'rounded' ? 'rounded-xl' : 'rounded-full';
  const initials = getAvatarInitials(name);

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden font-extrabold select-none ${shapeClass} ${
        showImage ? 'bg-white/20' : fallbackClassName
      } ${className}`}
    >
      {showImage ? (
        <img
          src={trimmedSrc}
          alt={name ? `${name} avatar` : 'User avatar'}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(trimmedSrc)}
          className="h-full w-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
}
