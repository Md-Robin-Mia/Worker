'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORIES,
  MAX_FACEBOOK_VIDEO_UPLOAD_BYTES,
  canUserEditFacebookVideoBroadcast,
  formatVideoFileSize,
  isAllowedFacebookVideoFile,
  summarizeLocalTokenSyncReadiness,
  type IFacebookPublisherPage,
  type IFacebookVideoBroadcast,
} from '@newswork/shared';
import { Link } from '@/i18n/routing';
import { apiRequest, getApiBaseUrl } from '@/lib/api';
import {
  buildCompactMetaTargetHeaderPayload,
  computeAdaptiveChunkBytes,
  computeNextMetaResumableStep,
  getFileDedupKey,
  groupUploadFilesForDedup,
  runAsyncPool,
  summarizeUploadDedup,
} from '@/lib/fb-upload-speed';
import { FacebookFeedPreviewModal } from './FacebookFeedPreviewModal';
import {
  VideoUploadInlineCard,
  VideoUploadOverlay,
  type VideoUploadProgressState,
} from './VideoUploadOverlay';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eraser,
  ExternalLink,
  Eye,
  KeyRound,
  Layers,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Trash2,
  Upload,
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
        message: 'Upload timed out. Check your internet connection and retry.',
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
  onWaitingForMeta?: () => void;
}): Promise<{ ok: boolean; status: number; data?: any; message?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let uploadCompleted = false;
    let lastLoadedBytes = 0;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let responseTimer: ReturnType<typeof setTimeout> | null = null;

    const clearTimers = () => {
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      if (responseTimer) {
        clearTimeout(responseTimer);
        responseTimer = null;
      }
    };

    const finish = (result: { ok: boolean; status: number; data?: any; message?: string }) => {
      if (settled) return;
      settled = true;
      clearTimers();
      resolve(result);
    };

    const resetStallWatchdog = () => {
      if (uploadCompleted || settled) return;
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        if (!settled && !uploadCompleted) {
          xhr.abort();
          finish({
            ok: false,
            status: 408,
            message: 'Upload stalled with no progress for 30 seconds. Retrying chunk...',
          });
        }
      }, 30000);
    };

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
        if (event.loaded > lastLoadedBytes) {
          lastLoadedBytes = event.loaded;
          resetStallWatchdog();
        }
        params.onChunkProgress(event.loaded);
      }
    };

    xhr.upload.onload = () => {
      uploadCompleted = true;
      if (stallTimer) {
        clearTimeout(stallTimer);
        stallTimer = null;
      }
      params.onWaitingForMeta?.();
      responseTimer = setTimeout(() => {
        if (!settled) {
          xhr.abort();
          finish({
            ok: false,
            status: 504,
            message: 'Server took too long forwarding chunk to Facebook. Retrying...',
          });
        }
      }, 95000);
    };

    xhr.onload = () => {
      let parsed: any = null;
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && parsed?.success) {
        finish({ ok: true, status: xhr.status, data: parsed.data });
        return;
      }
      finish({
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
      finish({
        ok: false,
        status: 0,
        message: 'Network connection interrupted while uploading video chunk.',
      });
    };

    xhr.ontimeout = () => {
      finish({
        ok: false,
        status: 408,
        message: 'Upload chunk timed out. Check your internet connection and retry.',
      });
    };

    xhr.onabort = () => {
      finish({
        ok: false,
        status: 408,
        message: 'Upload chunk was reset after stalling.',
      });
    };

    xhr.timeout = 120000;
    resetStallWatchdog();
    xhr.send(params.chunk);
  });
}

type UploadProgressInfo = VideoUploadProgressState;

const MAX_PARALLEL_UNIQUE_UPLOADS = 2;

