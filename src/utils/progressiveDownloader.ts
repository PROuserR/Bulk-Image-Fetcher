/**
 * @module progressiveDownloader
 * Concurrent, pausable, zero-double-fetch image download queue for saving masters individually
 * or directly into a user-selected directory via the File System Access API.
 * Enforces lossless original bytes, retries transient HTTP/network errors automatically,
 * and verifies payload integrity + disk writes before finishing.
 */
import { buildDownloadFileUrl, triggerBlobDownload } from './downloader';
import {
  captureFullResBlobFromLoadedDomImage,
  dedupeImageBlobFetch,
  getCachedImageBlob,
  getFullResReusablePreviewUrl,
  isSameOriginOrLocalImageUrl,
  setCachedImageBlob,
} from './clientImageCache';
import { computeSha256Hex, type ChecksumEntry } from './checksumUtils';
import {
  hasTruncatedContentLength,
  isRetryableHttpStatus,
  parseRetryAfterMs,
  validateImageBlob,
} from './downloadIntegrity';

export function isCacheResolvedVia(via?: string): boolean {
  return (
    via === 'memory-cache' ||
    via === 'preview-http-cache' ||
    via === 'dom-preview-cache'
  );
}

/** Target image descriptor supplied to the progressive download queue. */
export interface DownloadItemInput {
  id: string;
  url: string;
  filename: string;
  fallbackUrl?: string;
  linkedPageUrl?: string;
  referer?: string;
  relayUrl?: string;
}

export type DownloadItemStatus = 'pending' | 'downloading' | 'verifying' | 'saved' | 'failed';

export type ProgressiveDownloadPhase =
  | 'downloading'
  | 'retrying'
  | 'verifying'
  | 'complete'
  | 'paused'
  | 'cancelled';

export interface FailedDownloadItem {
  id: string;
  filename: string;
  url: string;
  fallbackUrl?: string;
  linkedPageUrl?: string;
  reason: string;
}

export interface ItemProgressEntry {
  status: DownloadItemStatus;
  bytes?: number;
  sha256?: string;
  verified?: boolean;
  error?: string;
  resolvedVia?: string;
}

