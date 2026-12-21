'use client';

import React, { useEffect, useState } from 'react';
import type { IFacebookPublisherPage } from '@newswork/shared';
import {
  Film,
  Globe,
  MessageCircle,
  Monitor,
  Share2,
  Smartphone,
  ThumbsUp,
  X,
} from 'lucide-react';

interface FacebookFeedPreviewModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  category: string;
  postStatus: 'publish' | 'draft';
  videoSrc: string | null;
  perPageVideoSrcs?: Record<string, string | null>;
  applyPageWatermarks?: boolean;
  thumbnailUrl?: string;
  targetPages: IFacebookPublisherPage[];
  durationLabel?: string | null;
  orientationLabel?: string | null;
}

function getInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z0-9\u0980-\u09FF]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return 'FB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function renderFormattedCaption(text: string): React.ReactNode {
  if (!text.trim()) {
    return (
      <span className="italic text-slate-400">
        Your video caption and #hashtags will appear here...
      </span>
    );
  }

  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const tokens = line.split(/(\s+)/);
    return (
      <React.Fragment key={lineIdx}>
        {tokens.map((token, idx) => {
          if (/^#[\w\u0980-\u09FF]+$/.test(token) || /^https?:\/\/\S+$/i.test(token)) {
            return (
              <span key={idx} className="font-medium text-[#1877F2]">
                {token}
              </span>
            );
          }
          return <React.Fragment key={idx}>{token}</React.Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

export function FacebookFeedPreviewModal({
  open,
  onClose,
  title,
  description,
  category,
  postStatus,
  videoSrc,
  perPageVideoSrcs,
  applyPageWatermarks = true,
  thumbnailUrl,
  targetPages,
  durationLabel,
  orientationLabel,
}: FacebookFeedPreviewModalProps) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [selectedPageIdx, setSelectedPageIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activePage = targetPages[selectedPageIdx] || targetPages[0];
  const displayPageName = activePage?.name || 'Your Facebook Page';
  const effectiveVideoSrc =
    (activePage && perPageVideoSrcs && perPageVideoSrcs[activePage._id]) || videoSrc;
  const usingPerPageVideo = Boolean(activePage && perPageVideoSrcs);
  const activeWatermarkLogo =
    !usingPerPageVideo && applyPageWatermarks ? activePage?.watermarkLogoDataUrl : null;
  const activeWmPos = activePage?.watermarkPosition || 'top-right';
  const activeWmScale = activePage?.watermarkScalePct ?? 14;
  const activeWmOpacity = (activePage?.watermarkOpacity ?? 92) / 100;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fb-preview-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[24px] border border-slate-200/90 bg-slate-100 shadow-[0_28px_80px_-24px_rgba(15,23,42,0.5)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 id="fb-preview-title" className="text-sm font-extrabold text-slate-950">
              Live Facebook Feed Preview
            </h2>
            <p className="text-xs text-slate-500">
              {category}
              <span aria-hidden="true"> · </span>
              {postStatus === 'draft' ? 'Saved as Draft' : 'Public Feed Post'}
              {orientationLabel ? (
                <>
                  <span aria-hidden="true"> · </span>
                  {orientationLabel}
                </>
              ) : null}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {targetPages.length > 1 && (
              <select
                aria-label="Preview target Facebook page"
                value={selectedPageIdx}
                onChange={(e) => setSelectedPageIdx(Number(e.target.value) || 0)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none focus:border-[#1877F2]"
              >
                {targetPages.map((page, index) => (
                  <option key={page._id} value={index}>
                    {page.name}
                  </option>
                ))}
              </select>
            )}

            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-bold">
              <button
                type="button"
                onClick={() => setDevice('desktop')}
                aria-label="Desktop feed view"
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 transition ${
                  device === 'desktop'
                    ? 'bg-white text-[#14213D] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setDevice('mobile')}
                aria-label="Mobile feed view"
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 transition ${
                  device === 'mobile'
                    ? 'bg-white text-[#14213D] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Mobile</span>
              </button>
            </div>

            <button
              type="button"
              aria-label="Close Facebook post preview"
              onClick={onClose}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Feed Canvas */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          <div
            className={`mx-auto overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 ${
              device === 'mobile' ? 'max-w-[375px]' : 'max-w-[540px]'
            }`}
          >
            {/* FB Page Post Header */}
            <div className="flex items-center gap-3 px-4 pt-4 pb-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-xs font-black text-white">
                {getInitials(displayPageName)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[14px] font-bold text-slate-900">{displayPageName}</p>
                <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <span>Just now</span>
                  <span aria-hidden="true">·</span>
                  <Globe className="h-3 w-3" />
                  <span>{postStatus === 'draft' ? 'Draft' : 'Public'}</span>
                </p>
              </div>
            </div>

            {/* Post Caption */}
            <div className="px-4 pb-3 text-[13.5px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
              {renderFormattedCaption(description)}
            </div>

            {/* Video Player Stage */}
            <div className="relative bg-slate-950">
              {effectiveVideoSrc ? (
                <video
                  src={effectiveVideoSrc}
                  poster={thumbnailUrl || undefined}
                  controls
                  className="max-h-[340px] w-full bg-slate-950 object-contain"
                />
              ) : thumbnailUrl ? (
                <img
                  src={thumbnailUrl}
                  alt={title || 'Video cover'}
                  className="max-h-[320px] w-full bg-slate-950 object-contain"
                />
              ) : (
                <div className="flex h-52 flex-col items-center justify-center gap-2 text-slate-400">
                  <Film className="h-8 w-8" />
                  <p className="text-xs font-medium">Select a video file or HTTPS video URL</p>
                </div>
              )}

              {activeWatermarkLogo && (
                <img
                  src={activeWatermarkLogo}
                  alt={`${displayPageName} watermark logo`}
                  style={{
                    width: `${activeWmScale}%`,
                    opacity: activeWmOpacity,
                  }}
                  className={`pointer-events-none absolute z-10 max-h-[30%] object-contain drop-shadow ${
                    activeWmPos === 'top-left'
                      ? 'left-3 top-3'
                      : activeWmPos === 'bottom-right'
                        ? 'bottom-12 right-3'
                        : activeWmPos === 'bottom-left'
                          ? 'bottom-12 left-3'
                          : 'right-3 top-3'
                  }`}
                />
              )}

              {durationLabel && (
                <span
                  className={`pointer-events-none absolute top-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums ${
                    activeWatermarkLogo && activeWmPos === 'top-right' ? 'left-2.5' : 'right-2.5'
                  }`}
                >
                  {durationLabel}
                </span>
              )}
            </div>

            {activeWatermarkLogo && (
              <div className="border-b border-slate-100 bg-blue-50/70 px-4 py-1.5 text-[11px] font-medium text-[#14213D]">
                Logo watermark preview for <strong>{displayPageName}</strong> ({activeWmPos} · {activeWmScale}%)
              </div>
            )}

            {/* Video Title Footer */}
            <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-2.5">
              <p className="text-[13px] font-bold text-slate-900">
                {title.trim() || 'Your Facebook video title will appear here'}
              </p>
            </div>

            {/* Social Action Bar */}
            <div className="grid grid-cols-3 divide-x divide-slate-100 px-2 py-2 text-xs font-semibold text-slate-600">
              <div className="flex items-center justify-center gap-1.5 py-1">
                <ThumbsUp className="h-3.5 w-3.5" />
                <span>Like</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 py-1">
                <MessageCircle className="h-3.5 w-3.5" />
                <span>Comment</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 py-1">
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
