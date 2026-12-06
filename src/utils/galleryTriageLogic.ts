/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { PreviewStateInfo, ScrapedImage } from './scraperLogic';
import { getEffectiveDimensions } from './scraperLogic';

export type TriageFlag = 'keep' | 'reject' | null;
export type TriageFilterMode = 'all' | 'keep' | 'reject' | 'rated';
export type TriageMap = Record<string, 'keep' | 'reject'>;
export type RatingMap = Record<string, number>;

export const GALLERY_WINDOW_INITIAL = 60;
export const GALLERY_WINDOW_STEP = 60;
export const MAX_COMPARE_IMAGES = 4;

export interface TriageCounts {
  keep: number;
  reject: number;
  untriaged: number;
  rated: number;
}

/** Counts keepers, rejects, untriaged, and star-rated items across the gallery. */
export function computeTriageCounts(
  images: ScrapedImage[],
  triageMap: TriageMap,
  ratingMap: RatingMap
): TriageCounts {
  let keep = 0;
  let reject = 0;
  let rated = 0;

  for (const img of images) {
    const flag = triageMap[img.id];
    if (flag === 'keep') keep++;
    else if (flag === 'reject') reject++;

    const stars = ratingMap[img.id];
    if (typeof stars === 'number' && stars >= 1 && stars <= 5) {
      rated++;
    }
  }

  return {
    keep,
    reject,
    untriaged: Math.max(0, images.length - keep - reject),
    rated,
  };
}

/** Applies the quick triage / rating filter on top of already-filtered images. */
export function filterImagesByTriage(
  images: ScrapedImage[],
  mode: TriageFilterMode,
  triageMap: TriageMap,
  ratingMap: RatingMap
): ScrapedImage[] {
  if (mode === 'all') return images;
  if (mode === 'keep') {
    return images.filter((img) => triageMap[img.id] === 'keep');
  }
  if (mode === 'reject') {
    return images.filter((img) => triageMap[img.id] === 'reject');
  }
  return images.filter((img) => {
    const stars = ratingMap[img.id];
    return typeof stars === 'number' && stars >= 1;
  });
}

/** Clamps star ratings into 0 (unrated) or integers 1..5. */
export function normalizeStarRating(rating: number): number {
  if (!Number.isFinite(rating) || rating <= 0) return 0;
  return Math.min(5, Math.max(1, Math.round(rating)));
}

/** Determines whether the Compare Side-by-Side modal can open cleanly (2–4 items). */
export function canCompareSelection(selectedCount: number): boolean {
  return selectedCount >= 2 && selectedCount <= MAX_COMPARE_IMAGES;
}

/**
 * Estimates approximate encoded byte footprint for hover telemetry in Data Saver mode
 * without fetching remote image headers.
 */
export function estimateImageByteSizeLabel(
  img: ScrapedImage,
  previewInfo?: PreviewStateInfo
): string | null {
  const fmt = (img.format || '').toLowerCase();
  if (fmt === 'svg') return 'Vector';

  const dims = getEffectiveDimensions(img, previewInfo);
  if (!dims.width || !dims.height || dims.width <= 0 || dims.height <= 0) {
    return null;
  }

  const pixels = dims.width * dims.height;
  // Heuristic bytes per pixel by encoded format
  let bpp = 0.28; // jpg / webp typical photographic weight
  if (fmt === 'png') bpp = 0.85;
  else if (fmt === 'webp' || fmt === 'avif') bpp = 0.2;
  else if (fmt === 'gif') bpp = 0.45;
  else if (fmt === 'bmp' || fmt === 'tiff') bpp = 2.4;

  const estimatedBytes = Math.max(4 * 1024, Math.round(pixels * bpp));
  if (estimatedBytes >= 1024 * 1024) {
    return `~${(estimatedBytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `~${Math.max(1, Math.round(estimatedBytes / 1024))} KB`;
}

/** Slices a list for incremental DOM windowing while reporting remaining counts. */
export function sliceWindowedItems<T>(
  items: T[],
  limit: number
): { visibleItems: T[]; hasMore: boolean; remainingCount: number } {
  const safeLimit = Math.max(1, Math.floor(limit));
  if (items.length <= safeLimit) {
    return { visibleItems: items, hasMore: false, remainingCount: 0 };
  }
  return {
    visibleItems: items.slice(0, safeLimit),
    hasMore: true,
    remainingCount: items.length - safeLimit,
  };
}

/** Advances the incremental window limit without exceeding total count. */
export function computeNextWindowLimit(
  currentLimit: number,
  totalCount: number,
  step: number = GALLERY_WINDOW_STEP
): number {
  if (totalCount <= 0) return GALLERY_WINDOW_INITIAL;
  return Math.min(totalCount, Math.max(GALLERY_WINDOW_INITIAL, currentLimit) + Math.max(1, step));
}
