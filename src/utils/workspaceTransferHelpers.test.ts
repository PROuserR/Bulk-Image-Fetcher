import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areStringSetsEqual,
  compactImageForStorage,
  mergeWorkingTrayItems,
  PAUSED_ARCHIVE_STORAGE_KEY,
  PAUSED_DIRECT_STORAGE_KEY,
  readCaptureShowPreviewsPreference,
  readPausedArchiveFromStorage,
  readPausedDirectSaveFromStorage,
  writeCaptureShowPreviewsPreference,
  writePausedArchiveToStorage,
  writePausedDirectSaveToStorage,
} from './workspaceTransferHelpers.ts';
import type { ScrapedImage } from './scraperLogic.ts';

function makeImg(id: string, fullUrl = `https://example.com/${id}.jpg`): ScrapedImage {
  return {
    id,
    thumbnailUrl: `https://example.com/thumb-${id}.jpg`,
    fullUrl,
    altText: `Photo ${id}`,
    filename: `${id}.jpg`,
    format: 'jpg',
    isUnshrunk: true,
    unshrinkMethod: 'Direct URL',
    resolutionTier: 'hd',
  };
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('compactImageForStorage retains essential metadata and drops transient fields', () => {
  const raw: ScrapedImage & { extraTransient?: string } = {
    ...makeImg('1'),
    extraTransient: 'heavy-payload',
  };
  const compact = compactImageForStorage(raw);
  assert.equal(compact.id, '1');
  assert.equal(compact.fullUrl, 'https://example.com/1.jpg');
  assert.equal('extraTransient' in compact, false);
});

test('mergeWorkingTrayItems deduplicates by id + fullUrl and caps tray length', () => {
  const first = makeImg('a');
  const dup = makeImg('a');
  const second = makeImg('b');
  const third = makeImg('c');

  const res1 = mergeWorkingTrayItems([first], [dup, second]);
  assert.equal(res1.addedCount, 1);
  assert.deepEqual(
    res1.next.map((x) => x.id),
    ['a', 'b']
  );

  const sameRef = mergeWorkingTrayItems(res1.next, [dup]);
  assert.equal(sameRef.addedCount, 0);
  assert.equal(sameRef.next, res1.next);

  const bounded = mergeWorkingTrayItems(res1.next, [third], 2);
  assert.deepEqual(
    bounded.next.map((x) => x.id),
    ['b', 'c']
  );
});

test('areStringSetsEqual accurately compares sets without allocating', () => {
  const a = new Set(['1', '2', '3']);
  const b = new Set(['3', '1', '2']);
  const c = new Set(['1', '2', '4']);
  assert.equal(areStringSetsEqual(a, a), true);
  assert.equal(areStringSetsEqual(a, b), true);
  assert.equal(areStringSetsEqual(a, c), false);
});

test('paused direct save storage roundtrips valid paused checkpoints and ignores completed ones', () => {
  const storage = createMemoryStorage();
  const img = makeImg('p1');
  writePausedDirectSaveToStorage(
    storage,
    {
      total: 5,
      completed: 2,
      saved: 2,
      failed: 0,
      verifiedCount: 2,
      activeCount: 1,
      percent: 40,
      bytesSaved: 1024,
      cacheReusedCount: 0,
      phase: 'paused',
      currentItems: ['p1.jpg'],
      isRunning: false,
      isPaused: true,
      isCancelled: false,
      savedItemIds: [img.id],
      failedItems: [],
      itemStatuses: {},
      checksumEntries: [],
    },
    {
      images: [img],
      sourceUrl: 'https://example.com',
      relayUrl: '',
      modeLabel: 'Direct Save',
    }
  );

  const restored = readPausedDirectSaveFromStorage(storage);
  assert.ok(restored);
  assert.equal(restored.context.images.length, 1);
  assert.equal(restored.progress.isPaused, true);
  assert.equal(restored.progress.activeCount, 0);
  assert.deepEqual(restored.progress.savedItemIds, [img.id]);

  storage.setItem(
    PAUSED_DIRECT_STORAGE_KEY,
    JSON.stringify({ progress: { isPaused: true, saved: 5, total: 5 }, images: [img] })
  );
  assert.equal(readPausedDirectSaveFromStorage(storage), null);
  assert.equal(storage.getItem(PAUSED_DIRECT_STORAGE_KEY), null);
});

test('paused archive storage roundtrips staged token metadata cleanly', () => {
  const storage = createMemoryStorage();
  const img = makeImg('z1');
  writePausedArchiveToStorage(
    storage,
    {
      token: 'tok_123',
      filename: 'gallery.zip',
      format: 'zip',
      contentType: 'application/zip',
      totalBytes: 5000,
      bytesLoaded: 1000,
      fileCount: 3,
      receivedChunks: [],
      percent: 40,
      fetchedImages: 2,
      validImages: 2,
      totalImages: 3,
    },
    {
      images: [img],
      pageTitle: 'Gallery',
      sourceUrl: 'https://example.com',
      relayUrl: '',
      format: 'zip',
    }
  );

  const restored = readPausedArchiveFromStorage(storage);
  assert.ok(restored);
  assert.equal(restored.resumeState.token, 'tok_123');
  assert.equal(restored.resumeState.percent, 40);
  assert.equal(restored.context.images[0]?.id, 'z1');

  storage.setItem(PAUSED_ARCHIVE_STORAGE_KEY, '{bad-json');
  assert.equal(readPausedArchiveFromStorage(storage), null);
});

test('Capture Studio Data Saver preview preference defaults true and roundtrips cleanly', () => {
  const storage = createMemoryStorage();
  assert.equal(readCaptureShowPreviewsPreference(storage), true);
  writeCaptureShowPreviewsPreference(storage, false);
  assert.equal(readCaptureShowPreviewsPreference(storage), false);
  writeCaptureShowPreviewsPreference(storage, true);
  assert.equal(readCaptureShowPreviewsPreference(storage), true);
  assert.equal(readCaptureShowPreviewsPreference(null), true);
});

