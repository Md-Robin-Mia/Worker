'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORIES,
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  MAX_FACEBOOK_WATERMARK_VIDEO_BYTES,
  canUserEditFacebookVideoBroadcast,
  classifyVideoOrientation,
  formatVideoDuration,
  formatVideoFileSize,
  isAllowedFacebookVideoFile,
  suggestTitleFromFilename,
  summarizeLocalTokenSyncReadiness,
  type IFacebookPublisherPage,
  type IFacebookVideoBroadcast,
} from '@newswork/shared';
import { Link } from '@/i18n/routing';
import { apiRequest, getApiBaseUrl } from '@/lib/api';
import { FacebookFeedPreviewModal } from './FacebookFeedPreviewModal';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eraser,
  ExternalLink,
  Eye,
  Film,
  KeyRound,
  Layers,
  Link2,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Sparkles,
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

interface FacebookVideoComposerProps {
  pages: IFacebookPublisherPage[];
  workers: WorkerOption[];
  currentUserId?: string;
  currentUserRole?: string;
  isAdminOrManager: boolean;
  editingBroadcast?: IFacebookVideoBroadcast | null;
  deletingBroadcastId?: string | null;
  lastDeleteResult?: {
    deletedId: string;
    removedBroadcast: boolean;
    broadcast?: IFacebookVideoBroadcast | null;
    nonce: number;
  } | null;
  onCancelEdit?: () => void;
  onEditLatest?: (broadcast: IFacebookVideoBroadcast) => void;
  onDeleteLatest?: (broadcast: IFacebookVideoBroadcast) => void;
  onManagePages: () => void;
  onOpenSyncTokens?: () => void;
  onBroadcastSuccess: (broadcast: IFacebookVideoBroadcast) => void;
  onUpdateSuccess?: (broadcast: IFacebookVideoBroadcast) => void;
  onFeedback: (feedback: { type: 'success' | 'error'; message: string } | null) => void;
}

const DRAFT_STORAGE_KEY = 'newswork_fb_video_draft_v1';

const CAPTION_QUICK_CHIPS = [
  '#ব্রেকিংনিউজ',
  '#বাংলাদেশ',
  '#সর্বশেষ',
  '#ভিডিওনিউজ',
  '#খবর',
  '📌 বিস্তারিত কমেন্টে...',
];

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
  return formatVideoFileSize(bytes);
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const DIRECT_MULTIPART_LIMIT_BYTES = 3 * 1024 * 1024;

function uploadDirectMultipartWithProgress(
  formData: FormData,
  token: string | null,
  onProgress: (info: { loaded: number; total: number; percent: number }) => void,
): Promise<{ success: boolean; data?: IFacebookVideoBroadcast; message?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/facebook-publisher/publish', true);
    xhr.withCredentials = true;
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress({ loaded: event.loaded, total: event.total, percent });
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}');
        if (parsed && typeof parsed === 'object') {
          resolve(parsed);
          return;
        }
      } catch {
        // Non-JSON response
      }
      resolve({
        success: false,
        message:
          xhr.status === 413
            ? 'Upload exceeded proxy limit (HTTP 413).'
            : `Upload failed with status ${xhr.status || 500}`,
      });
    };

    xhr.onerror = () => {
      resolve({
        success: false,
        message: 'Network connection interrupted while uploading video.',
      });
    };

    xhr.ontimeout = () => {
      resolve({
        success: false,
        message: 'Upload timed out. Try a smaller file or paste a Video URL.',
      });
    };

    xhr.timeout = 300000;
    xhr.send(formData);
  });
}

function uploadChunkViaXhr(params: {
  url: string;
  chunk: Blob;
  token: string | null;
  headers: Record<string, string>;
  onChunkProgress: (loadedBytes: number) => void;
}): Promise<{ ok: boolean; status: number; data?: any; message?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', params.url, true);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    if (params.token) {
      xhr.setRequestHeader('Authorization', `Bearer ${params.token}`);
    }
    for (const [k, v] of Object.entries(params.headers)) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        params.onChunkProgress(event.loaded);
      }
    };

    xhr.onload = () => {
      let parsed: any = null;
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed?.success) {
        resolve({ ok: true, status: xhr.status, data: parsed.data });
        return;
      }
      resolve({
        ok: false,
        status: xhr.status || 500,
        message:
          parsed?.message ||
          (xhr.status === 413
            ? 'Upload chunk exceeded proxy limit (HTTP 413).'
            : `Upload chunk failed with status ${xhr.status || 500}`),
      });
    };

    xhr.onerror = () => {
      resolve({
        ok: false,
        status: 0,
        message: 'Network connection interrupted while uploading video chunk.',
      });
    };

    xhr.ontimeout = () => {
      resolve({
        ok: false,
        status: 408,
        message: 'Upload chunk timed out. Check your internet connection and retry.',
      });
    };

    xhr.timeout = 120000;
    xhr.send(params.chunk);
  });
}