export interface ProgressiveDownloadProgress {
  total: number;
  completed: number;
  saved: number;
  failed: number;
  verifiedCount: number;
  activeCount: number;
  percent: number;
  bytesSaved: number;
  cacheReusedCount: number;
  phase: ProgressiveDownloadPhase;
  currentItems: string[];
  isRunning: boolean;
  isPaused: boolean;
  isCancelled: boolean;
  savedItemIds: string[];
  failedItems: FailedDownloadItem[];
  itemStatuses: Record<string, ItemProgressEntry>;
  checksumEntries: ChecksumEntry[];
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Pick<Response, 'ok' | 'status' | 'headers' | 'blob'>>;

export type SaveBlobLike = (blob: Blob, filename: string) => Promise<void> | void;

export type VerifySavedBlobLike = (
  blob: Blob,
  filename: string,
  expectedSha256: string
) => Promise<boolean> | boolean;

export interface ProgressiveResumeState {
  savedItemIds?: string[];
  bytesSaved?: number;
  itemStatuses?: Record<string, ItemProgressEntry>;
}

export interface ProgressiveDownloadOptions {
  concurrency?: number;
  staggerMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  initialProgress?: ProgressiveResumeState;
  skipChecksum?: boolean;
  fetchFn?: FetchLike;
  saveBlobFn?: SaveBlobLike;
  verifySavedBlobFn?: VerifySavedBlobLike;
  onProgress?: (progress: ProgressiveDownloadProgress) => void;
}

function sanitizeClientFilename(rawName: string, fallbackIdx: number): string {
  const cleaned = (rawName || `image_${fallbackIdx + 1}.jpg`)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  if (!cleaned) return `image_${fallbackIdx + 1}.jpg`;
  return /\.[a-z0-9]{2,5}$/i.test(cleaned) ? cleaned : `${cleaned}.jpg`;
}

/** Assigns collision-free filenames across a batch (e.g. `photo.jpg`, `photo_1.jpg`). */
export function dedupeDownloadItems(items: DownloadItemInput[]): DownloadItemInput[] {
  const seen = new Set<string>();
  return items.map((item, idx) => {
    const baseName = sanitizeClientFilename(item.filename, idx);
    const lastDot = baseName.lastIndexOf('.');
    const ext = lastDot !== -1 ? baseName.slice(lastDot) : '.jpg';
    const stem = lastDot !== -1 ? baseName.slice(0, lastDot) : baseName;

    let unique = baseName;
    let counter = 1;
    while (seen.has(unique.toLowerCase())) {
      unique = `${stem}_${counter}${ext}`;
      counter++;
    }
    seen.add(unique.toLowerCase());
    return { ...item, filename: unique };
  });
}

async function fetchValidBlobWithTimeout(
  fetchFn: FetchLike,
  targetUrl: string,
  init: RequestInit,
  timeoutMs: number,
  outerSignal?: AbortSignal
): Promise<{ blob: Blob | null; status?: number; retryable?: boolean; reason?: string }> {
  if (outerSignal?.aborted) {
    return { blob: null, retryable: false, reason: 'Cancelled' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs);
  const onOuterAbort = () => controller.abort(outerSignal?.reason);
  if (outerSignal) {
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }

  try {
    const resp = await fetchFn(targetUrl, { ...init, signal: controller.signal });
    if (!resp.ok) {
      const retryAfter = parseRetryAfterMs(resp.headers, 1500);
      return {
        blob: null,
        status: resp.status,
        retryable: isRetryableHttpStatus(resp.status),
        reason: retryAfter ? `HTTP ${resp.status} (retry ${retryAfter}ms)` : `HTTP ${resp.status}`,
      };
    }
    const contentType = (resp.headers?.get?.('content-type') || '').toLowerCase();
    const blob = await resp.blob();
    if (!blob || blob.size === 0) {
      return { blob: null, status: resp.status, retryable: true, reason: 'Empty file received' };
    }

    const truncCheck = hasTruncatedContentLength(resp.headers, blob.size);
    if (truncCheck.truncated) {
      return {
        blob: null,
        status: resp.status,
        retryable: true,
        reason: `Truncated transfer (${blob.size} of ${truncCheck.expectedBytes} bytes)`,
      };
    }

    const check = await validateImageBlob(blob, contentType || blob.type);
    if (!check.valid) {
      return {
        blob: null,
        status: resp.status,
        retryable: false,
        reason: check.reason || `Unexpected ${contentType || 'non-image'} response`,
      };
    }

    return { blob, status: resp.status };
  } catch (err: any) {
    if (outerSignal?.aborted) {
      return { blob: null, retryable: false, reason: 'Cancelled' };
    }
    return {
      blob: null,
      retryable: true,
      reason: err?.message || 'Network fetch failed',
    };
  } finally {
    clearTimeout(timer);
    if (outerSignal) {
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }
}

async function fetchWithTransientRetries(
  fetchFn: FetchLike,
  targetUrl: string,
  init: RequestInit,
  timeoutMs: number,
  outerSignal: AbortSignal | undefined,
  maxAttempts = 2
): Promise<{ blob: Blob | null; status?: number; reason?: string }> {
  let lastResult: { blob: Blob | null; status?: number; retryable?: boolean; reason?: string } = {
    blob: null,
  };

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (outerSignal?.aborted) {
      return { blob: null, reason: 'Cancelled' };
    }
    lastResult = await fetchValidBlobWithTimeout(fetchFn, targetUrl, init, timeoutMs, outerSignal);
    if (lastResult.blob) {
      return lastResult;
    }
    if (!lastResult.retryable || attempt >= maxAttempts - 1) {
      break;
    }
    const backoffMs = 150 * Math.pow(2, attempt);
    await new Promise((r) => setTimeout(r, backoffMs));
  }

  return lastResult;
}

/**
 * Resolves a single lossless image `Blob` through layered fallbacks with transient retries:
 * 1) In-memory LRU Blob cache -> 2) Reusable full-res preview HTTP cache ->
 * 3) Same-origin `/api/download-file` proxy -> 4) Direct & fallback CORS fetches.
 */
export async function fetchImageBlobWithFallbacks(
  item: DownloadItemInput,
  options: {
    fetchFn?: FetchLike;
    timeoutMs?: number;
    maxAttempts?: number;
    signal?: AbortSignal;
    useCache?: boolean;
  } = {}
): Promise<{ blob: Blob | null; resolvedVia?: string; error?: string }> {
  const fetchFn: FetchLike = options.fetchFn || (fetch as unknown as FetchLike);
  const timeoutMs = options.timeoutMs ?? 14000;
  const maxAttempts = options.maxAttempts ?? 2;
  const signal = options.signal;
  const shouldUseCache = options.useCache !== undefined ? options.useCache : !options.fetchFn;

  if (shouldUseCache && item.url) {
    const cachedBlob = getCachedImageBlob(item.url);
    if (cachedBlob) {
      return { blob: cachedBlob, resolvedVia: 'memory-cache' };
    }
  }

  let resolvedViaResult: string | undefined;
  let lastError: string | undefined;

  const executeFetch = async (): Promise<Blob | null> => {
    if (shouldUseCache && item.url) {
      const cachedPreviewUrl = getFullResReusablePreviewUrl(item.url);
      if (cachedPreviewUrl) {
        const isLocal = isSameOriginOrLocalImageUrl(cachedPreviewUrl);
        const cacheInit: RequestInit = isLocal
          ? { cache: 'force-cache' }
          : { mode: 'cors', cache: 'force-cache' };
        const cacheAttempt = await fetchValidBlobWithTimeout(
          fetchFn,
          cachedPreviewUrl,
          cacheInit,
          Math.min(timeoutMs, 6000),
          signal
        );
        if (cacheAttempt.blob) {
          resolvedViaResult = 'preview-http-cache';
          return cacheAttempt.blob;
        }
        if (signal?.aborted) {
          lastError = 'Cancelled';
          return null;
        }
      }

      if (!options.fetchFn) {
        const domBlob = await captureFullResBlobFromLoadedDomImage(item.url, item.id);
        if (domBlob) {
          resolvedViaResult = 'dom-preview-cache';
          return domBlob;
        }
      }
    }

    const proxyUrl = buildDownloadFileUrl(item.url, item.filename, item.referer, {
      fallbackUrl: item.fallbackUrl,
      linkedPageUrl: item.linkedPageUrl,
      relayUrl: item.relayUrl,
    });

    // Attempt 1: Same-origin /api/download-file proxy (handles Referer, linkedPageUrl, fallbackUrl, relayUrl)
    const proxyAttempt = await fetchWithTransientRetries(
      fetchFn,
      proxyUrl,
      {},
      timeoutMs,
      signal,
      maxAttempts
    );
    if (proxyAttempt.blob) {
      resolvedViaResult = 'proxy';
      return proxyAttempt.blob;
    }
    if (signal?.aborted) {
      lastError = 'Cancelled';
      return null;
    }

    // Attempt 2: Direct browser CORS fetch (bypasses server IP blocks / rate limits when host supports CORS)
    if (item.url && /^https?:\/\//i.test(item.url)) {
      const directAttempt = await fetchWithTransientRetries(
        fetchFn,
        item.url,
        { mode: 'cors' },
        Math.min(timeoutMs, 12000),
        signal,
        maxAttempts
      );
      if (directAttempt.blob) {
        resolvedViaResult = 'direct-cors';
        return directAttempt.blob;
      }
      if (signal?.aborted) {
        lastError = 'Cancelled';
        return null;
      }
    }

    // Attempt 3: Fallback URL direct CORS fetch
    if (item.fallbackUrl && item.fallbackUrl !== item.url && /^https?:\/\//i.test(item.fallbackUrl)) {
      const fallbackAttempt = await fetchWithTransientRetries(
        fetchFn,
        item.fallbackUrl,
        { mode: 'cors' },
        Math.min(timeoutMs, 12000),
        signal,
        maxAttempts
      );
      if (fallbackAttempt.blob) {
        resolvedViaResult = 'fallback-cors';
        return fallbackAttempt.blob;
      }
    }

    lastError = proxyAttempt.reason || 'Remote host blocked or timed out';
    return null;
  };

  const blob =
    shouldUseCache && item.url && !signal
      ? await dedupeImageBlobFetch(item.url, executeFetch)
      : await executeFetch();

  if (blob) {
    if (shouldUseCache && item.url && resolvedViaResult !== 'memory-cache' && signal) {
      setCachedImageBlob(item.url, blob);
    }
    return { blob, resolvedVia: resolvedViaResult || 'cache' };
  }

  return {
    blob: null,
    error: lastError || 'Remote host blocked or timed out',
  };
}

/** Formats a byte count into a human-readable size string (`B`, `KB`, `MB`, `GB`). */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

/**
 * Runs a bounded worker pool that fetches lossless image blobs in parallel, automatically
 * runs a low-concurrency retry pass for any missed files, verifies checksums/disk writes,
 * and serializes browser save triggers so no images are dropped.
 */
export async function runProgressiveDownloads(
  rawItems: DownloadItemInput[],
  options: ProgressiveDownloadOptions = {}
): Promise<ProgressiveDownloadProgress> {
  const items = dedupeDownloadItems(rawItems);
  const total = items.length;
  const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 4));
  const staggerMs = Math.max(0, options.staggerMs ?? 150);
  const timeoutMs = options.timeoutMs ?? 14000;
  const signal = options.signal;
  const fetchFn: FetchLike = options.fetchFn || (fetch as unknown as FetchLike);
  const saveBlobFn: SaveBlobLike =
    options.saveBlobFn || ((blob, filename) => triggerBlobDownload(blob, filename));
  const verifySavedBlobFn = options.verifySavedBlobFn;

