'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_FEATURED_IMAGE_BYTES,
  canUserEditWordPressBroadcast,
  filterBanglaWordPressCategories,
  mergeUniqueWordPressCategories,
  sanitizeWordPressArticleHtml,
  type IWordPressBroadcast,
  type IWordPressSite,
} from '@newswork/shared';
import { Link } from '@/i18n/routing';
import { apiRequest } from '@/lib/api';
import { RichArticleEditor } from './RichArticleEditor';
import {
  WordPressPublishInlineCard,
  WordPressPublishOverlay,
  type WordPressPublishPhase,
} from './WordPressPublishOverlay';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Smartphone,
  Trash2,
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

interface WordPressComposerProps {
  sites: IWordPressSite[];
  workers: WorkerOption[];
  currentUserId?: string;
  currentUserRole?: string;
  isAdminOrManager: boolean;
  isSyncingCategories: boolean;
  editingBroadcast?: IWordPressBroadcast | null;
  deletingBroadcastId?: string | null;
  lastDeleteResult?: {
    deletedId: string;
    removedBroadcast: boolean;
    broadcast?: IWordPressBroadcast | null;
    nonce: number;
  } | null;
  onCancelEdit?: () => void;
  onEditLatest?: (broadcast: IWordPressBroadcast) => void;
  onDeleteLatest?: (broadcast: IWordPressBroadcast) => void;
  onSyncAllCategories: () => Promise<void>;
  onManageSites: () => void;
  onBroadcastSuccess: (broadcast: IWordPressBroadcast) => void;
  onUpdateSuccess?: (broadcast: IWordPressBroadcast) => void;
  onFeedback: (feedback: { type: 'success' | 'error'; message: string } | null) => void;
}

function formatHost(siteUrl: string): string {
  try {
    return new URL(siteUrl).hostname.replace(/^www\./i, '');
  } catch {
    return siteUrl;
  }
}

function formatHealthText(status?: string): string {
  if (status === 'connected') return 'Connected';
  if (status === 'error') return 'Attention';
  return 'Not tested';
}

function getSiteInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'WP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const SUPPORTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

async function optimizeOversizedImage(file: File): Promise<{ dataUrl: string; byteLength: number }> {
  const originalDataUrl = await readFileAsDataUrl(file);
  const originalBytes = estimateBase64Bytes(originalDataUrl);
  if (originalBytes > 0 && originalBytes <= MAX_FEATURED_IMAGE_BYTES) {
    return { dataUrl: originalDataUrl, byteLength: originalBytes };
  }

  if (file.type === 'image/gif') {
    throw new Error('GIF files must be 3 MB or smaller');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = originalDataUrl;
  });

  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const targetWidth = Math.max(1, Math.round((img.width || 1200) * scale));
  const targetHeight = Math.max(1, Math.round((img.height || 800) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image must be 3 MB or smaller');
  }
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  for (const quality of [0.86, 0.72, 0.58]) {
    const compressedUrl = canvas.toDataURL('image/jpeg', quality);
    const compressedBytes = estimateBase64Bytes(compressedUrl);
    if (compressedBytes > 0 && compressedBytes <= MAX_FEATURED_IMAGE_BYTES) {
      return { dataUrl: compressedUrl, byteLength: compressedBytes };
    }
  }

  throw new Error('Image must be 3 MB or smaller');
}