async function uploadViaMetaResumableAndPublish(params: {
  files: Array<{ field: string; file: File }>;
  pageConfigIds: string[];
  payload: Record<string, unknown>;
  sourceMode: 'upload' | 'per-page';
  token: string | null;
  onProgress: (info: { loaded: number; total: number; percent: number }) => void;
}): Promise<{ success: boolean; data?: IFacebookVideoBroadcast; message?: string }> {
  const totalBytes = Math.max(
    1,
    params.files.reduce((sum, item) => sum + item.file.size, 0),
  );
  const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.token) {
    authHeaders['Authorization'] = `Bearer ${params.token}`;
  }

  // Try Render API first (reads real Page Access Tokens directly from MongoDB — no Vercel local sync needed!).
  // Automatically fall back to same-origin Next.js /api routes if Render returns 404/405/502/503/504.
  const apiBase = getApiBaseUrl();
  const useRemoteFirst = apiBase !== '/api';
  const startCandidates = useRemoteFirst
    ? [`${apiBase}/facebook-publisher/upload/meta-start`, '/api/facebook-publisher/upload/meta-start']
    : ['/api/facebook-publisher/upload/meta-start'];

  let startRes: Response | null = null;
  let activeChunkUrl = '/api/facebook-publisher/upload/meta-chunk';
  let activeFinishUrl = '/api/facebook-publisher/publish';

  for (const candidateUrl of startCandidates) {
    try {
      const attempt = await fetch(candidateUrl, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        body: JSON.stringify({
          pageConfigIds: params.pageConfigIds,
          files: params.files.map((item) => ({
            field: item.field,
            name: item.file.name || 'video.mp4',
            mime: item.file.type || 'video/mp4',
            size: item.file.size,
          })),
        }),
      });
      const fallbackStatus =
        attempt.status === 404 ||
        attempt.status === 405 ||
        attempt.status === 502 ||
        attempt.status === 503 ||
        attempt.status === 504;
      if (fallbackStatus && candidateUrl !== startCandidates[startCandidates.length - 1]) {
        continue;
      }
      startRes = attempt;
      if (candidateUrl.startsWith(apiBase) && useRemoteFirst) {
        activeChunkUrl = `${apiBase}/facebook-publisher/upload/meta-chunk`;
        activeFinishUrl = `${apiBase}/facebook-publisher/upload/meta-finish`;
      }
      break;
    } catch {
      if (candidateUrl === startCandidates[startCandidates.length - 1]) {
        return { success: false, message: 'Could not reach server to start video upload.' };
      }
    }
  }

  if (!startRes) {
    return { success: false, message: 'Could not start video upload.' };
  }
  const startJson = await startRes.json().catch(() => null);
  if (!startRes.ok || !startJson?.success || !Array.isArray(startJson?.data?.readyTargets)) {
    return {
      success: false,
      message: startJson?.message || `Could not start video upload (HTTP ${startRes.status}).`,
    };
  }

  const maxChunkBytes = Number(startJson.data.maxChunkBytes) || Math.floor(3.5 * 1024 * 1024);
  const allFailedTargets: any[] = Array.isArray(startJson.data.failedTargets)
    ? [...startJson.data.failedTargets]
    : [];
  const allReadyTargets: any[] = startJson.data.readyTargets;
  const finalReadyTargets: any[] = [];

  let uploadedPriorBytes = 0;

  // 2. Upload <= 3.5 MB chunks statelessly per file (works across any number of server instances)
  for (const { field, file } of params.files) {
    let activeTargets = allReadyTargets.filter((t) => t.field === field);
    if (activeTargets.length === 0) {
      uploadedPriorBytes += file.size;
      continue;
    }

    let offset = 0;
    while (offset < file.size && activeTargets.length > 0) {
      const minWindow = Math.min(
        ...activeTargets.map((t) =>
          Math.max(262144, Number(t.endOffset || file.size) - Number(t.startOffset || 0)),
        ),
      );
      const stepSize = Math.min(maxChunkBytes, minWindow, file.size - offset);
      const chunk = file.slice(offset, offset + stepSize);

      const compactTargets = activeTargets.map((t) => ({
        field: t.field,
        pageConfigId: t.pageConfigId,
        pageName: t.pageName,
        fbPageId: t.fbPageId,
        pageUrl: t.pageUrl,
        linkedFacebookPageId: t.linkedFacebookPageId || null,
        uploadSessionId: t.uploadSessionId,
        videoId: t.videoId,
        fileName: t.fileName,
        fileSize: t.fileSize,
        startOffset: t.startOffset,
        endOffset: t.endOffset,
      }));

      let attempt = 0;
      let chunkResult: { ok: boolean; status: number; data?: any; message?: string };
      while (true) {
        chunkResult = await uploadChunkViaXhr({
          url: activeChunkUrl,
          chunk,
          token: params.token,
          headers: {
            'x-meta-offset': String(offset),
            'x-meta-targets': encodeURIComponent(JSON.stringify(compactTargets)),
          },
          onChunkProgress: (loadedInChunk) => {
            const loaded = Math.min(totalBytes, uploadedPriorBytes + loadedInChunk);
            const percent = Math.min(99, Math.round((loaded / totalBytes) * 100));
            params.onProgress({ loaded, total: totalBytes, percent });
          },
        });
        if (chunkResult.ok || attempt >= 1 || (chunkResult.status !== 0 && chunkResult.status < 502)) {
          break;
        }
        attempt += 1;
        await new Promise((r) => setTimeout(r, 700));
      }

      if (!chunkResult.ok) {
        return {
          success: false,
          message: chunkResult.message || 'Failed while uploading video chunk to Facebook.',
        };
      }

      if (Array.isArray(chunkResult.data?.failedTargets)) {
        allFailedTargets.push(...chunkResult.data.failedTargets);
      }
      activeTargets = Array.isArray(chunkResult.data?.updatedTargets)
        ? chunkResult.data.updatedTargets
        : [];
      offset += stepSize;
      uploadedPriorBytes += chunk.size;

      const percent =
        uploadedPriorBytes >= totalBytes
          ? 100
          : Math.min(99, Math.round((uploadedPriorBytes / totalBytes) * 100));
      params.onProgress({
        loaded: Math.min(totalBytes, uploadedPriorBytes),
        total: totalBytes,
        percent,
      });
    }

    finalReadyTargets.push(...activeTargets);
  }

  // 3. Finalize Meta upload_phase=finish + auto-submit + history
  const publishRes = await fetch(activeFinishUrl, {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders,
    body: JSON.stringify({
      ...params.payload,
      sourceMode: params.sourceMode,
      metaReadyTargets: finalReadyTargets,
      metaFailedTargets: allFailedTargets,
    }),
  });
  const publishJson = await publishRes.json().catch(() => null);
  if (publishJson && typeof publishJson === 'object') {
    return publishJson;
  }
  return {
    success: false,
    message: `Publish failed with status ${publishRes.status || 500}`,
  };
}

async function runSingleServerChunkAttempt(params: {
  files: Array<{ field: string; file: File }>;
  payload: Record<string, unknown>;
  token: string | null;
  onProgress: (info: { loaded: number; total: number; percent: number }) => void;
}): Promise<{ success: boolean; data?: IFacebookVideoBroadcast; message?: string; sessionExpired?: boolean }> {
  const totalBytes = Math.max(
    1,
    params.files.reduce((sum, item) => sum + item.file.size, 0),
  );
  const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.token) {
    authHeaders['Authorization'] = `Bearer ${params.token}`;
  }

  const initRes = await fetch('/api/facebook-publisher/upload/init', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders,
    body: JSON.stringify({
      files: params.files.map((item) => ({
        field: item.field,
        name: item.file.name || 'video.mp4',
        mime: item.file.type || 'video/mp4',
        size: item.file.size,
      })),
    }),
  });
  const initJson = await initRes.json().catch(() => null);
  if (!initRes.ok || !initJson?.success || !initJson?.data?.uploadId) {
    return {
      success: false,
      message: initJson?.message || `Could not initialize upload (HTTP ${initRes.status}).`,
    };
  }

  const uploadId = String(initJson.data.uploadId);
  const chunkSizeBytes = Number(initJson.data.chunkSizeBytes) || 4 * 1024 * 1024;

  let uploadedPriorBytes = 0;
  for (const { field, file } of params.files) {
    const totalChunks = Math.max(1, Math.ceil(file.size / chunkSizeBytes));
    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
      const start = chunkIndex * chunkSizeBytes;
      const end = Math.min(file.size, start + chunkSizeBytes);
      const chunk = file.slice(start, end);

      const headers: Record<string, string> = {
        'x-upload-id': uploadId,
        'x-upload-field': field,
        'x-chunk-index': String(chunkIndex),
        'x-total-chunks': String(totalChunks),
      };
      if (chunkIndex === 0) {
        headers['x-file-name'] = encodeURIComponent(file.name || 'video.mp4');
        headers['x-file-mime'] = file.type || 'video/mp4';
        headers['x-file-size'] = String(file.size);
      }

      let attempt = 0;
      let chunkResult: { ok: boolean; status: number; message?: string };
      while (true) {
        chunkResult = await uploadChunkViaXhr({
          url: '/api/facebook-publisher/upload/chunk',
          chunk,
          token: params.token,
          headers,
          onChunkProgress: (loadedInChunk) => {
            const loaded = Math.min(totalBytes, uploadedPriorBytes + loadedInChunk);
            const percent = Math.min(99, Math.round((loaded / totalBytes) * 100));
            params.onProgress({ loaded, total: totalBytes, percent });
          },
        });
        if (chunkResult.ok || attempt >= 1 || (chunkResult.status !== 0 && chunkResult.status < 502)) {
          break;
        }
        attempt += 1;
        await new Promise((r) => setTimeout(r, 700));
      }

      if (!chunkResult.ok) {
        const msg = chunkResult.message || 'Failed while uploading video chunk.';
        const sessionExpired = /session expired or not found/i.test(msg);
        return { success: false, message: msg, sessionExpired };
      }

      uploadedPriorBytes += chunk.size;
      const percent =
        uploadedPriorBytes >= totalBytes
          ? 100
          : Math.min(99, Math.round((uploadedPriorBytes / totalBytes) * 100));
      params.onProgress({
        loaded: Math.min(totalBytes, uploadedPriorBytes),
        total: totalBytes,
        percent,
      });
    }
  }

  const publishRes = await fetch('/api/facebook-publisher/publish', {
    method: 'POST',
    credentials: 'include',
    headers: authHeaders,
    body: JSON.stringify({
      ...params.payload,
      uploadSessionId: uploadId,
    }),
  });
  const publishJson = await publishRes.json().catch(() => null);
  if (publishJson && typeof publishJson === 'object') {
    const msg = String(publishJson.message || '');
    if (!publishJson.success && /session expired or not found/i.test(msg)) {
      return { ...publishJson, sessionExpired: true };
    }
    return publishJson;
  }
  return {
    success: false,
    message: `Publish failed with status ${publishRes.status || 500}`,
  };
}