  const alreadySavedSet = new Set<string>(options.initialProgress?.savedItemIds || []);
  const itemStatuses: Record<string, ItemProgressEntry> = {};
  const pendingItems: DownloadItemInput[] = [];
  let saved = 0;

  for (const item of items) {
    if (alreadySavedSet.has(item.id)) {
      const prior = options.initialProgress?.itemStatuses?.[item.id];
      itemStatuses[item.id] =
        prior?.status === 'saved' ? { ...prior, verified: prior.verified ?? true } : { status: 'saved', verified: true };
      saved++;
    } else {
      itemStatuses[item.id] = { status: 'pending' };
      pendingItems.push(item);
    }
  }

  const activeSet = new Set<string>();
  const failedItemsMap = new Map<string, FailedDownloadItem>();
  const savedItemIdsSet = new Set<string>(
    items.filter((it) => alreadySavedSet.has(it.id)).map((it) => it.id)
  );
  let bytesSaved = options.initialProgress?.bytesSaved ?? 0;
  let phase: ProgressiveDownloadPhase = 'downloading';

  const isPausedSignal = () => Boolean(signal?.aborted && signal.reason === 'PAUSED');
  const isCancelledSignal = () => Boolean(signal?.aborted && signal.reason !== 'PAUSED');

  const buildSnapshot = (isRunning: boolean): ProgressiveDownloadProgress => {
    const failed = failedItemsMap.size;
    const completed = saved + failed;
    const percent = total === 0 ? 100 : Math.round((completed / total) * 100);
    let cacheReusedCount = 0;
    let verifiedCount = 0;
    const checksumEntries: ChecksumEntry[] = [];

    for (const item of items) {
      const entry = itemStatuses[item.id];
      if (entry?.status === 'saved') {
        if (entry.verified) verifiedCount++;
        if (isCacheResolvedVia(entry.resolvedVia)) {
          cacheReusedCount++;
        }
        if (entry.sha256) {
          checksumEntries.push({
            id: item.id,
            filename: item.filename,
            relativePath: item.filename,
            sha256: entry.sha256,
            bytes: entry.bytes ?? 0,
            url: item.url,
            resolvedVia: entry.resolvedVia,
          });
        }
      }
    }

    return {
      total,
      completed,
      saved,
      failed,
      verifiedCount,
      activeCount: activeSet.size,
      percent,
      bytesSaved,
      cacheReusedCount,
      phase: isRunning
        ? phase
        : isPausedSignal()
          ? 'paused'
          : isCancelledSignal()
            ? 'cancelled'
            : 'complete',
      currentItems: Array.from(activeSet),
      isRunning,
      isPaused: !isRunning && isPausedSignal(),
      isCancelled: !isRunning && isCancelledSignal(),
      savedItemIds: Array.from(savedItemIdsSet),
      failedItems: Array.from(failedItemsMap.values()),
      itemStatuses: { ...itemStatuses },
      checksumEntries,
    };
  };

