import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendBatchQueueItems,
  buildBatchItemRequestParams,
  buildBatchOutputFilename,
  clearCompletedBatchItems,
  MAX_BATCH_QUEUE_ITEMS,
  removeBatchQueueItem,
  resetAllBatchItemsToPending,
  retryFailedBatchItems,
  runBatchImageProcessing,
  summarizeBatchQueue,
  type BatchQueueItem,
} from './batchImageGenLogic';
import type { GeneratedImageArtifact } from './localImageGenConfig';

function makeFakeArtifact(id: string, seed = 42): GeneratedImageArtifact {
  return {
    id,
    dataUrl: `data:image/png;base64,${id}`,
    width: 1024,
    height: 1024,
    seed,
    prompt: 'Remove watermark',
    negativePrompt: 'watermark',
    model: 'qwen_image_edit_2.1',
    backend: 'comfyui',
    steps: 36,
    cfgScale: 6,
    sampler: 'euler',
    mode: 'img2img',
    durationMs: 1200,
    createdAt: Date.now(),
  };
}

test('appendBatchQueueItems deduplicates identical files, caps at max, and preserves status counts', () => {
  const initial = appendBatchQueueItems([], [
    { filename: 'shot_01.jpg', sourceDataUrl: 'data:image/png;base64,AAA', sourceWidth: 1600, sourceHeight: 900 },
    { filename: 'shot_02.jpg', sourceDataUrl: 'data:image/png;base64,BBB', sourceWidth: 900, sourceHeight: 1600 },
    // Duplicate of shot_01 should be ignored
    { filename: 'shot_01.jpg', sourceDataUrl: 'data:image/png;base64,AAA', sourceWidth: 1600, sourceHeight: 900 },
  ]);

  assert.equal(initial.length, 2);
  assert.equal(initial[0].status, 'pending');

  const summary = summarizeBatchQueue(initial);
  assert.deepEqual(summary, {
    total: 2,
    pending: 2,
    processing: 0,
    done: 0,
    error: 0,
    completedPercent: 0,
  });

  // Cap check
  const manyInputs = Array.from({ length: MAX_BATCH_QUEUE_ITEMS + 10 }, (_, idx) => ({
    filename: `file_${idx}.png`,
    sourceDataUrl: `data:image/png;base64,IMG_${idx}`,
  }));
  const capped = appendBatchQueueItems([], manyInputs, MAX_BATCH_QUEUE_ITEMS);
  assert.equal(capped.length, MAX_BATCH_QUEUE_ITEMS);

  // Remove / clear / retry helpers
  const removed = removeBatchQueueItem(initial, initial[0].id);
  assert.equal(removed.length, 1);
  assert.equal(removed[0].filename, 'shot_02.jpg');

  const mixed: BatchQueueItem[] = [
    { ...initial[0], status: 'done', outputArtifact: makeFakeArtifact('out-1') },
    { ...initial[1], status: 'error', error: 'VRAM OOM' },
  ];
  assert.equal(summarizeBatchQueue(mixed).completedPercent, 100);
  assert.equal(clearCompletedBatchItems(mixed).length, 1);

  const retried = retryFailedBatchItems(mixed);
  assert.equal(retried[0].status, 'done');
  assert.equal(retried[1].status, 'pending');
  assert.equal(retried[1].error, undefined);

  const reset = resetAllBatchItemsToPending(mixed);
  assert.equal(reset[0].status, 'pending');
  assert.equal(reset[0].outputArtifact, undefined);
  assert.equal(reset[1].status, 'pending');
});