async function uploadFilesAndPublishChunked(params: {
  files: Array<{ field: string; file: File }>;
  payload: Record<string, unknown>;
  token: string | null;
  onProgress: (info: { loaded: number; total: number; percent: number }) => void;
}): Promise<{ success: boolean; data?: IFacebookVideoBroadcast; message?: string }> {
  const first = await runSingleServerChunkAttempt(params);
  if (first.success || !first.sessionExpired) {
    return first;
  }

  // Retry once automatically if server restarted mid-session
  params.onProgress({
    loaded: 0,
    total: Math.max(1, params.files.reduce((sum, item) => sum + item.file.size, 0)),
    percent: 0,
  });
  const retry = await runSingleServerChunkAttempt(params);
  if (!retry.success && retry.sessionExpired) {
    return {
      success: false,
      message:
        'Server load-balancing cleared the temporary watermark session. Turn off "Auto-stamp each page\'s own logo watermark" for direct 10 GB stateless upload, or upload a video 500 MB or smaller.',
    };
  }
  return retry;
}

export function FacebookVideoComposer({
  pages,
  workers,
  currentUserId,
  currentUserRole,
  isAdminOrManager,
  editingBroadcast = null,
  deletingBroadcastId = null,
  lastDeleteResult = null,
  onCancelEdit,
  onEditLatest,
  onDeleteLatest,
  onManagePages,
  onOpenSyncTokens,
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

  const [sourceMode, setSourceMode] = useState<'url' | 'upload' | 'per-page'>('upload');
  const [videoUrl, setVideoUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [thumbPreviewError, setThumbPreviewError] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [applyPageWatermarks, setApplyPageWatermarks] = useState(true);
  const [pageVideoFiles, setPageVideoFiles] = useState<Record<string, File | null>>({});
  const [pageVideoUrls, setPageVideoUrls] = useState<Record<string, string>>({});
  const [pageVideoErrors, setPageVideoErrors] = useState<Record<string, string>>({});
  const [pageVideoPreviewUrls, setPageVideoPreviewUrls] = useState<Record<string, string | null>>({});
  const [videoMeta, setVideoMeta] = useState<{
    duration: number;
    width: number;
    height: number;
    orientationLabel: string;
  } | null>(null);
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
  const [pageFilter, setPageFilter] = useState<'all' | 'connected' | 'attention'>('all');
  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    loaded: number;
    total: number;
    percent: number;
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [latestBroadcast, setLatestBroadcast] = useState<IFacebookVideoBroadcast | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedRowKey, setCopiedRowKey] = useState<string | null>(null);

  const draftLoadedRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const publishingLockRef = useRef(false);

  // Sync delete notifications from parent
  useEffect(() => {
    if (!lastDeleteResult) return;
    setLatestBroadcast((prev) => {
      if (!prev || prev._id !== lastDeleteResult.deletedId) return prev;
      return lastDeleteResult.removedBroadcast
        ? null
        : lastDeleteResult.broadcast ?? prev;
    });
  }, [lastDeleteResult]);

  // Restore saved local draft on initial mount
  useEffect(() => {
    if (draftLoadedRef.current || isEditing || typeof window === 'undefined') return;
    draftLoadedRef.current = true;
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && typeof saved === 'object') {
        if (typeof saved.title === 'string') setTitle(saved.title);
        if (typeof saved.description === 'string') setDescription(saved.description);
        if (typeof saved.videoUrl === 'string') setVideoUrl(saved.videoUrl);
        if (typeof saved.thumbnailUrl === 'string') setThumbnailUrl(saved.thumbnailUrl);
        if (typeof saved.category === 'string' && CATEGORIES.includes(saved.category)) {
          setCategory(saved.category);
        }
        if (saved.postStatus === 'draft' || saved.postStatus === 'publish') {
          setPostStatus(saved.postStatus);
        }
        if (
          saved.sourceMode === 'url' ||
          saved.sourceMode === 'upload' ||
          saved.sourceMode === 'per-page'
        ) {
          setSourceMode(saved.sourceMode);
        }
        if (typeof saved.applyPageWatermarks === 'boolean') {
          setApplyPageWatermarks(saved.applyPageWatermarks);
        }
        if (typeof saved.autoSubmit === 'boolean') setAutoSubmit(saved.autoSubmit);
        if (typeof saved.creditWorkerId === 'string') setCreditWorkerId(saved.creditWorkerId);
      }
    } catch {
      // Ignore malformed draft
    }
  }, [isEditing]);

  // Persist compose draft
  useEffect(() => {
    if (!draftLoadedRef.current || isEditing || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({
          title,
          description,
          category,
          videoUrl,
          thumbnailUrl,
          postStatus,
          sourceMode,
          applyPageWatermarks,
          autoSubmit,
          creditWorkerId,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    isEditing,
    title,
    description,
    category,
    videoUrl,
    thumbnailUrl,
    postStatus,
    sourceMode,
    applyPageWatermarks,
    autoSubmit,
    creditWorkerId,
  ]);

  useEffect(() => {
    if (!videoFile) {
      setVideoPreviewUrl(null);
      setVideoMeta(null);
      return;
    }
    const objectUrl = URL.createObjectURL(videoFile);
    setVideoPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [videoFile]);

  useEffect(() => {
    const createdUrls: string[] = [];
    const nextMap: Record<string, string | null> = {};
    for (const [pageId, file] of Object.entries(pageVideoFiles)) {
      if (file) {
        const blobUrl = URL.createObjectURL(file);
        createdUrls.push(blobUrl);
        nextMap[pageId] = blobUrl;
      } else {
        const customUrl = (pageVideoUrls[pageId] || '').trim();
        nextMap[pageId] = /^https?:\/\//i.test(customUrl) ? customUrl : null;
      }
    }
    for (const [pageId, url] of Object.entries(pageVideoUrls)) {
      if (!(pageId in nextMap)) {
        const customUrl = (url || '').trim();
        nextMap[pageId] = /^https?:\/\//i.test(customUrl) ? customUrl : null;
      }
    }
    setPageVideoPreviewUrls(nextMap);
    return () => {
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [pageVideoFiles, pageVideoUrls]);

  useEffect(() => {
    setThumbPreviewError(false);
  }, [thumbnailUrl]);

  useEffect(() => {
    if (!editingBroadcast) return;
    setTitle(editingBroadcast.title || '');
    setDescription(editingBroadcast.description || '');
    setCategory(editingBroadcast.category || CATEGORIES[0]);
    setPostStatus(editingBroadcast.status || 'publish');
  }, [editingBroadcast]);

  const clearComposer = (clearDraftStorage = true) => {
    setTitle('');
    setDescription('');
    setVideoUrl('');
    setThumbnailUrl('');
    setVideoFile(null);
    setVideoMeta(null);
    setFileError(null);
    setPageVideoFiles({});
    setPageVideoUrls({});
    setPageVideoErrors({});
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    idempotencyKeyRef.current = createIdempotencyKey();
    if (clearDraftStorage && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  };

  const handleVideoFileSelect = (file: File | null) => {
    setFileError(null);
    if (!file) {
      setVideoFile(null);
      setVideoMeta(null);
      return;
    }
    if (!isAllowedFacebookVideoFile(file.type, file.name)) {
      setFileError('Please select a valid video file (MP4, MOV, WebM, AVI, or 3GP).');
      return;
    }
    if (file.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      setFileError('File exceeds Facebook’s 10 GB maximum video upload limit.');
      return;
    }
    setVideoFile(file);
  };

  const handlePerPageFileSelect = (pageId: string, file: File | null) => {
    setPageVideoErrors((prev) => {
      const next = { ...prev };
      delete next[pageId];
      return next;
    });
    if (!file) {
      setPageVideoFiles((prev) => ({ ...prev, [pageId]: null }));
      return;
    }
    if (!isAllowedFacebookVideoFile(file.type, file.name)) {
      setPageVideoErrors((prev) => ({
        ...prev,
        [pageId]: 'Invalid format (use MP4, MOV, WebM, AVI, or 3GP).',
      }));
      return;
    }
    if (file.size > MAX_FACEBOOK_VIDEO_UPLOAD_BYTES) {
      setPageVideoErrors((prev) => ({
        ...prev,
        [pageId]: 'File exceeds Facebook’s 10 GB maximum video upload limit.',
      }));
      return;
    }
    setPageVideoFiles((prev) => ({ ...prev, [pageId]: file }));
  };

  const appendCaptionChip = (snippet: string) => {
    setDescription((prev) => {
      const trimmed = prev.trimEnd();
      if (!trimmed) return snippet;
      if (trimmed.includes(snippet)) return prev;
      const separator = snippet.startsWith('#') ? ' ' : '\n\n';
      const combined = `${trimmed}${separator}${snippet}`;
      return combined.slice(0, 5000);
    });
  };

  const pageCounts = useMemo(() => {
    let connected = 0;
    let attention = 0;
    for (const p of activePages) {
      if (p.lastStatus === 'connected') connected += 1;
      if (p.lastStatus === 'error') attention += 1;
    }
    return { all: activePages.length, connected, attention };
  }, [activePages]);

  const filteredPages = useMemo(() => {
    const q = pageSearch.trim().toLowerCase();
    return activePages.filter((p) => {
      if (pageFilter === 'connected' && p.lastStatus !== 'connected') return false;
      if (pageFilter === 'attention' && p.lastStatus !== 'error') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.fbPageId.includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [activePages, pageSearch, pageFilter]);

  const selectedPagesObjects = useMemo(() => {
    const idSet = new Set(effectiveSelectedIds);
    return activePages.filter((p) => idSet.has(p._id));
  }, [activePages, effectiveSelectedIds]);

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

  const perPageReadyCount = useMemo(() => {
    return selectedPagesObjects.filter(
      (p) => Boolean(pageVideoFiles[p._id]) || /^https?:\/\//i.test((pageVideoUrls[p._id] || '').trim()),
    ).length;
  }, [selectedPagesObjects, pageVideoFiles, pageVideoUrls]);

  const selectedWithLogosCount = useMemo(() => {
    return selectedPagesObjects.filter((p) => Boolean(p.hasWatermarkLogo || p.watermarkLogoDataUrl)).length;
  }, [selectedPagesObjects]);

  const tokenSyncSummary = useMemo(
    () => summarizeLocalTokenSyncReadiness(selectedPagesObjects),
    [selectedPagesObjects],
  );

  const isRemoteBackend = getApiBaseUrl() !== '/api';
  const requiresLocalServerWatermark =
    sourceMode === 'upload' &&
    Boolean(videoFile) &&
    applyPageWatermarks &&
    selectedWithLogosCount > 0;

  const needsDirectUploadTokens =
    !isEditing &&
    (!isRemoteBackend || requiresLocalServerWatermark) &&
    selectedPagesObjects.length > 0 &&
    tokenSyncSummary.unsyncedCount > 0 &&
    (sourceMode === 'upload' ||
      (sourceMode === 'per-page' &&
        selectedPagesObjects.some((p) => Boolean(pageVideoFiles[p._id]))));

  const hasExpiredSelectedTokens =
    !isEditing &&
    selectedPagesObjects.length > 0 &&
    tokenSyncSummary.unsyncedCount === 0 &&
    tokenSyncSummary.errorCount > 0;

  const readiness = useMemo(() => {
    if (isEditing) {
      return {
        hasTitle: title.trim().length >= 3,
        hasVideo: true,
        hasPages: true,
      };
    }
    const hasVideo =
      sourceMode === 'upload'
        ? Boolean(videoFile)
        : sourceMode === 'url'
          ? /^https?:\/\//i.test(videoUrl.trim())
          : selectedPagesObjects.length > 0 && perPageReadyCount === selectedPagesObjects.length;

    return {
      hasTitle: title.trim().length >= 3,
      hasVideo,
      hasPages: effectiveSelectedIds.length > 0,
    };
  }, [
    isEditing,
    title,
    sourceMode,
    videoFile,
    videoUrl,
    effectiveSelectedIds.length,
    selectedPagesObjects.length,
    perPageReadyCount,
  ]);

  const canSubmit = readiness.hasTitle && readiness.hasVideo && readiness.hasPages && !isPublishing;
  const hasDraftInput = Boolean(
    title.trim() ||
      description.trim() ||
      videoUrl.trim() ||
      videoFile ||
      Object.values(pageVideoFiles).some(Boolean) ||
      Object.values(pageVideoUrls).some((u) => Boolean(u.trim())),
  );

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
          clearComposer(false);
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
            : sourceMode === 'per-page'
              ? `Attach a video file or HTTPS URL for all ${selectedPagesObjects.length} selected page(s).`
              : 'Please enter a valid public HTTPS video URL.',
      });
      return;
    }
    if (!readiness.hasPages) {
      onFeedback({ type: 'error', message: 'Select at least one active Facebook page.' });
      return;
    }

    const hasAnyUploadFile =
      (sourceMode === 'upload' && Boolean(videoFile)) ||
      (sourceMode === 'per-page' && selectedPagesObjects.some((p) => Boolean(pageVideoFiles[p._id])));

    if (
      hasAnyUploadFile &&
      (!isRemoteBackend || requiresLocalServerWatermark) &&
      tokenSyncSummary.totalActive > 0 &&
      tokenSyncSummary.syncedCount === 0
    ) {
      const sampleNames = tokenSyncSummary.unsyncedPages
        .slice(0, 3)
        .map((p) => p.name)
        .join(', ');
      onFeedback({
        type: 'error',
        message: `Direct video upload needs each page's Access Token synced once here (${sampleNames}${tokenSyncSummary.unsyncedCount > 3 ? ` +${tokenSyncSummary.unsyncedCount - 3} more` : ''}). Click "Sync Page Tokens" to paste them in one step (or switch to Video URL mode).`,
      });
      if (isAdminOrManager && onOpenSyncTokens) {
        onOpenSyncTokens();
      }
      return;
    }

    publishingLockRef.current = true;
    setIsPublishing(true);
    setUploadProgress(null);
    onFeedback(null);

    try {
      let res: { success: boolean; data?: IFacebookVideoBroadcast; message?: string };

      if (sourceMode === 'per-page') {
        const urlsMap: Record<string, string> = {};
        let totalUploadBytes = 0;
        let hasAnyFile = false;

        for (const p of selectedPagesObjects) {
          const f = pageVideoFiles[p._id];
          const u = (pageVideoUrls[p._id] || '').trim();
          if (f) {
            hasAnyFile = true;
            totalUploadBytes += f.size;
          } else if (/^https?:\/\//i.test(u)) {
            urlsMap[p._id] = u;
          }
        }

        if (hasAnyFile) {
          const uploadFiles: Array<{ field: string; file: File }> = [];
          for (const p of selectedPagesObjects) {
            const f = pageVideoFiles[p._id];
            if (f) {
              uploadFiles.push({ field: `page:${p._id}`, file: f });
            }
          }

          const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
          setUploadProgress({ loaded: 0, total: Math.max(1, totalUploadBytes), percent: 0 });

          if (!isRemoteBackend && totalUploadBytes <= DIRECT_MULTIPART_LIMIT_BYTES) {
            const formData = new FormData();
            formData.append('title', title.trim());
            formData.append('description', description.trim());
            formData.append('category', category);
            formData.append('status', postStatus);
            formData.append('autoSubmit', String(autoSubmit));
            formData.append('applyPageWatermarks', 'false');
            formData.append('pageConfigIds', JSON.stringify(effectiveSelectedIds));
            formData.append('pageVideoUrls', JSON.stringify(urlsMap));
            formData.append('idempotencyKey', idempotencyKeyRef.current);
            if (creditWorkerId) formData.append('creditWorkerId', creditWorkerId);
            for (const p of selectedPagesObjects) {
              const f = pageVideoFiles[p._id];
              if (f) {
                formData.append(`videoFile_${p._id}`, f);
              }
            }
            res = await uploadDirectMultipartWithProgress(formData, token, (progress) => {
              setUploadProgress(progress);
            });
          } else {
            res = await uploadViaMetaResumableAndPublish({
              files: uploadFiles,
              pageConfigIds: effectiveSelectedIds,
              sourceMode: 'per-page',
              payload: {
                title: title.trim(),
                description: description.trim(),
                category,
                thumbnailUrl: thumbnailUrl.trim() || '',
                status: postStatus,
                pageConfigIds: effectiveSelectedIds,
                pageVideoUrls: urlsMap,
                autoSubmit,
                creditWorkerId: creditWorkerId || null,
                idempotencyKey: idempotencyKeyRef.current,
              },
              token,
              onProgress: (progress) => {
                setUploadProgress(progress);
              },
            });
          }
        } else {
          res = await apiRequest<IFacebookVideoBroadcast>('/facebook-publisher/publish', {
            method: 'POST',
            body: JSON.stringify({
              title: title.trim(),
              description: description.trim(),
              category,
              thumbnailUrl: thumbnailUrl.trim() || '',
              status: postStatus,
              pageConfigIds: effectiveSelectedIds,
              pageVideoUrls: urlsMap,
              applyPageWatermarks: false,
              autoSubmit,
              creditWorkerId: creditWorkerId || null,
              idempotencyKey: idempotencyKeyRef.current,
            }),
          });
        }
      } else if (sourceMode === 'upload' && videoFile) {
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        setUploadProgress({ loaded: 0, total: videoFile.size, percent: 0 });
        const needsServerWatermark = applyPageWatermarks && selectedWithLogosCount > 0;

        if (needsServerWatermark && videoFile.size > MAX_FACEBOOK_WATERMARK_VIDEO_BYTES) {
          onFeedback({
            type: 'error',
            message:
              'Automatic server logo stamping supports videos up to 500 MB. Uncheck "Auto-stamp each page\'s own logo watermark" to upload this full-size video (up to 10 GB) directly to Facebook, or use Per-Page Videos.',
          });
          publishingLockRef.current = false;
          setIsPublishing(false);
          setUploadProgress(null);
          return;
        }

        if (
          (!isRemoteBackend || needsServerWatermark) &&
          videoFile.size <= DIRECT_MULTIPART_LIMIT_BYTES
        ) {
          const formData = new FormData();
          formData.append('title', title.trim());
          formData.append('description', description.trim());
          formData.append('category', category);
          formData.append('status', postStatus);
          formData.append('autoSubmit', String(autoSubmit));
          formData.append('applyPageWatermarks', String(applyPageWatermarks));
          formData.append('pageConfigIds', JSON.stringify(effectiveSelectedIds));
          formData.append('idempotencyKey', idempotencyKeyRef.current);
          if (creditWorkerId) formData.append('creditWorkerId', creditWorkerId);
          formData.append('videoFile', videoFile);
          res = await uploadDirectMultipartWithProgress(formData, token, (progress) => {
            setUploadProgress(progress);
          });
        } else if (!needsServerWatermark) {
          res = await uploadViaMetaResumableAndPublish({
            files: [{ field: 'master', file: videoFile }],
            pageConfigIds: effectiveSelectedIds,
            sourceMode: 'upload',
            payload: {
              title: title.trim(),
              description: description.trim(),
              category,
              thumbnailUrl: thumbnailUrl.trim() || '',
              status: postStatus,
              pageConfigIds: effectiveSelectedIds,
              autoSubmit,
              creditWorkerId: creditWorkerId || null,
              idempotencyKey: idempotencyKeyRef.current,
            },
            token,
            onProgress: (progress) => {
              setUploadProgress(progress);
            },
          });
        } else {
          res = await uploadFilesAndPublishChunked({
            files: [{ field: 'master', file: videoFile }],
            payload: {
              title: title.trim(),
              description: description.trim(),
              category,
              thumbnailUrl: thumbnailUrl.trim() || '',
              status: postStatus,
              pageConfigIds: effectiveSelectedIds,
              applyPageWatermarks,
              autoSubmit,
              creditWorkerId: creditWorkerId || null,
              idempotencyKey: idempotencyKeyRef.current,
            },
            token,
            onProgress: (progress) => {
              setUploadProgress(progress);
            },
          });
        }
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
            applyPageWatermarks,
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
        clearComposer(true);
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
      setUploadProgress(null);
    }
  };

  const handleRetryFailedPages = (broadcast: IFacebookVideoBroadcast) => {
    const failedPageIds = broadcast.results
      .filter((r) => !r.publishSuccess)
      .map((r) => r.pageConfigId);
    if (failedPageIds.length === 0) return;

    const activeSet = new Set(activePages.map((p) => p._id));
    const retryIds = failedPageIds.filter((id) => activeSet.has(id));
    setHasCustomizedSelection(true);
    setSelectedIds(retryIds);
    setTitle(broadcast.title || '');
    setDescription(broadcast.description || '');
    setCategory(broadcast.category || CATEGORIES[0]);
    setPostStatus(broadcast.status || 'publish');
    setAutoSubmit(broadcast.autoSubmit);
    if (typeof broadcast.applyPageWatermarks === 'boolean') {
      setApplyPageWatermarks(broadcast.applyPageWatermarks);
    }
    if (broadcast.videoSourceType === 'per-page') {
      setSourceMode('per-page');
    } else if (broadcast.videoSourceType === 'url' && broadcast.videoUrl) {
      setSourceMode('url');
      setVideoUrl(broadcast.videoUrl);
      setThumbnailUrl(broadcast.thumbnailUrl || '');
    } else {
      setSourceMode('upload');
    }
    idempotencyKeyRef.current = createIdempotencyKey();
    onFeedback({
      type: 'success',
      message: `Prepared retry for ${retryIds.length} failed Facebook page(s).${
        broadcast.videoSourceType === 'upload' || broadcast.videoSourceType === 'per-page'
          ? ' Re-select the video file(s) to upload.'
          : ' Click Publish Video to retry.'
      }`,
    });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCopyAllLinks = async (broadcast: IFacebookVideoBroadcast) => {
    const links = broadcast.results
      .map((r) => r.publishedUrl)
      .filter((u): u is string => Boolean(u));
    if (links.length === 0 || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(links.join('\n'));
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCopySingleLink = async (key: string, url: string) => {
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedRowKey(key);
      setTimeout(() => setCopiedRowKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Ignore
    }
  };

  const selectedRatio =
    activePages.length > 0
      ? Math.round((effectiveSelectedIds.length / activePages.length) * 100)
      : 0;

  const previewVideoSrc =
    sourceMode === 'upload'
      ? videoPreviewUrl
      : sourceMode === 'url' && /^https?:\/\//i.test(videoUrl.trim())
        ? videoUrl.trim()
        : null;

  const durationLabel = videoMeta ? formatVideoDuration(videoMeta.duration) : null;
  const orientationLabel = videoMeta?.orientationLabel || null;
  const isDeletingLatest = Boolean(latestBroadcast && deletingBroadcastId === latestBroadcast._id);

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Video Studio */}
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
                  clearComposer(false);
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
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-slate-950">
                  {isEditing ? 'Update Video Details' : 'Video Studio'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isEditing
                    ? 'Edit title, caption, or category for all posted Facebook videos.'
                    : 'Upload any size video (up to 10 GB, original resolution & quality preserved) or paste a CDN URL.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isEditing && hasDraftInput && (
                  <button
                    type="button"
                    onClick={() => clearComposer(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Clear Form</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs font-bold text-[#1877F2] transition hover:bg-blue-100/80 whitespace-nowrap"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Preview Post</span>
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {/* Video Source Switcher */}
              {!isEditing && (
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">Video Source</span>
                    <div className="inline-flex flex-wrap rounded-xl border border-slate-200/90 bg-slate-100/90 p-0.5 text-[11px] font-bold">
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
                      <button
                        type="button"
                        onClick={() => setSourceMode('per-page')}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                          sourceMode === 'per-page'
                            ? 'bg-white text-[#14213D] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Layers className="h-3 w-3" />
                        <span>Per-Page Videos</span>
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
                            onLoadedMetadata={(e) => {
                              const el = e.currentTarget;
                              const orientation = classifyVideoOrientation(
                                el.videoWidth,
                                el.videoHeight,
                              );
                              setVideoMeta({
                                duration: el.duration,
                                width: el.videoWidth,
                                height: el.videoHeight,
                                orientationLabel: orientation.label,
                              });
                            }}
                            className="mx-auto max-h-60 w-full rounded-xl bg-slate-950 object-contain"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-slate-900">{videoFile.name}</p>
                              <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                                {formatFileSize(videoFile.size)}
                                {videoMeta && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    {formatVideoDuration(videoMeta.duration)}
                                    <span aria-hidden="true"> · </span>
                                    {videoMeta.width}×{videoMeta.height}
                                    <span aria-hidden="true"> · </span>
                                    {videoMeta.orientationLabel}
                                  </>
                                )}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {!title.trim() && (
                                <button
                                  type="button"
                                  onClick={() => setTitle(suggestTitleFromFilename(videoFile.name))}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#1877F2] hover:bg-blue-100/70 whitespace-nowrap"
                                >
                                  <Sparkles className="h-3 w-3" />
                                  <span>Use filename as title</span>
                                </button>
                              )}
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
                        </div>
                      ) : (
                        <label
                          htmlFor="fb-video-file-input"
                          className="flex cursor-pointer flex-col items-center gap-2 py-3"
                        >
                          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-[#1877F2]">
                            <Upload className="h-5 w-5" />
                          </span>
                          <span className="text-sm font-bold text-slate-900">
                            Drop your video here or click to browse
                          </span>
                          <span className="text-xs text-slate-500">
                            Supports MP4, MOV, WebM, AVI — any size up to 10 GB (original resolution kept).
                          </span>
                        </label>
                      )}
                      {fileError && (
                        <p className="mt-2 text-xs font-semibold text-rose-600">{fileError}</p>
                      )}
                    </div>
                  ) : sourceMode === 'url' ? (
                    <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4">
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
                          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#1877F2] focus:ring-2 focus:ring-[#1877F2]/15"
                        />
                      </div>
                      <div className="flex flex-wrap items-end gap-3">
                        <div className="min-w-[220px] flex-1">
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
                            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-[#1877F2] focus:ring-2 focus:ring-[#1877F2]/15"
                          />
                        </div>
                        {/^https?:\/\//i.test(thumbnailUrl.trim()) && !thumbPreviewError && (
                          <img
                            src={thumbnailUrl.trim()}
                            alt="Thumbnail preview"
                            onError={() => setThumbPreviewError(true)}
                            className="h-12 w-20 shrink-0 rounded-lg border border-slate-200 bg-slate-950 object-cover"
                          />
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-extrabold text-slate-900">
                            Assign Separate Pre-Branded Video Per Page
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Attach each page&apos;s own logo-burned MP4 file (up to 500 MB) or HTTPS CDN link.
                          </p>
                        </div>
                        <span className="text-[11px] font-bold text-[#1877F2] tabular-nums">
                          {perPageReadyCount} / {selectedPagesObjects.length} ready
                        </span>
                      </div>

                      {selectedPagesObjects.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-slate-200 bg-white px-3 py-4 text-center text-xs text-slate-500">
                          Select one or more Target Facebook Pages on the right first.
                        </p>
                      ) : (
                        <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                          {selectedPagesObjects.map((page) => {
                            const selectedFile = pageVideoFiles[page._id];
                            const customUrl = pageVideoUrls[page._id] || '';
                            const errMsg = pageVideoErrors[page._id];
                            const hasReadyVideo =
                              Boolean(selectedFile) || /^https?:\/\//i.test(customUrl.trim());
                            return (
                              <div
                                key={page._id}
                                className={`rounded-xl border bg-white p-3 transition ${
                                  hasReadyVideo ? 'border-emerald-200' : 'border-slate-200'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    {page.watermarkLogoDataUrl ? (
                                      <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-900 p-0.5">
                                        <img
                                          src={page.watermarkLogoDataUrl}
                                          alt={`${page.name} logo`}
                                          className="h-full w-full object-contain"
                                        />
                                      </span>
                                    ) : (
                                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-[10px] font-black text-white">
                                        {getPageInitials(page.name)}
                                      </span>
                                    )}
                                    <span className="truncate text-xs font-bold text-slate-900">
                                      {page.name}
                                    </span>
                                  </div>
                                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#1877F2] hover:bg-blue-100/70 whitespace-nowrap">
                                    <Upload className="h-3 w-3" />
                                    <span>{selectedFile ? 'Replace File' : 'Upload File'}</span>
                                    <input
                                      type="file"
                                      aria-label={`Upload video for ${page.name}`}
                                      accept="video/mp4,video/quicktime,video/webm,video/x-msvideo,video/3gpp,.mp4,.mov,.webm,.avi,.3gp"
                                      onChange={(e) => {
                                        handlePerPageFileSelect(
                                          page._id,
                                          e.target.files?.[0] || null,
                                        );
                                        e.currentTarget.value = '';
                                      }}
                                      className="sr-only"
                                    />
                                  </label>
                                </div>

                                {selectedFile ? (
                                  <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px]">
                                    <span className="truncate font-semibold text-emerald-900">
                                      {selectedFile.name} ({formatFileSize(selectedFile.size)})
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Remove video for ${page.name}`}
                                      onClick={() => handlePerPageFileSelect(page._id, null)}
                                      className="cursor-pointer font-bold text-rose-700 hover:underline"
                                    >
                                      Clear
                                    </button>
                                  </div>
                                ) : (
                                  <input
                                    type="url"
                                    aria-label={`Video URL for ${page.name}`}
                                    value={customUrl}
                                    onChange={(e) =>
                                      setPageVideoUrls((prev) => ({
                                        ...prev,
                                        [page._id]: e.target.value,
                                      }))
                                    }
                                    placeholder={`Or paste HTTPS MP4 URL for ${page.name}...`}
                                    className="mt-2 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#1877F2] focus:bg-white"
                                  />
                                )}
                                {errMsg && (
                                  <p className="mt-1 text-[11px] font-semibold text-rose-600">
                                    {errMsg}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Auto-Apply Each Page's Saved Logo Watermark Panel */}
                  {sourceMode !== 'per-page' && (
                    <div className="mt-3 rounded-2xl border border-blue-200/80 bg-blue-50/55 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={applyPageWatermarks}
                            onChange={(e) => setApplyPageWatermarks(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#1877F2] focus:ring-[#1877F2]"
                          />
                          <span className="text-xs">
                            <span className="block font-bold text-slate-900">
                              Auto-stamp each page&apos;s own logo watermark
                            </span>
                            <span className="text-slate-600 tabular-nums">
                              {selectedWithLogosCount > 0
                                ? `${selectedWithLogosCount} of ${selectedPagesObjects.length} selected page(s) have saved logos and will receive custom branded copies.`
                                : 'No page logos uploaded yet. Add each page’s PNG/WebP logo in Connected Pages.'}
                            </span>
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={onManagePages}
                          className="cursor-pointer rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1877F2] hover:bg-blue-50 whitespace-nowrap"
                        >
                          Configure Logos
                        </button>
                      </div>

                      {applyPageWatermarks && selectedWithLogosCount > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-blue-200/60 pt-2">
                          {selectedPagesObjects
                            .filter((p) => Boolean(p.watermarkLogoDataUrl))
                            .map((p) => (
                              <span
                                key={p._id}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                              >
                                <img
                                  src={p.watermarkLogoDataUrl!}
                                  alt={`${p.name} logo`}
                                  className="h-4 w-4 rounded-xs bg-slate-900 object-contain p-0.5"
                                />
                                <span className="max-w-[110px] truncate">{p.name}</span>
                              </span>
                            ))}
                        </div>
                      )}

                      {applyPageWatermarks &&
                        selectedWithLogosCount > 0 &&
                        sourceMode === 'upload' &&
                        videoFile &&
                        videoFile.size > MAX_FACEBOOK_WATERMARK_VIDEO_BYTES && (
                          <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>
                              This video is {formatFileSize(videoFile.size)} (over 500 MB server watermark limit). Uncheck the box above to upload the exact full-size file directly to Facebook (up to 10 GB), or upload pre-branded files in Per-Page Videos.
                            </span>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}

              {/* Title */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="fb-video-title"
                    className="text-xs font-bold text-slate-700"
                  >
                    Video Title
                  </label>
                  <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                    {title.length} / 250
                  </span>
                </div>
                <input
                  id="fb-video-title"
                  type="text"
                  maxLength={250}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter a clear Bangla or English headline for the video..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 outline-none transition focus:border-[#1877F2] focus:bg-white focus:ring-2 focus:ring-[#1877F2]/15"
                />
              </div>

              {/* Description / Caption + Quick Bangla Tags */}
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
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  {CAPTION_QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => appendCaptionChip(chip)}
                      className="cursor-pointer rounded-lg border border-slate-200/90 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-[#1877F2]"
                    >
                      + {chip}
                    </button>
                  ))}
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

              {/* Category / Status */}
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
                <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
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
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-[#1877F2] focus:bg-white"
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
                        aria-label="Filter target Facebook pages"
                        value={pageSearch}
                        onChange={(e) => setPageSearch(e.target.value)}
                        placeholder="Filter pages..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-[#1877F2] focus:bg-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex rounded-lg border border-slate-200/90 bg-slate-100/90 p-0.5 text-[11px] font-semibold">
                        {(
                          [
                            { id: 'all', label: `All (${pageCounts.all})` },
                            { id: 'connected', label: `Connected (${pageCounts.connected})` },
                            { id: 'attention', label: `Attention (${pageCounts.attention})` },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setPageFilter(f.id)}
                            className={`cursor-pointer rounded-md px-2 py-1 transition ${
                              pageFilter === f.id
                                ? 'bg-white font-bold text-[#14213D] shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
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
                      const needsSync =
                        (!isRemoteBackend || requiresLocalServerWatermark) &&
                        page.localUploadSynced === false;
                      const statusColor =
                        page.lastStatus === 'error'
                          ? 'text-rose-700'
                          : needsSync
                            ? 'text-amber-700'
                            : page.lastStatus === 'connected'
                              ? 'text-emerald-700'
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
                            {page.watermarkLogoDataUrl ? (
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-900 p-1">
                                <img
                                  src={page.watermarkLogoDataUrl}
                                  alt={`${page.name} logo`}
                                  className="h-full w-full object-contain"
                                />
                              </span>
                            ) : (
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#1877F2] to-[#2D49D8] text-[11px] font-black text-white">
                                {getPageInitials(page.name)}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {page.name}
                              </p>
                              <p className="truncate text-[11px] text-slate-500 tabular-nums">
                                {page.category}
                                <span aria-hidden="true"> · </span>
                                {page.hasWatermarkLogo || page.watermarkLogoDataUrl
                                  ? `Logo (${page.watermarkPosition || 'top-right'})`
                                  : page.linkedFacebookPageName
                                    ? `Linked: ${page.linkedFacebookPageName}`
                                    : `ID: ${page.fbPageId}`}
                              </p>
                            </div>
                          </div>
                          <span className={`shrink-0 text-[11px] font-semibold ${statusColor}`}>
                            {page.lastStatus === 'error'
                              ? 'Check token'
                              : needsSync
                                ? 'Sync token'
                                : page.lastStatus === 'connected'
                                  ? 'Ready'
                                  : 'Untested'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {needsDirectUploadTokens && (
                  <div
                    className={`rounded-2xl border p-3 text-xs ${
                      tokenSyncSummary.errorCount > 0
                        ? 'border-rose-200 bg-rose-50/85 text-rose-950'
                        : 'border-amber-300/90 bg-amber-50/85 text-amber-950'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {tokenSyncSummary.errorCount > 0 ? (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      ) : (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      )}
                      <div className="flex-1 space-y-2">
                        <p className="font-bold">
                          {tokenSyncSummary.errorCount > 0
                            ? `${tokenSyncSummary.errorCount} of ${tokenSyncSummary.totalActive} selected page${tokenSyncSummary.totalActive === 1 ? '' : 's'} need token fix & sync`
                            : `${tokenSyncSummary.unsyncedCount} of ${tokenSyncSummary.totalActive} selected page${tokenSyncSummary.totalActive === 1 ? '' : 's'} need initial token sync`}
                        </p>
                        <p
                          className={`text-[11px] leading-relaxed ${
                            tokenSyncSummary.errorCount > 0 ? 'text-rose-900/90' : 'text-amber-900/90'
                          }`}
                        >
                          {isAdminOrManager
                            ? tokenSyncSummary.errorCount > 0
                              ? 'Save new Permanent / System User Tokens once here — this fixes Meta errors (code 190/200) and enables direct MP4 upload & logo watermarking together.'
                              : 'Sync those missing page tokens once here so direct MP4 upload & logo watermarking run smoothly.'
                            : 'Ask an Admin or Manager to fix and sync page tokens once, or switch to Video URL mode.'}
                        </p>
                        {isAdminOrManager && onOpenSyncTokens && (
                          <button
                            type="button"
                            onClick={onOpenSyncTokens}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-bold text-white shadow-xs transition ${
                              tokenSyncSummary.errorCount > 0
                                ? 'bg-rose-600 hover:bg-rose-700'
                                : 'bg-amber-600 hover:bg-amber-700'
                            }`}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>
                              {tokenSyncSummary.errorCount > 0
                                ? `Fix & Sync Tokens (${tokenSyncSummary.errorCount})`
                                : `Sync Page Tokens (${tokenSyncSummary.unsyncedCount})`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {hasExpiredSelectedTokens && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50/85 p-3 text-xs text-rose-950">
                    <div className="flex items-start gap-2">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div className="flex-1 space-y-2">
                        <p className="font-bold">
                          {tokenSyncSummary.errorCount} selected page
                          {tokenSyncSummary.errorCount === 1 ? ' has' : 's have'} Meta token or access errors
                        </p>
                        <p className="text-[11px] leading-relaxed text-rose-900/90">
                          {isAdminOrManager
                            ? 'Only those failed pages need attention — healthy green pages stay working.'
                            : 'Ask an Admin or Manager to fix failed page tokens, or uncheck them using "Connected Only".'}
                        </p>
                        {isAdminOrManager && onOpenSyncTokens && (
                          <button
                            type="button"
                            onClick={onOpenSyncTokens}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs transition hover:bg-rose-700"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            <span>Fix Expired Tokens ({tokenSyncSummary.errorCount})</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Readiness Checklist */}
            <div className="space-y-1.5 border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-600">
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
                      {sourceMode === 'upload'
                        ? 'Video file selected'
                        : sourceMode === 'url'
                          ? 'Public HTTPS video URL added'
                          : `Per-page videos ready (${perPageReadyCount}/${selectedPagesObjects.length})`}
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

            {/* Live Upload Progress Bar */}
            {isPublishing && uploadProgress && (
              <div className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs">
                <div className="flex items-center justify-between font-bold text-[#14213D] tabular-nums">
                  <span>
                    {uploadProgress.percent < 100
                      ? 'Uploading video file...'
                      : `Publishing to ${effectiveSelectedIds.length} page(s)...`}
                  </span>
                  <span>{uploadProgress.percent}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-blue-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#1877F2] to-[#4E6BFF] transition-all duration-150"
                    style={{ width: `${uploadProgress.percent}%` }}
                  />
                </div>
                <p className="text-[11px] font-medium text-slate-600 tabular-nums">
                  {formatFileSize(uploadProgress.loaded)} of {formatFileSize(uploadProgress.total)}
                </p>
              </div>
            )}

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
                      : uploadProgress && uploadProgress.percent < 100
                        ? `Uploading (${uploadProgress.percent}%)...`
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
              {latestBroadcast.failedCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleRetryFailedPages(latestBroadcast)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100/70 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Retry Failed ({latestBroadcast.failedCount})</span>
                </button>
              )}
              {latestBroadcast.results.some((r) => Boolean(r.publishedUrl)) && (
                <button
                  type="button"
                  onClick={() => void handleCopyAllLinks(latestBroadcast)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap"
                >
                  {copiedAll ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Copied All</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#1877F2]" />
                      <span>Copy All Links</span>
                    </>
                  )}
                </button>
              )}
              {onEditLatest &&
                latestBroadcast.publishedCount > 0 &&
                canUserEditFacebookVideoBroadcast(
                  { id: currentUserId || '', role: currentUserRole || '' },
                  latestBroadcast,
                ) && (
                  <button
                    type="button"
                    onClick={() => onEditLatest(latestBroadcast)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-[#2D49D8] transition hover:bg-indigo-100/70 whitespace-nowrap"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Title &amp; Caption</span>
                  </button>
                )}
              {onDeleteLatest &&
                canUserEditFacebookVideoBroadcast(
                  { id: currentUserId || '', role: currentUserRole || '' },
                  latestBroadcast,
                ) && (
                  <button
                    type="button"
                    disabled={isDeletingLatest}
                    onClick={() => onDeleteLatest(latestBroadcast)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100/80 disabled:opacity-60 whitespace-nowrap"
                  >
                    {isDeletingLatest ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>Delete</span>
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
                {latestBroadcast.results.map((item) => {
                  const rowKey = `${latestBroadcast._id}-${item.pageConfigId}`;
                  return (
                    <tr key={item.pageConfigId} className="hover:bg-slate-50/70">
                      <td className="py-3 pl-5 pr-4 font-semibold text-slate-900 sm:pl-6">
                        {item.pageName}
                      </td>
                      <td className="py-3 pr-4">
                        {item.publishSuccess ? (
                          <div>
                            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span>{item.fbStatus === 'draft' ? 'Draft' : 'Published'}</span>
                            </span>
                            {item.usedCustomPageVideo ? (
                              <p className="text-[11px] font-medium text-slate-500">Custom page video</p>
                            ) : item.logoApplied ? (
                              <p className="text-[11px] font-medium text-[#1877F2]">Page logo stamped</p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                            <XCircle className="h-3.5 w-3.5 shrink-0" />
                            <span>{item.publishError || 'Failed'}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        {item.publishedUrl ? (
                          <div className="flex items-center gap-1.5">
                            <a
                              href={item.publishedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-[260px] items-center gap-1 truncate font-medium text-[#1877F2] hover:underline"
                            >
                              <span className="truncate">{item.publishedUrl}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                            <button
                              type="button"
                              aria-label={`Copy video link for ${item.pageName}`}
                              onClick={() => void handleCopySingleLink(rowKey, item.publishedUrl!)}
                              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              {copiedRowKey === rowKey ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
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
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <FacebookFeedPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={title}
        description={description}
        category={category}
        postStatus={postStatus}
        videoSrc={previewVideoSrc}
        perPageVideoSrcs={sourceMode === 'per-page' ? pageVideoPreviewUrls : undefined}
        applyPageWatermarks={sourceMode !== 'per-page' && applyPageWatermarks}
        thumbnailUrl={thumbnailUrl}
        targetPages={selectedPagesObjects.length > 0 ? selectedPagesObjects : activePages}
        durationLabel={durationLabel}
        orientationLabel={orientationLabel}
      />
    </div>
  );
}
