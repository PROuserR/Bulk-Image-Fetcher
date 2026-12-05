/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { computeMatchedAspectDimensions } from './comfyWorkflowUtils';
import {
  clampDimension,
  type GeneratedImageArtifact,
  type ImageGenRequestParams,
  mapDimensionsToGeminiAspectRatio,
  type ReferenceImageSlot,
} from './localImageGenConfig';

export type BatchQueueItemStatus = 'pending' | 'processing' | 'done' | 'error';

export interface BatchQueueItem {
  id: string;
  filename: string;
  sourceDataUrl: string;
  sourceWidth?: number;
  sourceHeight?: number;
  status: BatchQueueItemStatus;
  error?: string;
  outputArtifact?: GeneratedImageArtifact;
  startedAt?: number;
  finishedAt?: number;
}

export interface BatchQueueSummary {
  total: number;
  pending: number;
  processing: number;
  done: number;
  error: number;
  completedPercent: number;
}

export interface AppendBatchInput {
  id?: string;
  filename: string;
  sourceDataUrl: string;
  sourceWidth?: number;
  sourceHeight?: number;
}

export const MAX_BATCH_QUEUE_ITEMS = 50;

export function summarizeBatchQueue(items: BatchQueueItem[]): BatchQueueSummary {
  let pending = 0;
  let processing = 0;
  let done = 0;
  let error = 0;

  for (const item of items) {
    if (item.status === 'pending') pending += 1;
    else if (item.status === 'processing') processing += 1;
    else if (item.status === 'done') done += 1;
    else if (item.status === 'error') error += 1;
  }

  const total = items.length;
  const finished = done + error;
  const completedPercent = total > 0 ? Math.round((finished / total) * 100) : 0;

  return {
    total,
    pending,
    processing,
    done,
    error,
    completedPercent,
  };
}

export function appendBatchQueueItems(
  current: BatchQueueItem[],
  additions: AppendBatchInput[],
  maxItems: number = MAX_BATCH_QUEUE_ITEMS
): BatchQueueItem[] {
  if (!additions.length) return current;

  const existingSignatures = new Set(
    current.map((item) => `${item.filename}::${item.sourceDataUrl.slice(0, 128)}::${item.sourceDataUrl.length}`)
  );

  const next = [...current];
  let idxOffset = 0;

  for (const input of additions) {
    if (next.length >= maxItems) break;
    if (!input.sourceDataUrl) continue;
    const cleanName = input.filename.trim() || `image-${next.length + 1}.png`;
    const sig = `${cleanName}::${input.sourceDataUrl.slice(0, 128)}::${input.sourceDataUrl.length}`;
    if (existingSignatures.has(sig)) continue;
    existingSignatures.add(sig);

    idxOffset += 1;
    next.push({
      id: input.id || `batch-${Date.now()}-${idxOffset}-${Math.random().toString(36).slice(2, 6)}`,
      filename: cleanName,
      sourceDataUrl: input.sourceDataUrl,
      sourceWidth: input.sourceWidth,
      sourceHeight: input.sourceHeight,
      status: 'pending',
    });
  }

  return next;
}

export function removeBatchQueueItem(current: BatchQueueItem[], targetId: string): BatchQueueItem[] {
  return current.filter((item) => item.id !== targetId);
}

export function clearCompletedBatchItems(current: BatchQueueItem[]): BatchQueueItem[] {
  return current.filter((item) => item.status !== 'done');
}

export function retryFailedBatchItems(current: BatchQueueItem[]): BatchQueueItem[] {
  return current.map((item) =>
    item.status === 'error'
      ? { ...item, status: 'pending', error: undefined }
      : item
  );
}

export function resetAllBatchItemsToPending(current: BatchQueueItem[]): BatchQueueItem[] {
  return current.map((item) => ({
    ...item,
    status: 'pending',
    error: undefined,
    outputArtifact: undefined,
    startedAt: undefined,
    finishedAt: undefined,
  }));
}

export type BatchResolutionMode = 'original' | 'match-aspect' | 'custom';

export function resolveBatchItemDimensions(
  item: Pick<BatchQueueItem, 'sourceWidth' | 'sourceHeight'>,
  fallbackWidth: number,
  fallbackHeight: number,
  resolutionModeOrMatch: BatchResolutionMode | boolean
): {
  width: number;
  height: number;
  targetPixelWidth: number;
  targetPixelHeight: number;
  preserveExactResolution: boolean;
} {
  const mode: BatchResolutionMode =
    typeof resolutionModeOrMatch === 'boolean'
      ? resolutionModeOrMatch
        ? 'match-aspect'
        : 'custom'
      : resolutionModeOrMatch;

  const hasSourceDims =
    typeof item.sourceWidth === 'number' &&
    item.sourceWidth > 0 &&
    typeof item.sourceHeight === 'number' &&
    item.sourceHeight > 0;

  if (mode === 'original' && hasSourceDims) {
    const pxW = Math.min(4096, Math.max(64, Math.round(item.sourceWidth!)));
    const pxH = Math.min(4096, Math.max(64, Math.round(item.sourceHeight!)));
    return {
      width: clampDimension(pxW),
      height: clampDimension(pxH),
      targetPixelWidth: pxW,
      targetPixelHeight: pxH,
      preserveExactResolution: true,
    };
  }

  if (mode === 'match-aspect' && hasSourceDims) {
    const matched = computeMatchedAspectDimensions(item.sourceWidth!, item.sourceHeight!);
    return {
      width: matched.width,
      height: matched.height,
      targetPixelWidth: matched.width,
      targetPixelHeight: matched.height,
      preserveExactResolution: false,
    };
  }

  const customW = Math.min(4096, Math.max(64, Math.round(fallbackWidth || 1024)));
  const customH = Math.min(4096, Math.max(64, Math.round(fallbackHeight || 1024)));
  return {
    width: clampDimension(customW),
    height: clampDimension(customH),
    targetPixelWidth: customW,
    targetPixelHeight: customH,
    preserveExactResolution: true,
  };
}