  const emit = (isRunning: boolean) => {
    options.onProgress?.(buildSnapshot(isRunning));
  };

  if (total === 0 || pendingItems.length === 0) {
    phase = 'complete';
    const emptySnapshot = buildSnapshot(false);
    options.onProgress?.(emptySnapshot);
    return emptySnapshot;
  }

  emit(true);

  let saveChain: Promise<void> = Promise.resolve();
  let savedTriggers = 0;

  const enqueueDiskSave = (blob: Blob, filename: string, expectedSha256: string): Promise<void> => {
    const nextTask = saveChain.then(async () => {
      if (signal?.aborted) return;
      if (savedTriggers > 0 && staggerMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, staggerMs));
      }
      if (signal?.aborted) return;

      await saveBlobFn(blob, filename);

      if (verifySavedBlobFn) {
        let verified = await verifySavedBlobFn(blob, filename, expectedSha256);
        if (!verified && !signal?.aborted) {
          // Retry disk write once if initial read-back verification mismatched
          await saveBlobFn(blob, filename);
          verified = await verifySavedBlobFn(blob, filename, expectedSha256);
        }
        if (!verified) {
          throw new Error('Saved file failed post-write SHA-256 verification');
        }
      }
      savedTriggers++;
    });
    saveChain = nextTask.catch(() => {});
    return nextTask;
  };

  const processBatch = async (
    batch: DownloadItemInput[],
    poolConcurrency: number,
    fetchOpts: { timeoutMs: number; maxAttempts: number; useCache?: boolean }
  ) => {
    let cursor = 0;

    const worker = async () => {
      while (true) {
        if (signal?.aborted) return;
        const myIndex = cursor++;
        if (myIndex >= batch.length) return;

        const item = batch[myIndex];
        failedItemsMap.delete(item.id);
        itemStatuses[item.id] = { status: 'downloading' };
        activeSet.add(item.filename);
        emit(true);

        const { blob, resolvedVia, error } = await fetchImageBlobWithFallbacks(item, {
          fetchFn,
          timeoutMs: fetchOpts.timeoutMs,
          maxAttempts: fetchOpts.maxAttempts,
          useCache: fetchOpts.useCache,
          signal,
        });

        activeSet.delete(item.filename);

        if (signal?.aborted) {
          itemStatuses[item.id] = isPausedSignal()
            ? { status: 'pending' }
            : { status: 'failed', error: 'Cancelled' };
          if (!isPausedSignal()) {
            emit(true);
          }
          return;
        }

        if (blob && blob.size > 0) {
          try {
            const payloadCheck = await validateImageBlob(blob, blob.type || 'image/jpeg');
            if (!payloadCheck.valid) {
              throw new Error(payloadCheck.reason || 'Invalid or corrupted image bytes');
            }

            const sha256 =
              (await computeSha256Hex(blob).catch(() => '')) || '';
            if (!options.skipChecksum && !sha256) {
              throw new Error('Could not compute integrity checksum');
            }

            itemStatuses[item.id] = {
              status: 'verifying',
              bytes: blob.size,
              sha256: sha256 || undefined,
              resolvedVia,
            };
            emit(true);

            await enqueueDiskSave(blob, item.filename, sha256);

            if (signal?.aborted) {
              itemStatuses[item.id] = isPausedSignal()
                ? { status: 'pending' }
                : { status: 'failed', error: 'Cancelled' };
              return;
            }

            saved++;
            bytesSaved += blob.size;
            savedItemIdsSet.add(item.id);
            itemStatuses[item.id] = {
              status: 'saved',
              bytes: blob.size,
              sha256: sha256 || undefined,
              verified: true,
              resolvedVia,
            };
          } catch (saveErr: any) {
            const reason = saveErr?.message || 'Browser refused file save';
            itemStatuses[item.id] = { status: 'failed', verified: false, error: reason };
            failedItemsMap.set(item.id, {
              id: item.id,
              filename: item.filename,
              url: item.url,
              fallbackUrl: item.fallbackUrl,
              linkedPageUrl: item.linkedPageUrl,
              reason,
            });
          }
        } else {
          const reason = error || 'Download failed';
          itemStatuses[item.id] = { status: 'failed', verified: false, error: reason };
          failedItemsMap.set(item.id, {
            id: item.id,
            filename: item.filename,
            url: item.url,
            fallbackUrl: item.fallbackUrl,
            linkedPageUrl: item.linkedPageUrl,
            reason,
          });
        }

        emit(true);
      }
    };

    const workerCount = Math.min(poolConcurrency, batch.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
  };

  // Pass 1: Concurrent download + pre-save validation + checksum/disk verify
  await processBatch(pendingItems, concurrency, {
    timeoutMs,
    maxAttempts: 2,
  });

  // Pass 2: Automatic low-concurrency recovery pass for any files missed in Pass 1
  if (failedItemsMap.size > 0 && !signal?.aborted) {
    const retryBatch = pendingItems.filter((it) => failedItemsMap.has(it.id));
    if (retryBatch.length > 0) {
      phase = 'retrying';
      emit(true);
      await processBatch(retryBatch, Math.min(2, retryBatch.length), {
        timeoutMs: Math.max(timeoutMs, 18000),
        maxAttempts: 2,
        useCache: false,
      });
    }
  }

  await saveChain;

  // Final pre-completion verification pass across all saved entries
  if (!signal?.aborted && saved > 0) {
    phase = 'verifying';
    emit(true);
    for (const item of items) {
      const st = itemStatuses[item.id];
      if (st?.status === 'saved' && (!st.bytes || (!options.skipChecksum && !st.sha256))) {
        itemStatuses[item.id] = {
          ...st,
          status: 'failed',
          verified: false,
          error: 'Missing pre-completion verification metadata',
        };
        saved = Math.max(0, saved - 1);
        savedItemIdsSet.delete(item.id);
        failedItemsMap.set(item.id, {
          id: item.id,
          filename: item.filename,
          url: item.url,
          fallbackUrl: item.fallbackUrl,
          linkedPageUrl: item.linkedPageUrl,
          reason: 'Pre-completion verification failed',
        });
      }
    }
  }

  phase = isPausedSignal() ? 'paused' : isCancelledSignal() ? 'cancelled' : 'complete';
  const finalSnapshot = buildSnapshot(false);
  options.onProgress?.(finalSnapshot);
  return finalSnapshot;
}