export function WordPressComposer({
  sites,
  workers,
  currentUserId,
  currentUserRole,
  isAdminOrManager,
  isSyncingCategories,
  editingBroadcast = null,
  deletingBroadcastId = null,
  lastDeleteResult = null,
  onCancelEdit,
  onEditLatest,
  onDeleteLatest,
  onSyncAllCategories,
  onManageSites,
  onBroadcastSuccess,
  onUpdateSuccess,
  onFeedback,
}: WordPressComposerProps) {
  const isEditing = Boolean(editingBroadcast);
  const editingPublishedSites = useMemo(() => {
    if (!editingBroadcast) return [];
    return editingBroadcast.results.filter(
      (r) => r.publishSuccess || r.wpPostId || r.publishedUrl,
    );
  }, [editingBroadcast]);
  const activeSites = useMemo(() => sites.filter((site) => site.active), [sites]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    activeSites.map((s) => s._id),
  );
  const [hasCustomizedSelection, setHasCustomizedSelection] = useState(false);

  const effectiveSelectedIds = useMemo(() => {
    if (!hasCustomizedSelection) {
      return activeSites.map((s) => s._id);
    }
    const activeSet = new Set(activeSites.map((s) => s._id));
    return selectedIds.filter((id) => activeSet.has(id));
  }, [activeSites, hasCustomizedSelection, selectedIds]);

  const [siteSearch, setSiteSearch] = useState('');
  const [siteStatusFilter, setSiteStatusFilter] = useState<'all' | 'connected' | 'attention'>('all');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>('');
  const [postStatus, setPostStatus] = useState<'publish' | 'draft'>('publish');
  const [tagsText, setTagsText] = useState('');
  const [featuredImageUrl, setFeaturedImageUrl] = useState('');
  const [featuredImageData, setFeaturedImageData] = useState('');
  const [featuredImageName, setFeaturedImageName] = useState('');
  const [featuredImageBytes, setFeaturedImageBytes] = useState(0);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [imagePreviewError, setImagePreviewError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [content, setContent] = useState('');
  const [editorResetKey, setEditorResetKey] = useState(0);
  const [removeExistingFeaturedImage, setRemoveExistingFeaturedImage] = useState(false);
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [creditWorkerId, setCreditWorkerId] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishOverlayMinimized, setPublishOverlayMinimized] = useState(false);
  const [publishPhase, setPublishPhase] = useState<WordPressPublishPhase>('preparing');
  const [publishElapsedSeconds, setPublishElapsedSeconds] = useState(0);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [latestBroadcast, setLatestBroadcast] = useState<IWordPressBroadcast | null>(null);
  const draftLoadedRef = useRef(false);
  const publishingLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>('');
  const lastLoadedEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!lastDeleteResult) return;
    setLatestBroadcast((prev) => {
      if (!prev || prev._id !== lastDeleteResult.deletedId) return prev;
      return lastDeleteResult.removedBroadcast
        ? null
        : lastDeleteResult.broadcast ?? prev;
    });
  }, [lastDeleteResult]);

  const clearComposerFields = () => {
    setTitle('');
    setContent('');
    setTagsText('');
    setFeaturedImageUrl('');
    setFeaturedImageData('');
    setFeaturedImageName('');
    setFeaturedImageBytes(0);
    setImageUploadError(null);
    setImagePreviewError(false);
    setRemoveExistingFeaturedImage(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setEditorResetKey((k) => k + 1);
    idempotencyKeyRef.current =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `wp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('newswork_wp_composer_draft');
    }
  };

  // Populate composer when entering edit mode for an existing broadcast
  useEffect(() => {
    if (!editingBroadcast) {
      if (lastLoadedEditIdRef.current !== null) {
        lastLoadedEditIdRef.current = null;
      }
      return;
    }
    if (lastLoadedEditIdRef.current === editingBroadcast._id) return;
    lastLoadedEditIdRef.current = editingBroadcast._id;
    setTitle(editingBroadcast.title || '');
    setContent(editingBroadcast.content || '');
    setCategory(editingBroadcast.category || '');
    setPostStatus(editingBroadcast.status || 'publish');
    setTagsText(Array.isArray(editingBroadcast.tags) ? editingBroadcast.tags.join(', ') : '');
    setFeaturedImageUrl(editingBroadcast.featuredImageUrl || '');
    setFeaturedImageData('');
    setFeaturedImageName('');
    setFeaturedImageBytes(0);
    setImageUploadError(null);
    setImagePreviewError(false);
    setRemoveExistingFeaturedImage(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    setEditorResetKey((k) => k + 1);
  }, [editingBroadcast]);

  // Restore saved local draft on initial mount (only when not editing an existing post)
  useEffect(() => {
    if (draftLoadedRef.current || typeof window === 'undefined') return;
    draftLoadedRef.current = true;
    if (editingBroadcast) return;
    try {
      const saved = window.localStorage.getItem('newswork_wp_composer_draft');
      if (!saved) return;
      const parsed = JSON.parse(saved) as {
        title?: string;
        content?: string;
        tagsText?: string;
        featuredImageUrl?: string;
      };
      if (parsed.title) setTitle(parsed.title);
      if (parsed.content) setContent(parsed.content);
      if (parsed.tagsText) setTagsText(parsed.tagsText);
      if (parsed.featuredImageUrl) setFeaturedImageUrl(parsed.featuredImageUrl);
    } catch {
      // Ignore malformed draft
    }
  }, [editingBroadcast]);

  // Reset idempotencyKey whenever the article payload or target sites change
  useEffect(() => {
    if (isEditing) return;
    idempotencyKeyRef.current =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `wp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }, [isEditing, title, content, category, postStatus, tagsText, featuredImageUrl, featuredImageData, effectiveSelectedIds]);

  // Auto-save local draft while typing (never overwrite draft while editing a published post)
  useEffect(() => {
    if (!draftLoadedRef.current || isEditing || typeof window === 'undefined') return;
    try {
      if (!title.trim() && !content.replace(/<[^>]*>/g, '').trim() && !tagsText.trim() && !featuredImageUrl.trim()) {
        window.localStorage.removeItem('newswork_wp_composer_draft');
        return;
      }
      window.localStorage.setItem(
        'newswork_wp_composer_draft',
        JSON.stringify({
          title,
          content,
          tagsText,
          featuredImageUrl,
        }),
      );
    } catch {
      // Ignore storage quota issues
    }
  }, [isEditing, title, content, tagsText, featuredImageUrl]);

  useEffect(() => {
    if (!previewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewOpen]);

  const targetSitesForOverlay = useMemo(
    () =>
      isEditing
        ? editingPublishedSites.map((item) => ({
            id: item.siteId,
            name: item.siteName,
            host: formatHost(item.siteUrl),
          }))
        : activeSites
            .filter((site) => effectiveSelectedIds.includes(site._id))
            .map((site) => ({
              id: site._id,
              name: site.name,
              host: formatHost(site.siteUrl),
            })),
    [isEditing, editingPublishedSites, activeSites, effectiveSelectedIds],
  );

  // Track elapsed publishing duration and smooth stage transitions while request is in flight
  useEffect(() => {
    if (!isPublishing) {
      setPublishOverlayMinimized(false);
      setPublishPhase('preparing');
      setPublishElapsedSeconds(0);
      return;
    }

    const startedAt = Date.now();
    setPublishOverlayMinimized(false);
    setPublishPhase('preparing');
    setPublishElapsedSeconds(0);

    const publishTimer = window.setTimeout(() => {
      setPublishPhase('publishing');
    }, 850);

    const submittingDelay = Math.min(14000, Math.max(4500, targetSitesForOverlay.length * 650));
    const submitTimer = window.setTimeout(() => {
      setPublishPhase('submitting');
    }, submittingDelay);

    const elapsedInterval = window.setInterval(() => {
      setPublishElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    return () => {
      window.clearTimeout(publishTimer);
      window.clearTimeout(submitTimer);
      window.clearInterval(elapsedInterval);
    };
  }, [isPublishing, targetSitesForOverlay.length]);

  const filteredActiveSites = useMemo(() => {
    const q = siteSearch.trim().toLowerCase();
    return activeSites.filter((s) => {
      if (siteStatusFilter === 'connected' && s.lastStatus !== 'connected') return false;
      if (siteStatusFilter === 'attention' && s.lastStatus === 'connected') return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.siteUrl.toLowerCase().includes(q);
    });
  }, [activeSites, siteSearch, siteStatusFilter]);

  const availableCategories = useMemo(
    () =>
      filterBanglaWordPressCategories(
        mergeUniqueWordPressCategories(
          [],
          sites.map((s) => s.categories),
        ),
      ),
    [sites],
  );

  useEffect(() => {
    if (isEditing && category) return;
    if (availableCategories.length === 0) {
      if (category !== '') {
        setCategory('');
      }
      return;
    }
    if (!availableCategories.includes(category)) {
      setCategory(availableCategories[0]);
    }
  }, [availableCategories, category, isEditing]);

  const { wordCount, charCount } = useMemo(() => {
    const stripped = content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      wordCount: stripped ? stripped.split(/\s+/).length : 0,
      charCount: stripped.length,
    };
  }, [content]);

  const parsedTags = useMemo(
    () =>
      tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    [tagsText],
  );

  const handleResetComposer = () => {
    clearComposerFields();
    onFeedback(null);
    if (isEditing && onCancelEdit) {
      lastLoadedEditIdRef.current = null;
      onCancelEdit();
    }
  };

  const toggleSite = (siteId: string) => {
    const current = new Set(effectiveSelectedIds);
    if (current.has(siteId)) {
      current.delete(siteId);
    } else {
      current.add(siteId);
    }
    setHasCustomizedSelection(true);
    setSelectedIds(Array.from(current));
  };

  const selectAllActive = () => {
    setHasCustomizedSelection(true);
    setSelectedIds(activeSites.map((s) => s._id));
  };

  const selectConnectedOnly = () => {
    setHasCustomizedSelection(true);
    setSelectedIds(
      activeSites.filter((s) => s.lastStatus === 'connected').map((s) => s._id),
    );
  };

  const clearSelection = () => {
    setHasCustomizedSelection(true);
    setSelectedIds([]);
  };

  const connectedActiveCount = useMemo(
    () => activeSites.filter((s) => s.lastStatus === 'connected').length,
    [activeSites],
  );
  const selectionPercent =
    activeSites.length > 0
      ? Math.round((effectiveSelectedIds.length / activeSites.length) * 100)
      : 0;
  const isHeadlineReady = title.trim().length >= 5;
  const isCategoryReady = Boolean(category.trim());
  const isBodyReady = charCount >= 10;
  const isTargetsReady = isEditing
    ? editingPublishedSites.length > 0
    : effectiveSelectedIds.length > 0;

  const handleSelectedImageFile = async (file: File | null | undefined) => {
    if (!file) return;
    setImageUploadError(null);

    if (!SUPPORTED_IMAGE_TYPES.has(file.type.toLowerCase())) {
      setImageUploadError('Please upload a JPEG, PNG, WebP, or GIF image file.');
      return;
    }

    setIsProcessingImage(true);
    try {
      const processed = await optimizeOversizedImage(file);
      setFeaturedImageData(processed.dataUrl);
      setFeaturedImageName(file.name || 'featured-image.jpg');
      setFeaturedImageBytes(processed.byteLength);
      setFeaturedImageUrl('');
      setRemoveExistingFeaturedImage(false);
      setImagePreviewError(false);
    } catch (err: any) {
      setImageUploadError(err?.message || 'Could not process image file.');
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleClearUploadedImage = () => {
    setFeaturedImageData('');
    setFeaturedImageName('');
    setFeaturedImageBytes(0);
    setImageUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishingLockRef.current || isPublishing) {
      return;
    }
    onFeedback(null);

    if (!category.trim()) {
      onFeedback({
        type: 'error',
        message: 'Sync categories from your WordPress websites first, then pick a category.',
      });
      return;
    }

    if (charCount < 10) {
      onFeedback({
        type: 'error',
        message: 'Article body must contain at least 10 characters.',
      });
      return;
    }

    // ---------- EDIT / IN-PLACE UPDATE MODE (never creates duplicate posts) ----------
    if (isEditing && editingBroadcast) {
      if (editingPublishedSites.length === 0) {
        onFeedback({
          type: 'error',
          message: 'No existing published WordPress posts found to update for this broadcast.',
        });
        return;
      }

      publishingLockRef.current = true;
      setIsPublishing(true);
      try {
        const res = await apiRequest<IWordPressBroadcast>(
          `/wordpress/history/${encodeURIComponent(editingBroadcast._id)}`,
          {
            method: 'PUT',
            body: JSON.stringify({
              title: title.trim(),
              content,
              category,
              tags: parsedTags,
              featuredImageUrl: featuredImageData ? '' : featuredImageUrl.trim(),
              featuredImageData: featuredImageData || '',
              featuredImageName: featuredImageName || '',
              removeFeaturedImage:
                removeExistingFeaturedImage && !featuredImageData && !featuredImageUrl.trim(),
              status: postStatus,
            }),
          },
        );

        if (res.data) {
          setLatestBroadcast(res.data);
        }

        if (res.success && res.data) {
          lastLoadedEditIdRef.current = null;
          clearComposerFields();
          onUpdateSuccess?.(res.data);
          onFeedback({
            type: 'success',
            message:
              res.message ||
              `Updated existing post across WordPress site(s) — no duplicate post created.`,
          });
        } else {
          onFeedback({
            type: 'error',
            message:
              res.message ||
              'Could not update existing WordPress post(s). No duplicate post was created.',
          });
        }
      } catch (err: any) {
        onFeedback({
          type: 'error',
          message: err?.message || 'Unexpected error while updating WordPress post',
        });
      } finally {
        publishingLockRef.current = false;
        setIsPublishing(false);
      }
      return;
    }

    // ---------- NEW BROADCAST PUBLISH MODE ----------
    if (effectiveSelectedIds.length === 0) {
      onFeedback({
        type: 'error',
        message: 'Select at least one WordPress website before publishing.',
      });
      return;
    }

    publishingLockRef.current = true;
    setIsPublishing(true);
    try {
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `wp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      const res = await apiRequest<IWordPressBroadcast>('/wordpress/publish', {
        method: 'POST',
        body: JSON.stringify({
          title,
          content,
          category,
          tags: parsedTags,
          featuredImageUrl: featuredImageData ? '' : featuredImageUrl.trim(),
          featuredImageData: featuredImageData || '',
          featuredImageName: featuredImageName || '',
          status: postStatus,
          siteIds: effectiveSelectedIds,
          autoSubmit,
          creditWorkerId: creditWorkerId || null,
          idempotencyKey: idempotencyKeyRef.current,
        }),
      });

      if (res.data) {
        setLatestBroadcast(res.data);
      }

      if (res.success && res.data) {
        clearComposerFields();
        onBroadcastSuccess(res.data);
        window.dispatchEvent(new Event('newswork:notifications-updated'));
        onFeedback({
          type: 'success',
          message:
            res.message ||
            `Published across ${res.data.publishedCount} WordPress sites. Form cleared for your next post.`,
        });
      } else {
        onFeedback({
          type: 'error',
          message: res.message || 'Broadcast failed. Check individual site errors below.',
        });
      }
    } catch (err: any) {
      onFeedback({
        type: 'error',
        message: err?.message || 'Unexpected error during broadcast',
      });
    } finally {
      publishingLockRef.current = false;
      setIsPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handlePublish}
        className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start"
      >
        {/* Left: Article Composer */}
        <section className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white/90 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.18)] backdrop-blur-xl lg:col-span-7">
          <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-gradient-to-b from-slate-50/90 to-white px-5 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-extrabold tracking-tight text-slate-950 whitespace-nowrap">
                    {isEditing ? 'Edit Published WordPress Post' : 'Article Composer'}
                  </h2>
                  {isEditing && (
                    <span className="text-xs font-semibold text-[#2D49D8] whitespace-nowrap">
                      · In-place update
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEditing
                    ? `Updates ${editingPublishedSites.length} existing WordPress post(s) in place — zero duplicates.`
                    : 'Write once and broadcast across your checked WordPress portals.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-200 hover:bg-indigo-50/40 hover:text-[#2D49D8] whitespace-nowrap shrink-0"
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={handleResetComposer}
                aria-label={isEditing ? 'Cancel editing post' : 'Clear composer form'}
                title={isEditing ? 'Cancel edit' : 'Reset form'}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {isEditing ? <X className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
                <span>{isEditing ? 'Cancel Edit' : 'Reset'}</span>
              </button>
              <div className="flex w-fit shrink-0 items-center gap-0.5 rounded-lg border border-slate-200/90 bg-slate-100/90 p-0.5">
                <button
                  type="button"
                  onClick={() => setPostStatus('publish')}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    postStatus === 'publish'
                      ? 'bg-white text-[#172554] shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Publish Live
                </button>
                <button
                  type="button"
                  onClick={() => setPostStatus('draft')}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    postStatus === 'draft'
                      ? 'bg-white text-[#172554] shadow-xs font-bold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Save as Draft
                </button>
              </div>
              </div>
            </div>
          </div>

          <div className="space-y-4 p-5 sm:p-6">
            {isEditing && editingBroadcast && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/80 px-3.5 py-2.5 text-xs text-[#172554]">
                <div className="min-w-0">
                  <p className="font-bold">
                    Editing live post: <span className="font-extrabold">{editingBroadcast.title}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {editingBroadcast.content
                      ? 'Saving updates the exact same WordPress post ID(s) so it will not post twice.'
                      : 'This older post did not store its full body text — please paste or write the updated article body before saving.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetComposer}
                  className="cursor-pointer rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#2D49D8] hover:bg-indigo-100/60 whitespace-nowrap"
                >
                  Cancel Edit
                </button>
              </div>
            )}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="wp-post-title"
                  className="block text-xs font-semibold text-slate-700"
                >
                  News Headline / Post Title *
                </label>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                  {title.trim().length} / 300 chars
                </span>
              </div>
              <input
                id="wp-post-title"
                type="text"
                required
                minLength={5}
                maxLength={300}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Enter the news article headline..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="wp-post-category"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Category *
                  </label>
                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                      {availableCategories.length} categories
                    </span>
                    {sites.length > 0 && (
                      <button
                        type="button"
                        disabled={isSyncingCategories}
                        onClick={() => void onSyncAllCategories()}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-[#4E6BFF] hover:underline disabled:opacity-60 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw
                          className={`h-3 w-3 shrink-0 ${isSyncingCategories ? 'animate-spin' : ''}`}
                        />
                        <span>{isSyncingCategories ? 'Syncing...' : 'Sync from Sites'}</span>
                      </button>
                    )}
                  </div>
                </div>
                <select
                  id="wp-post-category"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                >
                  {availableCategories.length === 0 ? (
                    <option value={category || ''}>
                      {category
                        ? category
                        : isSyncingCategories
                          ? 'Syncing categories from connected sites...'
                          : 'No Bangla categories synced yet — click Sync from Sites'}
                    </option>
                  ) : (
                    <>
                      {isEditing && category && !availableCategories.includes(category) && (
                        <option value={category}>{category}</option>
                      )}
                      {availableCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="wp-post-tags"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Tags (Optional, comma separated)
                </label>
                <input
                  id="wp-post-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="Bangladesh, Breaking News, Dhaka"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
                {parsedTags.length > 0 && (
                  <p className="mt-1.5 truncate text-[11px] font-medium text-slate-500">
                    Tags: {parsedTags.join(' · ')}
                  </p>
                )}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="wp-featured-image"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Featured Image (Optional — Upload or Paste URL)
                </label>
                <span className="text-[11px] font-medium text-slate-500">
                  JPEG, PNG, WebP, GIF · Max 3 MB
                </span>
              </div>

              <input
                ref={fileInputRef}
                id="wp-featured-image-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => {
                  const selected = e.target.files?.[0];
                  void handleSelectedImageFile(selected);
                }}
                className="sr-only"
              />

              {featuredImageData ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
                      <img
                        src={featuredImageData}
                        alt={featuredImageName || 'Uploaded featured image preview'}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {featuredImageName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        {formatFileSize(featuredImageBytes)}
                        <span aria-hidden="true"> · </span>
                        <span className="font-medium text-emerald-700">
                          Ready to upload
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={handleClearUploadedImage}
                      aria-label="Remove uploaded featured image"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition hover:border-rose-200 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingImage(true);
                  }}
                  onDragLeave={() => setIsDraggingImage(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingImage(false);
                    const droppedFile = e.dataTransfer.files?.[0];
                    void handleSelectedImageFile(droppedFile);
                  }}
                  className={`flex flex-col gap-2.5 rounded-xl border border-dashed p-2.5 transition-colors sm:flex-row sm:items-center ${
                    isDraggingImage
                      ? 'border-[#4E6BFF] bg-blue-50/40'
                      : 'border-slate-300 bg-slate-50/40'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isProcessingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {isProcessingImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4E6BFF]" />
                    ) : (
                      <Upload className="h-3.5 w-3.5 text-[#4E6BFF]" />
                    )}
                    <span>{isProcessingImage ? 'Processing...' : 'Upload Image'}</span>
                  </button>

                  <span className="hidden text-xs text-slate-400 sm:inline" aria-hidden="true">
                    or
                  </span>

                  <input
                    id="wp-featured-image"
                    type="url"
                    value={featuredImageUrl}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setFeaturedImageUrl(nextVal);
                      setRemoveExistingFeaturedImage(
                        Boolean(isEditing && editingBroadcast?.featuredImageUrl && !nextVal.trim()),
                      );
                      setImagePreviewError(false);
                      setImageUploadError(null);
                    }}
                    placeholder="Paste image URL or drop image here"
                    className="w-full flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                  />

                  {featuredImageUrl.trim() && (
                    <div className="flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                      {!imagePreviewError ? (
                        <img
                          src={featuredImageUrl}
                          alt="Featured image preview"
                          referrerPolicy="no-referrer"
                          onError={() => setImagePreviewError(true)}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  )}
                </div>
              )}

              {imageUploadError && (
                <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                  {imageUploadError}
                </p>
              )}
            </div>

            <RichArticleEditor
              key={`wp-editor-${editorResetKey}`}
              id="wp-post-content"
              value={content}
              onChange={setContent}
              wordCount={wordCount}
              charCount={charCount}
              placeholder="Write your news report — use H2/H3 headlines, bold, colors, quotes, and lists..."
            />

            {!isEditing && (
              <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <label
                  htmlFor="wp-auto-submit"
                  className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800"
                >
                  <input
                    id="wp-auto-submit"
                    type="checkbox"
                    checked={autoSubmit}
                    onChange={(e) => setAutoSubmit(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#4E6BFF] focus:ring-[#4E6BFF]"
                  />
                  <span>
                    Auto-submit every published URL to NewsWork Submissions
                  </span>
                </label>

                {isAdminOrManager && workers.length > 0 && autoSubmit && (
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="wp-credit-worker"
                      className="text-xs font-medium text-slate-600 whitespace-nowrap"
                    >
                      Credit Worker:
                    </label>
                    <select
                      id="wp-credit-worker"
                      value={creditWorkerId}
                      onChange={(e) => setCreditWorkerId(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-[#4E6BFF]"
                    >
                      <option value="">Myself</option>
                      {workers.map((w, idx) => {
                        const workerId = String(w.id || w._id || w.email || idx);
                        return (
                          <option key={workerId} value={w.id || w._id || ''}>
                            {w.name}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3 pt-1">
              <div
                aria-label="Publishing readiness"
                className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 text-[11px] font-medium"
              >
                <span className={isHeadlineReady ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {isHeadlineReady ? '✓ Headline ready' : '○ Headline (5+ chars)'}
                </span>
                <span className={isCategoryReady ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {isCategoryReady ? '✓ Category set' : '○ Pick category'}
                </span>
                <span className={isBodyReady ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {isBodyReady ? '✓ Body ready' : '○ Article body (10+ chars)'}
                </span>
                <span className={isTargetsReady ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                  {isTargetsReady
                    ? isEditing
                      ? `✓ ${editingPublishedSites.length} linked post(s)`
                      : `✓ ${effectiveSelectedIds.length} site(s) selected`
                    : '○ Select target site'}
                </span>
              </div>

              {isPublishing && (
                <WordPressPublishInlineCard
                  targetCount={targetSitesForOverlay.length}
                  postStatus={postStatus}
                  autoSubmit={autoSubmit}
                  isEditing={isEditing}
                  phase={publishPhase}
                  elapsedSeconds={publishElapsedSeconds}
                  onExpand={() => setPublishOverlayMinimized(false)}
                />
              )}

              <button
                type="submit"
                disabled={
                  isPublishing ||
                  !category.trim() ||
                  (isEditing ? editingPublishedSites.length === 0 : effectiveSelectedIds.length === 0)
                }
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-5 py-3.5 text-sm font-bold text-white shadow-[0_12px_28px_-10px_rgba(45,73,216,0.55)] transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span>
                      {isEditing
                        ? `Updating ${editingPublishedSites.length} WordPress site(s)...`
                        : `Publishing across ${effectiveSelectedIds.length} WordPress sites...`}
                    </span>
                  </>
                ) : isEditing ? (
                  <>
                    <Save className="h-4 w-4 shrink-0" />
                    <span>
                      Update Post on {editingPublishedSites.length} WordPress Site
                      {editingPublishedSites.length === 1 ? '' : 's'} (No Duplicate)
                    </span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4 shrink-0" />
                    <span>
                      {postStatus === 'publish'
                        ? `Publish to ${effectiveSelectedIds.length} Sites${autoSubmit ? ' & Auto-Submit' : ''}`
                        : `Save Draft to ${effectiveSelectedIds.length} Sites`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* Right: Target Websites Selector */}
        <aside className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white/90 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.18)] backdrop-blur-xl lg:sticky lg:top-6 lg:col-span-5">
          <div className="border-b border-slate-200/80 bg-gradient-to-b from-slate-50/90 to-white px-5 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-slate-950">
                  {isEditing ? 'Linked WordPress Posts' : 'Target Websites'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {isEditing
                    ? `${editingPublishedSites.length} existing post(s) locked for update`
                    : `${effectiveSelectedIds.length} of ${activeSites.length} active sites selected`}
                </p>
              </div>
              {isAdminOrManager && !isEditing && (
                <button
                  type="button"
                  onClick={onManageSites}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-200 hover:bg-indigo-50/40 hover:text-[#2D49D8] whitespace-nowrap shrink-0"
                >
                  <Settings2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Manage Sites</span>
                </button>
              )}
            </div>
            {!isEditing && activeSites.length > 0 && (
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] transition-all duration-200"
                  style={{ width: `${selectionPercent}%` }}
                />
              </div>
            )}
          </div>

          <div className="p-5 sm:p-6">

          {isEditing && editingBroadcast ? (
            <div className="space-y-3">
              <p className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs font-medium text-emerald-800">
                To prevent duplicate posting, edits only update the exact WordPress post IDs created during this broadcast.
              </p>
              <div className="max-h-[470px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white">
                {editingPublishedSites.map((item) => (
                  <div
                    key={item.siteId}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {item.siteName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 tabular-nums">
                        {formatHost(item.siteUrl)}
                        {item.wpPostId ? ` · Post ID #${item.wpPostId}` : ' · Existing post'}
                      </p>
                    </div>
                    {item.publishedUrl ? (
                      <a
                        href={item.publishedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#4E6BFF] hover:underline"
                      >
                        <span>View</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="shrink-0 text-[11px] font-medium text-emerald-700">
                        Locked
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : activeSites.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-slate-800">
                No active WordPress websites connected yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Add your 17 WordPress sites once (individually or via bulk import) to publish everywhere in one click.
              </p>
              {isAdminOrManager && (
                <button
                  type="button"
                  onClick={onManageSites}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#3D59E8] whitespace-nowrap"
                >
                  <span>Connect WordPress Sites</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setSiteStatusFilter('all')}
                    className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                      siteStatusFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All ({activeSites.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSiteStatusFilter('connected')}
                    className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                      siteStatusFilter === 'connected'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Connected ({activeSites.filter((s) => s.lastStatus === 'connected').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSiteStatusFilter('attention')}
                    className={`cursor-pointer rounded-md px-2.5 py-1 transition-colors whitespace-nowrap ${
                      siteStatusFilter === 'attention'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Needs Check ({activeSites.filter((s) => s.lastStatus !== 'connected').length})
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {connectedActiveCount > 0 && connectedActiveCount < activeSites.length && (
                    <button
                      type="button"
                      onClick={selectConnectedOnly}
                      className="cursor-pointer rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 whitespace-nowrap shrink-0"
                    >
                      Connected Only
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={selectAllActive}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  aria-label="Filter target WordPress websites"
                  value={siteSearch}
                  onChange={(e) => setSiteSearch(e.target.value)}
                  placeholder="Filter websites by name or domain..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-800 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/15"
                />
              </div>

              <div className="max-h-[480px] divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200/80 bg-white">
                {filteredActiveSites.map((site) => {
                  const checked = effectiveSelectedIds.includes(site._id);
                  const checkboxId = `target-wp-site-${site._id}`;
                  const catCount = filterBanglaWordPressCategories(site.categories).length;
                  return (
                    <label
                      key={site._id}
                      htmlFor={checkboxId}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                        checked ? 'bg-indigo-50/55 hover:bg-indigo-50/75' : 'bg-white hover:bg-slate-50/90'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <input
                          id={checkboxId}
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSite(site._id)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-[#2D49D8] focus:ring-[#4E6BFF]"
                        />
                        <span
                          aria-hidden="true"
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold ${
                            checked
                              ? 'bg-[#2D49D8] text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {getSiteInitials(site.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {site.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500 tabular-nums">
                            {formatHost(site.siteUrl)}
                            <span aria-hidden="true"> · </span>
                            <span
                              className={
                                site.lastStatus === 'connected'
                                  ? 'text-emerald-700 font-semibold'
                                  : site.lastStatus === 'error'
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-slate-500'
                              }
                            >
                              {formatHealthText(site.lastStatus)}
                            </span>
                            {catCount > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span>{catCount} cat.</span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <span className="hidden shrink-0 truncate max-w-[110px] text-[11px] font-medium text-slate-400 2xl:inline">
                        {site.linkedNewspaperName || 'Auto portal'}
                      </span>
                    </label>
                  );
                })}
                {filteredActiveSites.length === 0 && (
                  <p className="px-4 py-6 text-center text-xs text-slate-500">
                    No websites match your filter.
                  </p>
                )}
              </div>
            </div>
          )}
          </div>
        </aside>
      </form>

      {/* Latest Broadcast Results */}
      {latestBroadcast && (
        <section
          aria-label="Latest broadcast results"
          className="overflow-hidden rounded-[24px] border border-slate-200/80 bg-white/90 shadow-[0_16px_44px_-24px_rgba(30,64,175,0.18)] backdrop-blur-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 bg-gradient-to-b from-slate-50/90 to-white px-5 py-4 sm:px-6">
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-slate-950">
                Broadcast Results: {latestBroadcast.title}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                {latestBroadcast.publishedCount} of {latestBroadcast.totalSites} published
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
                canUserEditWordPressBroadcast(
                  { id: currentUserId || '', role: currentUserRole || '' },
                  latestBroadcast,
                ) && (
                  <button
                    type="button"
                    disabled={deletingBroadcastId === latestBroadcast._id}
                    onClick={() => onEditLatest(latestBroadcast)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-[#2D49D8] transition hover:bg-indigo-100/70 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5 shrink-0" />
                    <span>Edit This Post</span>
                  </button>
                )}
              {onDeleteLatest &&
                canUserEditWordPressBroadcast(
                  { id: currentUserId || '', role: currentUserRole || '' },
                  latestBroadcast,
                ) && (
                  <button
                    type="button"
                    disabled={deletingBroadcastId === latestBroadcast._id}
                    onClick={() => onDeleteLatest(latestBroadcast)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 hover:border-rose-300 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {deletingBroadcastId === latestBroadcast._id ? 'Deleting...' : 'Delete Post'}
                    </span>
                  </button>
                )}
              <Link
                href="/submissions/news"
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:opacity-95 whitespace-nowrap shrink-0"
              >
                <span>View News Submissions</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto bg-white">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                  <th className="py-3 pl-5 pr-4 sm:pl-6">WordPress Site</th>
                  <th className="py-3 pr-4">WordPress Status</th>
                  <th className="py-3 pr-4">Published Post Link</th>
                  <th className="py-3 pr-5 sm:pr-6">NewsWork Auto-Submit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {latestBroadcast.results.map((item) => (
                  <tr key={item.siteId} className="hover:bg-slate-50/70">
                    <td className="py-3 pl-5 pr-4 font-semibold text-slate-900 sm:pl-6">
                      {item.siteName}
                    </td>
                    <td className="py-3 pr-4">
                      {item.publishSuccess ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Published</span>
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
                          className="inline-flex max-w-[320px] items-center gap-1 truncate font-medium text-[#4E6BFF] hover:underline"
                        >
                          <span className="truncate">{item.publishedUrl}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-5 sm:pr-6">
                      {item.submitSuccess ? (
                        <span className="font-semibold text-emerald-700">
                          {item.submitMessage || 'Submitted'}
                        </span>
                      ) : (
                        <span className="text-slate-600">
                          {item.submitMessage || (item.publishSuccess ? 'Skipped' : 'Not submitted')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {/* Article Preview Modal */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wp-preview-modal-title"
          onClick={() => setPreviewOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-[26px] border border-slate-200/90 bg-white shadow-[0_32px_90px_-18px_rgba(15,23,42,0.45)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/90 px-6 py-4">
              <div>
                <h3 id="wp-preview-modal-title" className="text-base font-extrabold text-slate-950">
                  Article Broadcast Preview
                </h3>
                <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                  {category || 'No category'}
                  <span aria-hidden="true"> · </span>
                  {effectiveSelectedIds.length} target sites
                  <span aria-hidden="true"> · </span>
                  {wordCount} words
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5">
                  <button
                    type="button"
                    aria-label="Desktop preview"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      previewDevice === 'desktop'
                        ? 'bg-[#2D49D8] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Desktop</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Mobile preview"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      previewDevice === 'mobile'
                        ? 'bg-[#2D49D8] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Mobile</span>
                  </button>
                </div>
                <button
                  type="button"
                  aria-label="Close article preview"
                  onClick={() => setPreviewOpen(false)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto bg-slate-100/70 px-4 py-6 sm:px-6">
              <div
                className={`mx-auto space-y-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition-all duration-200 sm:p-6 ${
                  previewDevice === 'mobile' ? 'max-w-[390px]' : 'max-w-full'
                }`}
              >
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#2D49D8]">
                    {category || 'Uncategorized'}
                    {parsedTags.length > 0 && (
                      <span className="font-medium text-slate-500">
                        <span aria-hidden="true"> · </span>
                        {parsedTags.join(', ')}
                      </span>
                    )}
                  </p>
                  <h2 className="text-2xl font-extrabold leading-tight text-slate-950 [text-wrap:balance]">
                    {title.trim() || 'Untitled News Article'}
                  </h2>
                  <p className="text-xs text-slate-500 tabular-nums">
                    ~{Math.max(1, Math.ceil(wordCount / 200))} min read
                    <span aria-hidden="true"> · </span>
                    {postStatus === 'publish' ? 'Live broadcast' : 'Draft preview'}
                  </p>
                </div>

              {(featuredImageData || featuredImageUrl.trim()) && (
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img
                    src={featuredImageData || featuredImageUrl.trim()}
                    alt={title.trim() || 'Featured image preview'}
                    referrerPolicy="no-referrer"
                    className="max-h-80 w-full object-cover"
                  />
                </div>
              )}

              {charCount > 0 ? (
                <div
                  className="text-sm leading-7 text-slate-800 [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:text-slate-950 [&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-lg [&_h3]:font-bold [&_h4]:mt-2.5 [&_h4]:mb-1 [&_h4]:text-base [&_h4]:font-bold [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 [&_blockquote]:pl-3.5 [&_blockquote]:italic [&_blockquote]:text-slate-600 [&_a]:text-[#4E6BFF] [&_a]:underline [&_hr]:my-4 [&_hr]:border-slate-200"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeWordPressArticleHtml(content),
                  }}
                />
              ) : (
                <p className="py-6 text-center text-xs text-slate-400">
                  Start writing article content to preview formatted output.
                </p>
              )}
              </div>
            </div>
          </div>
        </div>
      )}

      <WordPressPublishOverlay
        open={isPublishing}
        minimized={publishOverlayMinimized}
        onMinimize={() => setPublishOverlayMinimized(true)}
        title={title}
        category={category}
        wordCount={wordCount}
        hasFeaturedImage={Boolean(featuredImageData || featuredImageUrl.trim())}
        targetSites={targetSitesForOverlay}
        postStatus={postStatus}
        autoSubmit={autoSubmit}
        isEditing={isEditing}
        phase={publishPhase}
        elapsedSeconds={publishElapsedSeconds}
      />
    </div>
  );
}