async function uploadViaMetaResumableAndPublish(params: {
  files: Array<{ field: string; file: File }>;
  pageConfigIds: string[];
  payload: Record<string, unknown>;
  sourceMode: 'upload' | 'per-page';
  token: string | null;
  onProgress: (info: UploadProgressInfo) => void;
}): Promise<{ success: boolean; data?: IFacebookVideoBroadcast; message?: string }> {
  const descriptors = params.files.map((item) => ({
    field: item.field,
    key: getFileDedupKey(item.file),
    size: item.file.size,
    file: item.file,
  }));
  const dedupGroups = groupUploadFilesForDedup(descriptors);
  const dedupSummary = summarizeUploadDedup(descriptors);
  const totalUniqueBytes = Math.max(1, dedupSummary.uniqueTotalBytes);
  const dedupSavedBytes = dedupSummary.savedBytes;

  const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.token) {
    authHeaders['Authorization'] = `Bearer ${params.token}`;
  }

  // Try Render API first (reads real Page Access Tokens directly from MongoDB & allows 10 MB chunks!).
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
    let candidateAttempt = 0;
    while (candidateAttempt < 2) {
      try {
        const attempt = await fetch(candidateUrl, {
          method: 'POST',
          credentials: 'include',
          headers: authHeaders,
          signal: AbortSignal.timeout(45000),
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
          break;
        }
        if ((attempt.status === 502 || attempt.status === 503 || attempt.status === 504) && candidateAttempt === 0) {
          candidateAttempt += 1;
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        startRes = attempt;
        if (candidateUrl.startsWith(apiBase) && useRemoteFirst) {
          activeChunkUrl = `${apiBase}/facebook-publisher/upload/meta-chunk`;
          activeFinishUrl = `${apiBase}/facebook-publisher/upload/meta-finish`;
        }
        break;
      } catch {
        if (candidateAttempt === 0) {
          candidateAttempt += 1;
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        if (candidateUrl === startCandidates[startCandidates.length - 1]) {
          return { success: false, message: 'Could not reach server to start video upload.' };
        }
        break;
      }
    }
    if (startRes) break;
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

  const startedAt = Date.now();
  const loadedByGroup = new Map<string, number>();
  const speedSamples: Array<{ t: number; bytes: number }> = [{ t: startedAt, bytes: 0 }];
  let latestSpeedBytesPerSec = 0;
  let activeStatusNote: string | undefined;
  let fatalErrorMessage: string | null = null;

  const emitProgress = (statusNoteOverride?: string | null) => {
    if (statusNoteOverride !== undefined) {
      activeStatusNote = statusNoteOverride || undefined;
    }
    let loaded = 0;
    for (const val of loadedByGroup.values()) {
      loaded += val;
    }
    const clampedLoaded = Math.min(totalUniqueBytes, loaded);
    const now = Date.now();
    speedSamples.push({ t: now, bytes: clampedLoaded });
    const windowCutoff = now - 12000;
    while (speedSamples.length > 2 && speedSamples[0].t < windowCutoff) {
      speedSamples.shift();
    }
    const firstSample = speedSamples[0];
    const sampleElapsedSec = (now - firstSample.t) / 1000;
    const sampleDeltaBytes = clampedLoaded - firstSample.bytes;
    const overallElapsedSec = Math.max(0.25, (now - startedAt) / 1000);
    const speedBytesPerSec =
      sampleElapsedSec >= 0.75 && sampleDeltaBytes > 0
        ? sampleDeltaBytes / sampleElapsedSec
        : clampedLoaded / overallElapsedSec;
    latestSpeedBytesPerSec = speedBytesPerSec;
    const remaining = Math.max(0, totalUniqueBytes - clampedLoaded);
    const etaSeconds = speedBytesPerSec > 0 ? remaining / speedBytesPerSec : 0;
    const percent =
      clampedLoaded >= totalUniqueBytes
        ? 100
        : Math.min(99, Math.round((clampedLoaded / totalUniqueBytes) * 100));
    params.onProgress({
      loaded: clampedLoaded,
      total: totalUniqueBytes,
      percent,
      speedBytesPerSec,
      etaSeconds,
      dedupSavedBytes,
      phase: clampedLoaded >= totalUniqueBytes ? 'publishing' : 'uploading',
      statusNote: activeStatusNote,
    });
  };

  // Upload each unique file ONCE (auto-deduplicated across pages) with up to 2 parallel streams.
  // Chunk size starts at <= 4 MB for fast progress ticks and adapts dynamically (2 MB on flaky
  // links up to 8 MB on fast Render fiber). Server loops internally through Meta windows.
  await runAsyncPool(dedupGroups, MAX_PARALLEL_UNIQUE_UPLOADS, async (group) => {
    const file = group.representative.file;
    const fieldSet = new Set(group.fields);
    let activeTargets = allReadyTargets.filter((t) => fieldSet.has(t.field));
    if (activeTargets.length === 0) {
      loadedByGroup.set(group.key, file.size);
      emitProgress();
      return;
    }

    const completedForGroup: any[] = [];
    let stalledCount = 0;
    let adaptiveChunkBytes = Math.min(maxChunkBytes, 4 * 1024 * 1024);

    while (activeTargets.length > 0) {
      const step = computeNextMetaResumableStep(activeTargets, file.size, adaptiveChunkBytes, {
        ignoreMetaWindowCap: true,
      });
      if (step.completedTargets.length > 0) {
        completedForGroup.push(...step.completedTargets);
      }
      if (step.done) {
        activeTargets = [];
        loadedByGroup.set(group.key, file.size);
        emitProgress(null);
        break;
      }

      const { offset } = step;
      const compactTargets = buildCompactMetaTargetHeaderPayload(step.incompleteTargets);

      let attempt = 0;
      let currentStepSize = step.stepSize;
      let chunkResult: { ok: boolean; status: number; data?: any; message?: string };
      while (true) {
        const chunk = file.slice(offset, offset + currentStepSize);
        chunkResult = await uploadChunkViaXhr({
          url: activeChunkUrl,
          chunk,
          token: params.token,
          headers: {
            'x-meta-offset': String(offset),
            'x-meta-targets': encodeURIComponent(JSON.stringify(compactTargets)),
          },
          onChunkProgress: (loadedInChunk) => {
            loadedByGroup.set(group.key, Math.min(file.size, offset + loadedInChunk));
            emitProgress(attempt > 0 ? `Retrying chunk (${attempt + 1}/3)...` : null);
          },
          onWaitingForMeta: () => {
            emitProgress('Syncing chunk with Facebook...');
          },
        });

        const isRetryable =
          chunkResult.status === 0 ||
          chunkResult.status === 408 ||
          chunkResult.status === 429 ||
          chunkResult.status >= 502;
        if (chunkResult.ok || attempt >= 2 || !isRetryable) {
          break;
        }
        attempt += 1;
        adaptiveChunkBytes = computeAdaptiveChunkBytes(
          currentStepSize,
          maxChunkBytes,
          latestSpeedBytesPerSec,
          true,
        );
        currentStepSize = Math.max(1, Math.min(adaptiveChunkBytes, file.size - offset));
        emitProgress(
          currentStepSize < step.stepSize
            ? `Connection unstable — retrying smaller chunk (${attempt + 1}/3)...`
            : `Reconnecting chunk (${attempt + 1}/3)...`,
        );
        await new Promise((r) => setTimeout(r, 900 * attempt));
      }

      if (!chunkResult.ok) {
        const errMsg = chunkResult.message || 'Failed while uploading video chunk to Facebook.';
        if (!fatalErrorMessage) fatalErrorMessage = errMsg;
        for (const t of step.incompleteTargets) {
          allFailedTargets.push({
            pageConfigId: t.pageConfigId,
            pageName: t.pageName,
            fbPageId: t.fbPageId,
            pageUrl: t.pageUrl,
            linkedFacebookPageId: t.linkedFacebookPageId || null,
            error: errMsg,
          });
        }
        break;
      }

      // Chunk succeeded cleanly — ramp chunk size up on fast links, keep modest on slow links.
      adaptiveChunkBytes = computeAdaptiveChunkBytes(
        adaptiveChunkBytes,
        maxChunkBytes,
        latestSpeedBytesPerSec,
        false,
      );

      const returnedFailedTargets: any[] = Array.isArray(chunkResult.data?.failedTargets)
        ? chunkResult.data.failedTargets
        : [];
      if (returnedFailedTargets.length > 0) {
        allFailedTargets.push(...returnedFailedTargets);
      }

      const metaByPageId = new Map(activeTargets.map((t) => [t.pageConfigId, t]));
      const updatedTargets = Array.isArray(chunkResult.data?.updatedTargets)
        ? chunkResult.data.updatedTargets.map((t: any) => ({
            ...(metaByPageId.get(t.pageConfigId) || {}),
            ...t,
          }))
        : [];

      const accountedIds = new Set<string>([
        ...updatedTargets.map((t: any) => String(t.pageConfigId)),
        ...returnedFailedTargets.map((f: any) => String(f.pageConfigId)),
      ]);
      for (const sent of step.incompleteTargets) {
        if (!accountedIds.has(String(sent.pageConfigId))) {
          allFailedTargets.push({
            pageConfigId: sent.pageConfigId,
            pageName: sent.pageName,
            fbPageId: sent.fbPageId,
            pageUrl: sent.pageUrl,
            linkedFacebookPageId: sent.linkedFacebookPageId || null,
            error: 'Upload session was dropped during chunk transfer. Please retry this page.',
          });
        }
      }

      activeTargets = updatedTargets;

      const nextStep = computeNextMetaResumableStep(activeTargets, file.size, maxChunkBytes);
      if (!nextStep.done && nextStep.offset <= offset) {
        stalledCount += 1;
        if (stalledCount >= 3) {
          const stallMsg =
            'Meta upload session stopped advancing bytes. Please check the video format and try again.';
          if (!fatalErrorMessage) fatalErrorMessage = stallMsg;
          for (const t of nextStep.incompleteTargets) {
            allFailedTargets.push({
              pageConfigId: t.pageConfigId,
              pageName: t.pageName,
              fbPageId: t.fbPageId,
              pageUrl: t.pageUrl,
              linkedFacebookPageId: t.linkedFacebookPageId || null,
              error: stallMsg,
            });
          }
          if (nextStep.completedTargets.length > 0) {
            completedForGroup.push(...nextStep.completedTargets);
          }
          activeTargets = [];
          break;
        }
      } else {
        stalledCount = 0;
      }

      loadedByGroup.set(
        group.key,
        Math.min(file.size, nextStep.done ? file.size : Math.max(offset, nextStep.offset)),
      );
      emitProgress();
    }

    finalReadyTargets.push(...completedForGroup);
  });

  if (finalReadyTargets.length === 0) {
    return {
      success: false,
      message:
        allFailedTargets[0]?.error ||
        fatalErrorMessage ||
        'Video upload did not complete for any selected Facebook page.',
    };
  }

  // Finalize Meta upload_phase=finish + auto-submit + history (idempotent via idempotencyKey)
  params.onProgress({
    loaded: totalUniqueBytes,
    total: totalUniqueBytes,
    percent: 100,
    speedBytesPerSec: 0,
    etaSeconds: 0,
    dedupSavedBytes,
    phase: 'publishing',
    statusNote: 'Finalizing and verifying video links on Facebook...',
  });

  let publishRes: Response | null = null;
  for (let finishAttempt = 0; finishAttempt < 2; finishAttempt += 1) {
    try {
      const attempt = await fetch(activeFinishUrl, {
        method: 'POST',
        credentials: 'include',
        headers: authHeaders,
        signal: AbortSignal.timeout(150000),
        body: JSON.stringify({
          ...params.payload,
          sourceMode: params.sourceMode,
          metaReadyTargets: finalReadyTargets,
          metaFailedTargets: allFailedTargets,
        }),
      });
      if (
        (attempt.status === 502 || attempt.status === 503 || attempt.status === 504) &&
        finishAttempt === 0
      ) {
        params.onProgress({
          loaded: totalUniqueBytes,
          total: totalUniqueBytes,
          percent: 100,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          dedupSavedBytes,
          phase: 'publishing',
          statusNote: 'Facebook responded slowly — retrying final publish...',
        });
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      publishRes = attempt;
      break;
    } catch {
      if (finishAttempt === 0) {
        params.onProgress({
          loaded: totalUniqueBytes,
          total: totalUniqueBytes,
          percent: 100,
          speedBytesPerSec: 0,
          etaSeconds: 0,
          dedupSavedBytes,
          phase: 'publishing',
          statusNote: 'Reconnecting to verify published videos...',
        });
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      return {
        success: false,
        message: 'Timed out while finalizing video on Facebook. Check Broadcast History before retrying.',
      };
    }
  }
  if (!publishRes) {
    return { success: false, message: 'Could not finalize video publish on Facebook.' };
  }
  const publishJson = await publishRes.json().catch(() => null);
  if (publishJson && typeof publishJson === 'object') {
    return publishJson;
  }
  return {
    success: false,
    message: `Publish failed with status ${publishRes.status || 500}`,
  };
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

  const [pageVideoFiles, setPageVideoFiles] = useState<Record<string, File | null>>({});
  const [pageVideoUrls, setPageVideoUrls] = useState<Record<string, string>>({});
  const [pageVideoErrors, setPageVideoErrors] = useState<Record<string, string>>({});
  const [pageVideoPreviewUrls, setPageVideoPreviewUrls] = useState<Record<string, string | null>>({});

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [postStatus, setPostStatus] = useState<'publish' | 'draft'>('publish');
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [creditWorkerId, setCreditWorkerId] = useState('');
  const [pageSearch, setPageSearch] = useState('');
  const [pageFilter, setPageFilter] = useState<'all' | 'connected' | 'attention'>('all');
  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressInfo | null>(null);
  const [isUploadOverlayMinimized, setIsUploadOverlayMinimized] = useState(false);
  const [isFileUploadActive, setIsFileUploadActive] = useState(false);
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
        if (typeof saved.category === 'string' && CATEGORIES.includes(saved.category)) {
          setCategory(saved.category);
        }
        if (saved.postStatus === 'draft' || saved.postStatus === 'publish') {
          setPostStatus(saved.postStatus);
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
          postStatus,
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
    postStatus,
    autoSubmit,
    creditWorkerId,
  ]);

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
    if (!editingBroadcast) return;
    setTitle(editingBroadcast.title || '');
    setDescription(editingBroadcast.description || '');
    setCategory(editingBroadcast.category || CATEGORIES[0]);
    setPostStatus(editingBroadcast.status || 'publish');
  }, [editingBroadcast]);

  const clearComposer = (clearDraftStorage = true) => {
    setTitle('');
    setDescription('');
    setPageVideoFiles({});
    setPageVideoUrls({});
    setPageVideoErrors({});
    setUploadProgress(null);
    idempotencyKeyRef.current = createIdempotencyKey();
    if (clearDraftStorage && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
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

  const uploadDedupSummary = useMemo(() => {
    const attached = selectedPagesObjects
      .map((p) => {
        const f = pageVideoFiles[p._id];
        if (!f) return null;
        return { field: `page:${p._id}`, key: getFileDedupKey(f), size: f.size };
      })
      .filter((x): x is { field: string; key: string; size: number } => Boolean(x));
    return summarizeUploadDedup(attached);
  }, [selectedPagesObjects, pageVideoFiles]);

  const tokenSyncSummary = useMemo(
    () => summarizeLocalTokenSyncReadiness(selectedPagesObjects),
    [selectedPagesObjects],
  );

  const isRemoteBackend = getApiBaseUrl() !== '/api';

  const needsDirectUploadTokens =
    !isEditing &&
    !isRemoteBackend &&
    selectedPagesObjects.length > 0 &&
    tokenSyncSummary.unsyncedCount > 0 &&
    selectedPagesObjects.some((p) => Boolean(pageVideoFiles[p._id]));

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
      selectedPagesObjects.length > 0 && perPageReadyCount === selectedPagesObjects.length;

    return {
      hasTitle: title.trim().length >= 3,
      hasVideo,
      hasPages: effectiveSelectedIds.length > 0,
    };
  }, [isEditing, title, effectiveSelectedIds.length, selectedPagesObjects.length, perPageReadyCount]);

  const canSubmit = readiness.hasTitle && readiness.hasVideo && readiness.hasPages && !isPublishing;
  const hasDraftInput = Boolean(
    title.trim() ||
      description.trim() ||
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
        message: `Attach a video file or HTTPS URL for all ${selectedPagesObjects.length} selected page(s).`,
      });
      return;
    }
    if (!readiness.hasPages) {
      onFeedback({ type: 'error', message: 'Select at least one active Facebook page.' });
      return;
    }

    const hasAnyUploadFile = selectedPagesObjects.some((p) => Boolean(pageVideoFiles[p._id]));

    if (
      hasAnyUploadFile &&
      !isRemoteBackend &&
      tokenSyncSummary.totalActive > 0 &&
      tokenSyncSummary.syncedCount === 0
    ) {
      const sampleNames = tokenSyncSummary.unsyncedPages
        .slice(0, 3)
        .map((p) => p.name)
        .join(', ');
      onFeedback({
        type: 'error',
        message: `Direct video upload needs each page's Access Token synced once here (${sampleNames}${tokenSyncSummary.unsyncedCount > 3 ? ` +${tokenSyncSummary.unsyncedCount - 3} more` : ''}). Click "Sync Page Tokens" to paste them in one step.`,
      });
      if (isAdminOrManager && onOpenSyncTokens) {
        onOpenSyncTokens();
      }
      return;
    }

    publishingLockRef.current = true;
    setIsPublishing(true);
    setIsUploadOverlayMinimized(false);
    setIsFileUploadActive(hasAnyUploadFile);
    setUploadProgress(null);
    onFeedback(null);

    try {
      let res: { success: boolean; data?: IFacebookVideoBroadcast; message?: string };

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
        const initialTotal = Math.max(
          1,
          uploadDedupSummary.uniqueTotalBytes || totalUploadBytes,
        );
        setUploadProgress({
          loaded: 0,
          total: initialTotal,
          percent: 0,
          dedupSavedBytes: uploadDedupSummary.savedBytes,
          phase: 'preparing',
        });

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
            setUploadProgress({
              ...progress,
              phase: progress.percent >= 100 ? 'publishing' : 'uploading',
            });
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
              thumbnailUrl: '',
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
            thumbnailUrl: '',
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

      if (res.data) {
        setLatestBroadcast(res.data);
      }

      if (res.success && res.data) {
        clearComposer(true);
        onBroadcastSuccess(res.data);
        window.dispatchEvent(new Event('newswork:notifications-updated'));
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
      setIsUploadOverlayMinimized(false);
      setIsFileUploadActive(false);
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
    idempotencyKeyRef.current = createIdempotencyKey();
    onFeedback({
      type: 'success',
      message: `Prepared retry for ${retryIds.length} failed Facebook page(s). Re-select the video file(s) to upload.`,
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
              {/* Per-Page Videos */}
              {!isEditing && (
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Layers className="h-3.5 w-3.5 text-[#1877F2]" />
                      <span>Per-Page Videos</span>
                    </span>
                    <span className="text-[11px] font-bold text-[#1877F2] tabular-nums">
                      {perPageReadyCount} / {selectedPagesObjects.length} ready
                    </span>
                  </div>

                  <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                    <div>
                      <p className="text-xs font-extrabold text-slate-900">
                        Assign Separate Pre-Branded Video Per Page
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Attach each page&apos;s own logo-burned MP4 file (up to 10 GB) or HTTPS CDN link.
                      </p>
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
                      const needsSync = !isRemoteBackend && page.localUploadSynced === false;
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
                            : 'Ask an Admin or Manager to fix and sync page tokens once.'}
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
                      {`Per-page videos ready (${perPageReadyCount}/${selectedPagesObjects.length})`}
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

            {/* Live Upload Progress Card */}
            {isPublishing && !isEditing && (
              <VideoUploadInlineCard
                progress={uploadProgress}
                targetCount={selectedPagesObjects.length || effectiveSelectedIds.length}
                hasFileUpload={isFileUploadActive}
                postStatus={postStatus}
                onExpand={
                  isUploadOverlayMinimized
                    ? () => setIsUploadOverlayMinimized(false)
                    : undefined
                }
              />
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
        videoSrc={null}
        perPageVideoSrcs={pageVideoPreviewUrls}
        applyPageWatermarks={false}
        thumbnailUrl=""
        targetPages={selectedPagesObjects.length > 0 ? selectedPagesObjects : activePages}
        durationLabel={null}
        orientationLabel={null}
      />

      <VideoUploadOverlay
        open={isPublishing && !isEditing}
        minimized={isUploadOverlayMinimized}
        onMinimize={() => setIsUploadOverlayMinimized(true)}
        title={title}
        targetPages={selectedPagesObjects}
        progress={uploadProgress}
        hasFileUpload={isFileUploadActive}
        postStatus={postStatus}
      />
    </div>
  );
}