export function buildBatchItemRequestParams(params: {
  item: BatchQueueItem;
  prompt: string;
  negativePrompt: string;
  fallbackWidth: number;
  fallbackHeight: number;
  matchItemAspect?: boolean;
  batchResolutionMode?: BatchResolutionMode;
  steps: number;
  cfgScale: number;
  sampler: string;
  baseSeed: number;
  itemIndex: number;
  denoisingStrength: number;
  isOnlineBackend: boolean;
  geminiImageSize?: '1K' | '2K' | '4K';
  extraReferences?: ReferenceImageSlot[];
}): ImageGenRequestParams {
  const {
    item,
    prompt,
    negativePrompt,
    fallbackWidth,
    fallbackHeight,
    matchItemAspect = true,
    batchResolutionMode,
    steps,
    cfgScale,
    sampler,
    baseSeed,
    itemIndex,
    denoisingStrength,
    isOnlineBackend,
    geminiImageSize,
    extraReferences,
  } = params;

  const dims = resolveBatchItemDimensions(
    item,
    fallbackWidth,
    fallbackHeight,
    batchResolutionMode ?? matchItemAspect
  );

  const resolvedSeed = baseSeed >= 0 ? baseSeed + itemIndex : -1;

  return {
    mode: 'img2img',
    prompt,
    negativePrompt,
    width: dims.width,
    height: dims.height,
    steps,
    cfgScale,
    sampler,
    seed: resolvedSeed,
    batchCount: 1,
    denoisingStrength,
    initImageDataUrl: item.sourceDataUrl,
    ...(extraReferences && extraReferences.length > 0 ? { extraReferences } : {}),
    aspectRatio: isOnlineBackend
      ? mapDimensionsToGeminiAspectRatio(dims.targetPixelWidth, dims.targetPixelHeight)
      : undefined,
    imageSize: isOnlineBackend ? geminiImageSize || '1K' : undefined,
    preserveExactResolution: dims.preserveExactResolution,
    targetPixelWidth: dims.targetPixelWidth,
    targetPixelHeight: dims.targetPixelHeight,
  };
}

export function buildBatchOutputFilename(
  sourceFilename: string,
  index: number,
  presetOrTag?: string
): string {
  const withoutExt = sourceFilename.replace(/\.[a-z0-9]{1,8}$/i, '').trim() || `image-${index + 1}`;
  const cleanBase = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const tag = presetOrTag
    ? `-${presetOrTag
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24)}`
    : '-edited';
  return `${String(index + 1).padStart(3, '0')}-${cleanBase || 'image'}${tag}.png`;
}

export interface RunBatchImageProcessingOptions {
  items: BatchQueueItem[];
  signal?: AbortSignal;
  processItem: (
    item: BatchQueueItem,
    queueIndex: number,
    signal?: AbortSignal
  ) => Promise<GeneratedImageArtifact>;
  onUpdateItems: (updater: (prev: BatchQueueItem[]) => BatchQueueItem[]) => void;
  onItemSuccess?: (artifact: GeneratedImageArtifact, item: BatchQueueItem) => void;
  onStatus?: (message: string) => void;
}

export interface RunBatchImageProcessingResult {
  processedCount: number;
  failedCount: number;
  cancelled: boolean;
}

/**
 * Sequentially executes pending (or retried) items in a batch queue.
 * Individual item failures are captured per row without stopping remaining images;
 * only an explicit AbortSignal stops the loop.
 */
export async function runBatchImageProcessing(
  options: RunBatchImageProcessingOptions
): Promise<RunBatchImageProcessingResult> {
  const { items, signal, processItem, onUpdateItems, onItemSuccess, onStatus } = options;

  const targetIndices = items
    .map((item, idx) => (item.status === 'pending' || item.status === 'error' ? idx : -1))
    .filter((idx) => idx >= 0);

  let processedCount = 0;
  let failedCount = 0;
  let cancelled = false;

  for (let step = 0; step < targetIndices.length; step++) {
    if (signal?.aborted) {
      cancelled = true;
      break;
    }

    const queueIndex = targetIndices[step];
    const target = items[queueIndex];
    const startedAt = Date.now();

    onStatus?.(`Processing ${step + 1} of ${targetIndices.length}: ${target.filename}`);

    onUpdateItems((prev) =>
      prev.map((entry) =>
        entry.id === target.id
          ? { ...entry, status: 'processing', error: undefined, startedAt }
          : entry
      )
    );

    try {
      const artifact = await processItem(target, queueIndex, signal);
      const finishedAt = Date.now();
      processedCount += 1;

      onUpdateItems((prev) =>
        prev.map((entry) =>
          entry.id === target.id
            ? {
                ...entry,
                status: 'done',
                error: undefined,
                outputArtifact: artifact,
                finishedAt,
              }
            : entry
        )
      );
      onItemSuccess?.(artifact, target);
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        cancelled = true;
        onUpdateItems((prev) =>
          prev.map((entry) =>
            entry.id === target.id
              ? { ...entry, status: 'pending', error: undefined, startedAt: undefined }
              : entry
          )
        );
        break;
      }

      failedCount += 1;
      const errMessage = err?.message || 'Failed to process image';
      onUpdateItems((prev) =>
        prev.map((entry) =>
          entry.id === target.id
            ? {
                ...entry,
                status: 'error',
                error: errMessage,
                finishedAt: Date.now(),
              }
            : entry
        )
      );
    }
  }

  return {
    processedCount,
    failedCount,
    cancelled,
  };
}
