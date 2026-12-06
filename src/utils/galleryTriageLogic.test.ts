import test from 'node:test';
import assert from 'node:assert/strict';
import type { ScrapedImage } from './scraperLogic';
import {
  canCompareSelection,
  computeNextWindowLimit,
  computeTriageCounts,
  estimateImageByteSizeLabel,
  filterImagesByTriage,
  normalizeStarRating,
  sliceWindowedItems,
} from './galleryTriageLogic';

function makeImg(id: string, overrides: Partial<ScrapedImage> = {}): ScrapedImage {
  return {
    id,
    thumbnailUrl: `https://example.com/${id}_thumb.jpg`,
    fullUrl: `https://example.com/${id}.jpg`,
    filename: `${id}.jpg`,
    format: 'jpg',
    width: 1920,
    height: 1080,
    isUnshrunk: true,
    unshrinkMethod: 'Suffix Strip',
    resolutionTier: 'hd',
    altText: id,
    ...overrides,
  };
}

test('computeTriageCounts and filterImagesByTriage track Keepers, Rejected, and Rated sets', () => {
  const imgs = [makeImg('a'), makeImg('b'), makeImg('c'), makeImg('d')];
  const triageMap = { a: 'keep' as const, b: 'reject' as const, c: 'keep' as const };
  const ratingMap = { a: 5, d: 3 };

  const counts = computeTriageCounts(imgs, triageMap, ratingMap);
  assert.deepEqual(counts, { keep: 2, reject: 1, untriaged: 1, rated: 2 });

  assert.deepEqual(
    filterImagesByTriage(imgs, 'keep', triageMap, ratingMap).map((i) => i.id),
    ['a', 'c']
  );
  assert.deepEqual(
    filterImagesByTriage(imgs, 'reject', triageMap, ratingMap).map((i) => i.id),
    ['b']
  );
  assert.deepEqual(
    filterImagesByTriage(imgs, 'rated', triageMap, ratingMap).map((i) => i.id),
    ['a', 'd']
  );
  assert.equal(filterImagesByTriage(imgs, 'all', triageMap, ratingMap).length, 4);
});

test('normalizeStarRating and canCompareSelection enforce clean bounds', () => {
  assert.equal(normalizeStarRating(0), 0);
  assert.equal(normalizeStarRating(-2), 0);
  assert.equal(normalizeStarRating(3.4), 3);
  assert.equal(normalizeStarRating(9), 5);

  assert.equal(canCompareSelection(0), false);
  assert.equal(canCompareSelection(1), false);
  assert.equal(canCompareSelection(2), true);
  assert.equal(canCompareSelection(4), true);
  assert.equal(canCompareSelection(5), false);
});

test('estimateImageByteSizeLabel produces crisp format-aware footprint approximations', () => {
  assert.equal(estimateImageByteSizeLabel(makeImg('svg', { format: 'svg' })), 'Vector');
  assert.equal(
    estimateImageByteSizeLabel(makeImg('hd-jpg', { width: 1920, height: 1080, format: 'jpg' })),
    '~567 KB'
  );
  assert.equal(
    estimateImageByteSizeLabel(makeImg('4k-png', { width: 3840, height: 2160, format: 'png' })),
    '~6.7 MB'
  );
  assert.equal(
    estimateImageByteSizeLabel(makeImg('unknown', { width: undefined, height: undefined })),
    null
  );
});

test('sliceWindowedItems and computeNextWindowLimit window large collections cleanly', () => {
  const items = Array.from({ length: 145 }, (_, i) => i + 1);
  const first = sliceWindowedItems(items, 60);
  assert.equal(first.visibleItems.length, 60);
  assert.equal(first.hasMore, true);
  assert.equal(first.remainingCount, 85);

  const nextLimit = computeNextWindowLimit(60, items.length, 60);
  assert.equal(nextLimit, 120);

  const finalLimit = computeNextWindowLimit(nextLimit, items.length, 60);
  assert.equal(finalLimit, 145);

  const all = sliceWindowedItems(items, finalLimit);
  assert.equal(all.visibleItems.length, 145);
  assert.equal(all.hasMore, false);
  assert.equal(all.remainingCount, 0);
});
