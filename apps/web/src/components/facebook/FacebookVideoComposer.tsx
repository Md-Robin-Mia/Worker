'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORIES,
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  canUserEditFacebookVideoBroadcast,
  isAllowedFacebookVideoFile,
  type IFacebookPublisherPage,
  type IFacebookVideoBroadcast,
} from '@newswork/shared';
import { Link } from '@/i18n/routing';
import { apiRequest } from '@/lib/api';
import {
  CheckCircle2,
  ExternalLink,
  Film,
  Link2,
  Loader2,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';

interface WorkerOption {
  _id?: string;
  id?: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

interface FacebookVideoComposerProps {
  pages: IFacebookPublisherPage[];
  workers: WorkerOption[];
  currentUserId?: string;
  currentUserRole?: string;
  isAdminOrManager: boolean;
  editingBroadcast?: IFacebookVideoBroadcast | null;
  onCancelEdit?: () => void;
  onEditLatest?: (broadcast: IFacebookVideoBroadcast) => void;
  onManagePages: () => void;
  onBroadcastSuccess: (broadcast: IFacebookVideoBroadcast) => void;
  onUpdateSuccess?: (broadcast: IFacebookVideoBroadcast) => void;
  onFeedback: (feedback: { type: 'success' | 'error'; message: string } | null) => void;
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

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function FacebookVideoComposer({
  pages,
  workers,
  currentUserId,
  currentUserRole,
  isAdminOrManager,
  editingBroadcast = null,
  onCancelEdit,
  onEditLatest,
  onManagePages,
  onBroadcastSuccess,
  onUpdateSuccess,
  onFeedback,
}: FacebookVideoComposerProps) {
  const isEditing = Boolean(editingBroadcast);
  const activePages = useMemo(() => pages.filter((p) => p.active), [pages]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => activePages.map((p) => p._id));
  const [hasCustomizedSelection, setHasCustomizedSelection] = useState(false);
  const effectiveSelectedIds = useMemo(() => {
    if (!hasCustomizedSelection) return activePages.map((p) => p._id);
    const activeSet = new Set(activePages.map((p) => p._id));
    return selectedIds.filter((id) => activeSet.has(id));
  }, [activePages, hasCustomizedSelection, selectedIds]);

  const [sourceMode, setSourceMode] = useState<'url' | 'upload'>('upload');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [isDraggingVideo, setIsDraggingVideo] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [postStatus, setPostStatus] = useState<'publish' | 'draft'>('publish');
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [creditWorkerId, setCreditWorkerId] = useState('');
  const [pageSearch, setPageSearch] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [latestBroadcast, setLatestBroadcast] = useState<IFacebookVideoBroadcast | null>(null);
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const publishingLockRef = useRef(false);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [videoFile]);

  useEffect(() => {
    if (!editingBroadcast) return;
    setTitle(editingBroadcast.title || '');
    setDescription(editingBroadcast.description || '');
    setCategory(editingBroadcast.category || CATEGORIES[0]);
    setPostStatus(editingBroadcast.status || 'publish');
  }, [editingBroadcast]);

  const clearComposer = () => {
    setTitle('');
    setDescription('');
    setVideoUrl('');
    setThumbnailUrl('');
    setVideoFile(null);
    setFileError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    idempotencyKeyRef.current = createIdempotencyKey();
  };

  const handleVideoFileSelect = (file: File | null) => {
    setFileError(null);
    if (!file) {
      setVideoFile(null);
      return;
    }
    if (!isAllowedFacebookVideoFile(file.type, file.name)) {
      setFileError('Please select a valid video file (MP4, MOV, WebM, AVI, or 3GP).');
      return;
    }
    if (file.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      setFileError('File exceeds 200 MB upload cap. For larger videos, switch to "Video URL" mode.');
      return;
    }
    setVideoFile(file);
  };

  const filteredPages = useMemo(() => {
    const q = pageSearch.trim().toLowerCase();
    if (!q) return activePages;
    return activePages.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.fbPageId.includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [activePages, pageSearch]);

  const togglePage = (id: string) => {
    setHasCustomizedSelection(true);
    setSelectedIds((prev) => {
      const base = hasCustomizedSelection ? prev : activePages.map((p) => p._id);
      return base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
    });
  };

  const selectAllActive = () => {
    setHasCustomizedSelection(true);
    setSelectedIds(activePages.map((p) => p._id));
  };

  const selectConnectedOnly = () => {
    setHasCustomizedSelection(true);
    setSelectedIds(activePages.filter((p) => p.lastStatus === 'connected').map((p) => p._id));
  };

  const clearSelection = () => {
    setHasCustomizedSelection(true);
    setSelectedIds([]);
  };

  const readiness = useMemo(() => {
    if (isEditing) {
      return {
        hasTitle: title.trim().length >= 3,
        hasVideo: true,
        hasPages: true,
      };
    }
    return {
      hasTitle: title.trim().length >= 3,
      hasVideo: sourceMode === 'upload' ? Boolean(videoFile) : /^https?:\/\//i.test(videoUrl.trim()),
      hasPages: effectiveSelectedIds.length > 0,
    };
  }, [isEditing, title, sourceMode, videoFile, videoUrl, effectiveSelectedIds.length]);

  const canSubmit = readiness.hasTitle && readiness.hasVideo && readiness.hasPages && !isPublishing;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishingLockRef.current || isPublishing) return;

    if (!readiness.hasTitle) {
      onFeedback({ type: 'error', message: 'Enter a video title (at least 3 characters).' });
      return;
    }

    if (isEditing && editingBroadcast) {
      publishingLockRef.current = true;
      setIsPublishing(true);
      try {
        const res = await apiRequest<IFacebookVideoBroadcast>(
          `/facebook-publisher/history/${encodeURIComponent(editingBroadcast._id)}`,
          {
            method: 'PUT',
            body: JSON.stringify({
              title: title.trim(),
              description: description.trim(),
              category,
            }),
          },
        );
        if (res.success && res.data) {
          setLatestBroadcast(res.data);
          clearComposer();
          onUpdateSuccess?.(res.data);
          onFeedback({
            type: 'success',
            message: res.message || 'Updated video title & caption on Facebook.',
          });
        } else {
          onFeedback({
            type: 'error',
            message: res.message || 'Could not update video metadata on Facebook.',
          });
        }
      } catch (err: any) {
        onFeedback({ type: 'error', message: err?.message || 'Update failed.' });
      } finally {
        publishingLockRef.current = false;
        setIsPublishing(false);
      }
      return;
    }

    if (!readiness.hasVideo) {
      onFeedback({
        type: 'error',
        message:
          sourceMode === 'upload'
            ? 'Please choose a video file to upload.'
            : 'Please enter a valid public HTTPS video URL.',
      });
      return;
    }
    if (!readiness.hasPages) {
      onFeedback({ type: 'error', message: 'Select at least one active Facebook page.' });
      return;
    }

    publishingLockRef.current = true;
    setIsPublishing(true);
    onFeedback(null);

    try {
      let res: { success: boolean; data?: IFacebookVideoBroadcast; message?: string };

      if (sourceMode === 'upload' && videoFile) {
        const formData = new FormData();
        formData.append('title', title.trim());
        formData.append('description', description.trim());
        formData.append('category', category);
        formData.append('status', postStatus);
        formData.append('autoSubmit', String(autoSubmit));
        formData.append('pageConfigIds', JSON.stringify(effectiveSelectedIds));
        formData.append('idempotencyKey', idempotencyKeyRef.current);
        if (creditWorkerId) formData.append('creditWorkerId', creditWorkerId);
        formData.append('videoFile', videoFile);

        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        const response = await fetch('/api/facebook-publisher/publish', {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          credentials: 'include',
          body: formData,
        });
        res = await response.json().catch(() => ({
          success: false,
          message: `Upload failed with status ${response.status}`,
        }));
      } else {
        res = await apiRequest<IFacebookVideoBroadcast>('/facebook-publisher/publish', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim(),
            category,
            videoUrl: videoUrl.trim(),
            thumbnailUrl: thumbnailUrl.trim() || '',
            status: postStatus,
            pageConfigIds: effectiveSelectedIds,
            autoSubmit,
            creditWorkerId: creditWorkerId || null,
            idempotencyKey: idempotencyKeyRef.current,
          }),
        });
      }

      if (res.data) {
        setLatestBroadcast(res.data);
      }

      if (res.success && res.data) {
        clearComposer();
        onBroadcastSuccess(res.data);
        onFeedback({
          type: 'success',
          message:
            res.message ||
            `Published video to ${res.data.publishedCount}/${res.data.totalPages} Facebook pages.`,
        });
      } else {
        onFeedback({
          type: 'error',
          message: res.message || 'Could not publish video to Facebook pages.',
        });
      }
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: err?.message || 'Unexpected error while publishing video.',
      });
    } finally {
      publishingLockRef.current = false;
      setIsPublishing(false);
    }
  };

  const selectedRatio =
    activePages.length > 0
      ? Math.round((effectiveSelectedIds.length / activePages.length) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Studio Editor */}
        <section className="space-y-5 lg:col-span-7">
          {isEditing && editingBroadcast && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/90 bg-indigo-50/90 px-4 py-3 text-xs text-indigo-950">
              <div>
                <p className="font-bold">Editing existing video broadcast</p>
                <p className="mt-0.5 text-indigo-800/80">
                  Updates title &amp; caption directly on Facebook without re-uploading the video.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearComposer();
                  onCancelEdit?.();
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 font-bold text-indigo-700 hover:bg-indigo-100/60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Cancel Edit</span>
              </button>
            </div>
          )}

          <div className="rounded-[24px] border border-slate-200/80 bg-white/95 p-5 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.16)] backdrop-blur-xl sm:p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2.5">
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-slate-950">
                  {isEditing ? 'Update Video Details' : 'Video Studio'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEditing
                    ? 'Edit title, caption, or category for all posted Facebook videos.'
                    : 'Upload one video once and publish it across all selected Facebook pages automatically.'}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#1877F2]">
                <Film className="h-3.5 w-3.5 shrink-0" />
                <span>Meta Graph API</span>
              </span>
            </div>

            <div className="space-y-4">
              {/* Video Source Switcher */}
              {!isEditing && (
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Video Source</span>
                    <div className="inline-flex rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setSourceMode('upload')}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                          sourceMode === 'upload'
                            ? 'bg-white text-[#14213D] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Upload className="h-3 w-3" />
                        <span>Upload File</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSourceMode('url')}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                          sourceMode === 'url'
                            ? 'bg-white text-[#14213D] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Link2 className="h-3 w-3" />
                        <span>Video URL</span>
                      </button>
                    </div>
                  </div>

                  {sourceMode === 'upload' ? (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingVideo(true);
                      }}
                      onDragLeave={() => setIsDraggingVideo(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingVideo(false);
                        const dropped = e.dataTransfer.files?.[0] || null;
                        handleVideoFileSelect(dropped);
                      }}
                      className={`rounded-2xl border-2 border-dashed p-5 text-center transition ${
                        isDraggingVideo
                          ? 'border-[#1877F2] bg-blue-50/70'
                          : 'border-slate-200 bg-slate-50/70 hover:border-blue-300'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="video/mp4,video/quicktime,video/webm,video/x-msvideo,video/3gpp,.mp4,.mov,.webm,.avi,.3gp"
                        onChange={(e) => handleVideoFileSelect(e.target.files?.[0] || null)}
                        className="sr-only"
                        id="fb-video-file-input"
                      />

                      {videoFile && videoPreviewUrl ? (
                        <div className="space-y-3 text-left">
                          <video
                            src={videoPreviewUrl}
                            controls
                            className="mx-auto max-h-56 w-full rounded-xl bg-slate-950 object-contain"
                          />
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                            <div className="min-w-0">
                              <p className="truncate font-bold text-slate-900">{videoFile.name}</p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                {formatFileSize(videoFile.size)} · Ready to publish
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label="Remove selected video"
                              onClick={() => handleVideoFileSelect(null)}
                              className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label
                          htmlFor="fb-video-file-input"
                          className="flex cursor-pointer flex-col items-center gap-2 py-2"
                        >
                          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-[#1877F2]">
                            <Upload className="h-5 w-5" />
                          </span>
                          <span className="text-sm font-bold text-slate-900">
                            Drop your video here or click to browse
                          </span>
                          <span className="text-xs text-slate-500">
                            Supports MP4, MOV, WebM, AVI (up to 200 MB). Use Video URL for larger files.
                          </span>
                        </label>
                      )}
                      {fileError && (
                        <p className="mt-2 text-xs font-semibold text-rose-600">{fileError}</p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="fb-video-url"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Direct HTTPS Video URL (MP4 / CDN link)
                        </label>
                        <input
                          id="fb-video-url"
                          type="url"
                          value={videoUrl}
                          onChange={(e) => setVideoUrl(e.target.value)}
                          placeholder="https://cdn.example.com/videos/news-report.mp4"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-2 focus:ring-[#1877F2]/15"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="fb-video-thumb"
                          className="mb-1.5 block text-xs font-bold text-slate-700"
                        >
                          Custom Thumbnail URL <span className="font-normal text-slate-400">(optional)</span>
                        </label>
                        <input
                          id="fb-video-thumb"
                          type="url"
                          value={thumbnailUrl}
                          onChange={(e) => setThumbnailUrl(e.target.value)}
                          placeholder="https://cdn.example.com/thumbs/cover.jpg"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-2 focus:ring-[#1877F2]/15"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Title */}
              <div>
                <label
                  htmlFor="fb-video-title"
                  className="mb-1.5 block text-xs font-bold text-slate-700"
                >
                  Video Title
                </label>
                <input
                  id="fb-video-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter a clear Bangla or English headline for the video..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-2 focus:ring-[#1877F2]/15"
                />
              </div>

              {/* Description / Caption */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="fb-video-description"
                    className="text-xs font-bold text-slate-700"
                  >
                    Caption &amp; Hashtags
                  </label>
                  <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                    {description.length} / 5000
                  </span>
                </div>
                <textarea
                  id="fb-video-description"
                  rows={5}
                  maxLength={5000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Write your Facebook video caption, news summary, source link, and #hashtags..."
                  className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-2 focus:ring-[#1877F2]/15"
                />
              </div>

              {/* Category / Status / Credit Worker */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="fb-video-category"
                    className="mb-1.5 block text-xs font-bold text-slate-700"
                  >
                    Video Category
                  </label>
                  <select
                    id="fb-video-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-2 focus:ring-[#1877F2]/15"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {!isEditing && (
                  <div>
                    <label
                      htmlFor="fb-video-status"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Publish Mode
                    </label>
                    <select
                      id="fb-video-status"
                      value={postStatus}
                      onChange={(e) => setPostStatus(e.target.value as 'publish' | 'draft')}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-2 focus:ring-[#1877F2]/15"
                    >
                      <option value="publish">Publish Immediately</option>
                      <option value="draft">Save as Draft on Page</option>
                    </select>
                  </div>
                )}
              </div>

              {!isEditing && (
                <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={autoSubmit}
                      onChange={(e) => setAutoSubmit(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1877F2] focus:ring-[#1877F2]"
                    />
                    <span className="text-xs">
                      <span className="block font-bold text-slate-900">
                        Auto-submit video links
                      </span>
                      <span className="text-slate-500">
                        Every live video URL is saved straight to All Videos.
                      </span>
                    </span>
                  </label>

                  {isAdminOrManager && workers.length > 0 && (
                    <div>
                      <label
                        htmlFor="fb-credit-worker"
                        className="mb-1 block text-xs font-bold text-slate-700"
                      >
                        Credit Worker (optional)
                      </label>
                      <select
                        id="fb-credit-worker"
                        value={creditWorkerId}
                        onChange={(e) => setCreditWorkerId(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-[#1877F2]"
                      >
                        <option value="">Myself</option>
                        {workers.map((w) => {
                          const id = w._id || w.id || '';
                          return (
                            <option key={id} value={id}>
                              {w.name}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Right Sticky Target Pages Panel */}
        <aside className="lg:col-span-5">
          <div className="sticky top-6 space-y-4 rounded-[24px] border border-slate-200/80 bg-white/95 p-5 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.16)] backdrop-blur-xl sm:p-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-slate-950">
                  Target Facebook Pages
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {effectiveSelectedIds.length} of {activePages.length} active pages selected
                </p>
              </div>
              <button
                type="button"
                onClick={onManagePages}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 whitespace-nowrap"
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Manage</span>
              </button>
            </div>

            {!isEditing && (
              <>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#1877F2] to-[#4E6BFF] transition-all duration-200"
                    style={{ width: `${selectedRatio}%` }}
                  />
                </div>

                {activePages.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={pageSearch}
                        onChange={(e) => setPageSearch(e.target.value)}
                        placeholder="Filter pages..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#1877F2] focus:bg-white"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={selectAllActive}
                        className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-50"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={selectConnectedOnly}
                        className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700 hover:bg-emerald-100/70"
                      >
                        Connected Only
                      </button>
                      <button
                        type="button"
                        onClick={clearSelection}
                        className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-500 hover:bg-slate-50"
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                )}

                {activePages.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-8 text-center">
                    <p className="text-xs font-bold text-slate-800">
                      No Facebook Pages connected yet
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Add your 6 Facebook Pages with their Page ID &amp; Page Access Token to start auto-posting videos.
                    </p>
                    <button
                      type="button"
                      onClick={onManagePages}
                      className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#1877F2] px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#166FE5]"
                    >
                      <span>Connect 6 Facebook Pages</span>
                    </button>
                  </div>
                ) : (
                  <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
                    {filteredPages.map((page) => {
                      const checked = effectiveSelectedIds.includes(page._id);
                      const statusColor =
                        page.lastStatus === 'connected'
                          ? 'text-emerald-700'
                          : page.lastStatus === 'error'
                            ? 'text-rose-700'
                            : 'text-slate-500';
                      return (
                        <label
                          key={page._id}
                          className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition ${
                            checked
                              ? 'border-blue-200 bg-blue-50/60'
                              : 'border-slate-200/80 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePage(page._id)}
                              className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#1877F2] focus:ring-[#1877F2]"
                            />
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-[11px] font-black text-white">
                              {getPageInitials(page.name)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {page.name}
                              </p>
                              <p className="truncate text-[11px] text-slate-500 tabular-nums">
                                ID: {page.fbPageId}
                              </p>
                            </div>
                          </div>
                          <span className={`shrink-0 text-[11px] font-semibold ${statusColor}`}>
                            {page.lastStatus === 'connected'
                              ? 'Ready'
                              : page.lastStatus === 'error'
                                ? 'Check token'
                                : 'Untested'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* Readiness Checklist */}
            <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-[11px] font-semibold text-slate-600">
              <p className="flex items-center gap-1.5">
                {readiness.hasTitle ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span>Video title entered</span>
              </p>
              {!isEditing && (
                <>
                  <p className="flex items-center gap-1.5">
                    {readiness.hasVideo ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>
                      {sourceMode === 'upload' ? 'Video file selected' : 'Public HTTPS video URL added'}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    {readiness.hasPages ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>At least 1 Facebook Page selected</span>
                  </p>
                </>
              )}
            </div>

            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-5 py-3 text-sm font-extrabold text-white shadow-[0_14px_30px_-10px_rgba(24,119,242,0.55)] transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55"
            >
              {isPublishing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>
                    {isEditing
                      ? 'Updating on Facebook...'
                      : `Publishing to ${effectiveSelectedIds.length} page${effectiveSelectedIds.length === 1 ? '' : 's'}...`}
                  </span>
                </>
              ) : isEditing ? (
                <>
                  <Save className="h-4 w-4" />
                  <span>Update Video Details</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>
                    Publish Video to {effectiveSelectedIds.length} Page
                    {effectiveSelectedIds.length === 1 ? '' : 's'}
                  </span>
                </>
              )}
            </button>
          </div>
        </aside>
      </form>

      {/* Latest Broadcast Results */}
      {latestBroadcast && (
        <section
          aria-label="Latest video broadcast results"
          className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white/95 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.18)] backdrop-blur-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 bg-gradient-to-b from-slate-50/90 to-white px-5 py-4 sm:px-6">
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-slate-950">
                Video Broadcast Results: {latestBroadcast.title}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {latestBroadcast.publishedCount} of {latestBroadcast.totalPages} published
                <span aria-hidden="true"> · </span>
                <span className="font-semibold text-emerald-700">
                  {latestBroadcast.submittedCount} auto-submitted
                </span>
                <span aria-hidden="true"> · </span>
                <span className={latestBroadcast.failedCount > 0 ? 'font-semibold text-rose-700' : ''}>
                  {latestBroadcast.failedCount} failed
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onEditLatest &&
                latestBroadcast.publishedCount > 0 &&
                canUserEditFacebookVideoBroadcast(
                  { id: currentUserId || '', role: currentUserRole || '' },
                  latestBroadcast,
                ) && (
                  <button
                    type="button"
                    onClick={() => onEditLatest(latestBroadcast)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-[#2D49D8] transition hover:bg-indigo-100/70 whitespace-nowrap"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Title &amp; Caption</span>
                  </button>
                )}
              <Link
                href="/submissions/videos"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#1877F2] to-[#2D49D8] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95 whitespace-nowrap"
              >
                <span>View All Videos</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                  <th className="py-3 pl-5 pr-4 sm:pl-6">Facebook Page</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Video Link</th>
                  <th className="py-3 pr-5 sm:pr-6">NewsWork Auto-Submit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestBroadcast.results.map((item) => (
                  <tr key={item.pageConfigId} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-5 pr-4 font-semibold text-slate-900 sm:pl-6">
                      {item.pageName}
                    </td>
                    <td className="py-3 pr-4">
                      {item.publishSuccess ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.fbStatus === 'draft' ? 'Draft' : 'Published'}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{item.publishError || 'Failed'}</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {item.publishedUrl ? (
                        <a
                          href={item.publishedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-[280px] items-center gap-1 truncate font-medium text-[#1877F2] hover:underline"
                        >
                          <span className="truncate">{item.publishedUrl}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-5 sm:pr-6">
                      <span className={item.submitSuccess ? 'font-semibold text-emerald-700' : 'text-slate-600'}>
                        {item.submitMessage || (item.submitSuccess ? 'Submitted' : 'Not submitted')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
