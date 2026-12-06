/**
 * @module workspaceTransferHelpers
 * Pure state-transfer, Working Tray deduplication, and download checkpoint
 * persistence helpers extracted from the root workspace controller (`App.tsx`)
 * for testability and predictable React memoization.
 */

import type { ScrapedImage } from './scraperLogic';
import type { ArchiveFormat } from './downloader';
import type { ResumableArchiveState } from './archiveDownloader';
import type { ProgressiveDownloadProgress } from './progressiveDownloader';

export const PAUSED_DIRECT_STORAGE_KEY = 'fullres_paused_direct_v1';
export const PAUSED_ARCHIVE_STORAGE_KEY = 'fullres_paused_archive_v1';
export const CAPTURE_SHOW_PREVIEWS_STORAGE_KEY = 'fv_capture_show_previews_v1';
export const MAX_WORKING_TRAY_ITEMS = 24;

export function readCaptureShowPreviewsPreference(
  storage: Storage | null | undefined
): boolean {
  try {
    const raw = storage?.getItem(CAPTURE_SHOW_PREVIEWS_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function writeCaptureShowPreviewsPreference(
  storage: Storage | null | undefined,
  showPreviews: boolean
): void {
  try {
    storage?.setItem(CAPTURE_SHOW_PREVIEWS_STORAGE_KEY, showPreviews ? 'true' : 'false');
  } catch {
    // ignore storage quota / private mode errors
  }
}

export interface PersistedDirectSaveContext {
  images: ScrapedImage[];
  sourceUrl: string;
  relayUrl: string;
  directoryHandle?: any;
  modeLabel: string;
}

export interface PersistedArchiveContext {
  images: ScrapedImage[];
  pageTitle: string;
  sourceUrl: string;
  relayUrl: string;
  format: ArchiveFormat;
}

/**
 * Strips bulky or transient fields from a `ScrapedImage` before persisting
 * paused download checkpoints into `localStorage`.
 */
export function compactImageForStorage(img: ScrapedImage): ScrapedImage {
  return {
    id: img.id,
    thumbnailUrl: img.thumbnailUrl,
    fullUrl: img.fullUrl,
    fallbackUrl: img.fallbackUrl,
    linkedPageUrl: img.linkedPageUrl,
    altText: img.altText,
    filename: img.filename,
    format: img.format,
    isUnshrunk: img.isUnshrunk,
    unshrinkMethod: img.unshrinkMethod || 'Direct URL',
    resolutionTier: img.resolutionTier,
    galleryId: img.galleryId,
    galleryTitle: img.galleryTitle,
    galleryUrl: img.galleryUrl,
  };
}

/**
 * Merges newly staged images into the cross-studio Working Tray without
 * creating duplicate `(id, fullUrl)` entries, keeping the newest items bounded.
 */
export function mergeWorkingTrayItems(
  prev: readonly ScrapedImage[],
  targets: readonly ScrapedImage[],
  maxItems = MAX_WORKING_TRAY_ITEMS
): { next: ScrapedImage[]; addedCount: number } {
  if (!targets || targets.length === 0) {
    return { next: prev as ScrapedImage[], addedCount: 0 };
  }

  const existingKeys = new Set(prev.map((item) => `${item.id}::${item.fullUrl}`));
  const additions: ScrapedImage[] = [];

  for (const target of targets) {
    const key = `${target.id}::${target.fullUrl}`;
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      additions.push(target);
    }
  }

  if (additions.length === 0) {
    return { next: prev as ScrapedImage[], addedCount: 0 };
  }

  const combined = [...prev, ...additions];
  return {
    next: maxItems > 0 ? combined.slice(-maxItems) : combined,
    addedCount: additions.length,
  };
}

/**
 * Shallow equality helper for `Set<string>` used to skip redundant React state
 * updates during high-frequency pointer/marquee interactions.
 */
export function areStringSetsEqual(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export function clearPausedDirectSaveStorage(storage: Storage | null | undefined): void {
  try {
    storage?.removeItem(PAUSED_DIRECT_STORAGE_KEY);
  } catch {
    // ignore storage quota / private mode restrictions
  }
}

export function writePausedDirectSaveToStorage(
  storage: Storage | null | undefined,
  progress: ProgressiveDownloadProgress,
  context: PersistedDirectSaveContext
): void {
  try {
    if (!storage) return;
    const compactImages = context.images.slice(0, 600).map(compactImageForStorage);
    storage.setItem(
      PAUSED_DIRECT_STORAGE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        sourceUrl: context.sourceUrl,
        relayUrl: context.relayUrl,
        modeLabel: context.modeLabel,
        images: compactImages,
        progress: {
          ...progress,
          savedItemIds: (progress.savedItemIds || []).slice(0, 600),
          failedItems: (progress.failedItems || []).slice(0, 200),
          checksumEntries: (progress.checksumEntries || []).slice(0, 600),
          itemStatuses: progress.itemStatuses || {},
          currentItems: [],
        },
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function readPausedDirectSaveFromStorage(storage: Storage | null | undefined): {
  context: PersistedDirectSaveContext;
  progress: ProgressiveDownloadProgress;
} | null {
  try {
    const raw = storage?.getItem(PAUSED_DIRECT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed?.progress?.isPaused &&
      Array.isArray(parsed?.images) &&
      parsed.images.length > 0 &&
      parsed.progress.saved < parsed.progress.total
    ) {
      const modeLabel = parsed.modeLabel || 'Progressive Direct Save';
      return {
        context: {
          images: parsed.images,
          sourceUrl: parsed.sourceUrl || '',
          relayUrl: parsed.relayUrl || '',
          modeLabel,
        },
        progress: {
          ...parsed.progress,
          savedItemIds: Array.isArray(parsed.progress.savedItemIds) ? parsed.progress.savedItemIds : [],
          failedItems: Array.isArray(parsed.progress.failedItems) ? parsed.progress.failedItems : [],
          checksumEntries: Array.isArray(parsed.progress.checksumEntries)
            ? parsed.progress.checksumEntries
            : [],
          itemStatuses: parsed.progress.itemStatuses || {},
          isRunning: false,
          isPaused: true,
          isCancelled: false,
          currentItems: [],
          activeCount: 0,
        },
      };
    }
    storage?.removeItem(PAUSED_DIRECT_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

export function clearPausedArchiveStorage(storage: Storage | null | undefined): void {
  try {
    storage?.removeItem(PAUSED_ARCHIVE_STORAGE_KEY);
  } catch {
    // ignore storage restrictions
  }
}

export function writePausedArchiveToStorage(
  storage: Storage | null | undefined,
  resumeState: ResumableArchiveState,
  context: PersistedArchiveContext
): void {
  try {
    if (!storage) return;
    storage.setItem(
      PAUSED_ARCHIVE_STORAGE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        snapshot: {
          token: resumeState.token,
          filename: resumeState.filename,
          format: resumeState.format,
          contentType: resumeState.contentType,
          totalBytes: resumeState.totalBytes,
          fileCount: resumeState.fileCount,
          percent: resumeState.percent,
          fetchedImages: resumeState.fetchedImages,
          validImages: resumeState.validImages,
          totalImages: resumeState.totalImages,
        },
        context: {
          ...context,
          images: context.images.slice(0, 600).map(compactImageForStorage),
        },
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function readPausedArchiveFromStorage(storage: Storage | null | undefined): {
  resumeState: ResumableArchiveState;
  context: PersistedArchiveContext;
} | null {
  try {
    const raw = storage?.getItem(PAUSED_ARCHIVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed?.snapshot &&
      parsed?.context?.images &&
      Array.isArray(parsed.context.images) &&
      parsed.context.images.length > 0
    ) {
      const snap = parsed.snapshot;
      return {
        resumeState: {
          token: snap.token,
          filename: snap.filename,
          format: 'zip',
          contentType: snap.contentType || 'application/zip',
          totalBytes: snap.totalBytes,
          bytesLoaded: 0,
          fileCount: snap.fileCount || parsed.context.images.length,
          receivedChunks: [],
          percent: snap.percent || 0,
          fetchedImages: snap.fetchedImages || 0,
          validImages: snap.validImages || 0,
          totalImages: snap.totalImages || parsed.context.images.length,
        },
        context: parsed.context,
      };
    }
    storage?.removeItem(PAUSED_ARCHIVE_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}