test('buildBatchItemRequestParams matches per-image dimensions and increments deterministic seeds', () => {
  const portraitItem: BatchQueueItem = {
    id: 'b-1',
    filename: 'portrait.jpg',
    sourceDataUrl: 'data:image/png;base64,PORTRAIT',
    sourceWidth: 800,
    sourceHeight: 1200,
    status: 'pending',
  };

  const matched = buildBatchItemRequestParams({
    item: portraitItem,
    prompt: 'Remove watermark cleanly',
    negativePrompt: 'watermark',
    fallbackWidth: 1024,
    fallbackHeight: 1024,
    matchItemAspect: true,
    steps: 36,
    cfgScale: 6.0,
    sampler: 'euler',
    baseSeed: 1000,
    itemIndex: 2,
    denoisingStrength: 0.65,
    isOnlineBackend: false,
  });

  assert.ok(matched.height > matched.width, 'Matched aspect should preserve portrait orientation');
  assert.equal(matched.seed, 1002);
  assert.equal(matched.batchCount, 1);
  assert.equal(matched.mode, 'img2img');

  const onlineFixed = buildBatchItemRequestParams({
    item: portraitItem,
    prompt: 'Remove watermark cleanly',
    negativePrompt: '',
    fallbackWidth: 1280,
    fallbackHeight: 720,
    matchItemAspect: false,
    steps: 28,
    cfgScale: 4,
    sampler: 'euler',
    baseSeed: -1,
    itemIndex: 0,
    denoisingStrength: 0.65,
    isOnlineBackend: true,
    geminiImageSize: '2K',
  });

  assert.equal(onlineFixed.aspectRatio, '16:9');
  assert.equal(onlineFixed.imageSize, '2K');
  assert.equal(onlineFixed.seed, -1);

  const extraRefs = [
    { id: 'ref-2', label: 'Outfit', dataUrl: 'data:image/png;base64,OUTFIT' },
    { id: 'ref-3', label: 'Shoes', dataUrl: 'data:image/png;base64,SHOES' },
  ];
  const withMultiRef = buildBatchItemRequestParams({
    item: portraitItem,
    prompt: 'Swap outfit from image 2 and shoes from image 3',
    negativePrompt: 'distorted hands',
    fallbackWidth: 1024,
    fallbackHeight: 1024,
    matchItemAspect: true,
    steps: 36,
    cfgScale: 5.0,
    sampler: 'euler',
    baseSeed: 500,
    itemIndex: 1,
    denoisingStrength: 0.7,
    isOnlineBackend: true,
    geminiImageSize: '1K',
    extraReferences: extraRefs,
  });

  assert.equal(withMultiRef.extraReferences?.length, 2);
  assert.equal(withMultiRef.extraReferences?.[0].label, 'Outfit');
  assert.equal(withMultiRef.extraReferences?.[1].label, 'Shoes');
  assert.equal(withMultiRef.initImageDataUrl, portraitItem.sourceDataUrl);

  // Original mode preserves exact source dimensions instead of scaling to ~1024/1280
  const hiResItem: BatchQueueItem = {
    id: 'b-hires',
    filename: 'hd_shot.jpg',
    sourceDataUrl: 'data:image/png;base64,HD',
    sourceWidth: 1920,
    sourceHeight: 1080,
    status: 'pending',
  };
  const originalMode = buildBatchItemRequestParams({
    item: hiResItem,
    prompt: 'Remove watermark',
    negativePrompt: '',
    fallbackWidth: 1024,
    fallbackHeight: 1024,
    batchResolutionMode: 'original',
    steps: 28,
    cfgScale: 5,
    sampler: 'euler',
    baseSeed: 10,
    itemIndex: 0,
    denoisingStrength: 0.6,
    isOnlineBackend: false,
  });
  assert.equal(originalMode.width, 1920);
  assert.equal(originalMode.height, 1080);
  assert.equal(originalMode.preserveExactResolution, true);
  assert.equal(originalMode.targetPixelWidth, 1920);
  assert.equal(originalMode.targetPixelHeight, 1080);

  const customMode = buildBatchItemRequestParams({
    item: hiResItem,
    prompt: 'Remove watermark',
    negativePrompt: '',
    fallbackWidth: 768,
    fallbackHeight: 1152,
    batchResolutionMode: 'custom',
    steps: 28,
    cfgScale: 5,
    sampler: 'euler',
    baseSeed: 10,
    itemIndex: 0,
    denoisingStrength: 0.6,
    isOnlineBackend: false,
  });
  assert.equal(customMode.width, 768);
  assert.equal(customMode.height, 1152);
  assert.equal(customMode.preserveExactResolution, true);
});

test('buildBatchOutputFilename produces ordered clean filenames', () => {
  assert.equal(
    buildBatchOutputFilename('Vacation Photo (2025).JPG', 0, 'Remove Watermark'),
    '001-vacation-photo-2025-remove-watermark.png'
  );
  assert.equal(buildBatchOutputFilename('scan.png', 11), '012-scan-edited.png');
});

test('runBatchImageProcessing processes queue sequentially, isolates errors, and respects AbortController', async () => {
  let queue = appendBatchQueueItems([], [
    { filename: 'a.png', sourceDataUrl: 'data:image/png;base64,A' },
    { filename: 'b.png', sourceDataUrl: 'data:image/png;base64,B' },
    { filename: 'c.png', sourceDataUrl: 'data:image/png;base64,C' },
  ]);

  const seenOrder: string[] = [];
  const artifactsDelivered: string[] = [];

  const res = await runBatchImageProcessing({
    items: queue,
    processItem: async (item) => {
      seenOrder.push(item.filename);
      if (item.filename === 'b.png') {
        throw new Error('Backend timeout on item B');
      }
      return makeFakeArtifact(`art-${item.filename}`);
    },
    onUpdateItems: (updater) => {
      queue = updater(queue);
    },
    onItemSuccess: (art) => {
      artifactsDelivered.push(art.id);
    },
  });

  assert.deepEqual(seenOrder, ['a.png', 'b.png', 'c.png']);
  assert.deepEqual(artifactsDelivered, ['art-a.png', 'art-c.png']);
  assert.equal(res.processedCount, 2);
  assert.equal(res.failedCount, 1);
  assert.equal(res.cancelled, false);
  assert.equal(queue[0].status, 'done');
  assert.equal(queue[1].status, 'error');
  assert.match(queue[1].error || '', /Backend timeout/);
  assert.equal(queue[2].status, 'done');

  // Abort test stops remaining items and resets active item cleanly back to pending
  const controller = new AbortController();
  let abortQueue = appendBatchQueueItems([], [
    { filename: '1.png', sourceDataUrl: 'data:image/png;base64,1' },
    { filename: '2.png', sourceDataUrl: 'data:image/png;base64,2' },
    { filename: '3.png', sourceDataUrl: 'data:image/png;base64,3' },
  ]);

  const abortRes = await runBatchImageProcessing({
    items: abortQueue,
    signal: controller.signal,
    processItem: async (item) => {
      if (item.filename === '2.png') {
        controller.abort();
        const abortErr = new Error('Aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      return makeFakeArtifact(`art-${item.filename}`);
    },
    onUpdateItems: (updater) => {
      abortQueue = updater(abortQueue);
    },
  });

  assert.equal(abortRes.cancelled, true);
  assert.equal(abortRes.processedCount, 1);
  assert.equal(abortQueue[0].status, 'done');
  assert.equal(abortQueue[1].status, 'pending');
  assert.equal(abortQueue[2].status, 'pending');
});
