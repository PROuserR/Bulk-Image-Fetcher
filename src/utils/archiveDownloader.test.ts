import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTransferProgressPercent,
  parseNdjsonBuffer,
  formatArchiveStatusLine,
  ArchiveDownloadProgress,
} from './archiveDownloader.ts';

test('computeTransferProgressPercent maps transfer bytes smoothly across 85-100%', () => {
  assert.equal(computeTransferProgressPercent(0, 1000), 85);
  assert.equal(computeTransferProgressPercent(500, 1000), 93);
  assert.equal(computeTransferProgressPercent(1000, 1000), 100);
  assert.equal(computeTransferProgressPercent(1500, 1000), 100);
  assert.equal(computeTransferProgressPercent(100, undefined), 90);
});

test('parseNdjsonBuffer extracts complete JSON lines and retains trailing remainder', () => {
  const chunk1 = '{"stage":"fetching","percent":18}\n{"stage":"compressing","per';
  const res1 = parseNdjsonBuffer(chunk1);
  assert.equal(res1.events.length, 1);
  assert.equal(res1.events[0].percent, 18);
  assert.equal(res1.remainder, '{"stage":"compressing","per');

  const chunk2 = `${res1.remainder}cent":72}\n`;
  const res2 = parseNdjsonBuffer(chunk2);
  assert.equal(res2.events.length, 1);
  assert.equal(res2.events[0].stage, 'compressing');
  assert.equal(res2.events[0].percent, 72);
  assert.equal(res2.remainder, '');
});

test('formatArchiveStatusLine shows clear percentage and stage across lifecycle', () => {
  const base: ArchiveDownloadProgress = {
    format: 'zip',
    filename: 'Yosemite.zip',
    stage: 'compressing',
    percent: 74,
    fetchedImages: 5,
    validImages: 5,
    totalImages: 5,
    bytesLoaded: 102400,
    message: 'Compressing .ZIP (56%)',
    isRunning: true,
  };
  assert.equal(formatArchiveStatusLine(base), '74% · Compressing .ZIP (56%)');
  assert.equal(
    formatArchiveStatusLine({ ...base, stage: 'complete', percent: 100, isRunning: false }),
    '100% · Downloaded .ZIP'
  );
  assert.equal(
    formatArchiveStatusLine({ ...base, format: 'zip', stage: 'cancelled', percent: 42, isRunning: false }),
    'Cancelled .ZIP (42%)'
  );
});

import {
  downloadCompressedArchiveWithProgress,
} from './archiveDownloader.ts';
import {
  clearClientImageCache,
  setCachedImageBlob,
  registerWorkingPreviewUrl,
  buildProxyImageUrl,
} from './clientImageCache.ts';

test('downloadCompressedArchiveWithProgress packages browser-cached images into .ZIP without calling /api/download-zip', async () => {
  clearClientImageCache();
  const url1 = 'https://cdn.example.com/cached-1.jpg';
  const url2 = 'https://cdn.example.com/cached-2.jpg';
  const proxy2 = buildProxyImageUrl(url2, 'https://example.com');

  setCachedImageBlob(url1, new Blob([new Uint8Array(256).fill(1)], { type: 'image/jpeg' }));
  registerWorkingPreviewUrl(url2, proxy2);

  const prevFetch = globalThis.fetch;
  let serverZipCalls = 0;
  let savedZipName = '';
  let savedZipBlob: Blob | null = null;
  const clientFetchUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const u = String(input);
    if (u.includes('/api/download-zip')) serverZipCalls++;
    return new Response(null, { status: 500 });
  }) as typeof fetch;

  try {
    const result = await downloadCompressedArchiveWithProgress({
      images: [
        {
          id: '1',
          fullUrl: url1,
          thumbnailUrl: url1,
          filename: 'cached-1.jpg',
          altText: 'Cached 1',
          format: 'jpg',
          resolutionTier: 'hd',
          isUnshrunk: true,
          unshrinkMethod: 'Direct Master',
        },
        {
          id: '2',
          fullUrl: url2,
          thumbnailUrl: url2,
          filename: 'cached-2.jpg',
          altText: 'Cached 2',
          format: 'jpg',
          resolutionTier: 'hd',
          isUnshrunk: true,
          unshrinkMethod: 'Direct Master',
        },
      ],
      pageTitle: 'Cached Gallery',
      sourceUrl: 'https://example.com',
      format: 'zip',
      saveBlobFn: (blob, filename) => {
        savedZipName = filename;
        savedZipBlob = blob;
      },
      fetchFn: async (u) => {
        clientFetchUrls.push(u);
        return {
          ok: true,
          status: 200,
          headers: new Headers({ 'content-type': 'image/jpeg' }),
          blob: async () => new Blob([new Uint8Array(320).fill(2)], { type: 'image/jpeg' }),
        };
      },
    });

    assert.equal(result.success, true);
    assert.equal(result.format, 'zip');
    assert.equal(result.fileCount, 2);
    assert.equal(result.usedBrowserCache, true);
    assert.equal(result.reusedFromCacheCount, 2);
    assert.equal(savedZipName, 'Cached Gallery.zip');
    assert.ok(savedZipBlob && savedZipBlob.size > 0);
    assert.match(result.archiveSha256 || '', /^[a-f0-9]{64}$/);
    assert.equal(result.checksumEntries?.length, 2);
    assert.equal(serverZipCalls, 0, 'Must not call /api/download-zip when webpage images are already cached');
    assert.deepEqual(clientFetchUrls, [proxy2], 'Only non-RAM preview-cached image reads from force-cache proxy');

    const JSZipMod = (await import('jszip')).default;
    const loadedZip = await JSZipMod.loadAsync(await savedZipBlob!.arrayBuffer());
    const manifestFile = loadedZip.file('SHA256SUMS.txt');
    assert.ok(manifestFile, 'Expected SHA256SUMS.txt embedded inside archive');
    const manifestText = await manifestFile!.async('string');
    assert.ok(manifestText.includes(result.checksumEntries![0].sha256));
    assert.ok(manifestText.includes('cached-1.jpg'));
    assert.ok(manifestText.includes('cached-2.jpg'));
  } finally {
    globalThis.fetch = prevFetch;
    clearClientImageCache();
  }
});

test('downloadCompressedArchiveWithProgress streams server-packaged .zip when images are not cached locally', async () => {
  clearClientImageCache();
  const uncachedUrl1 = 'https://cdn.example.com/uncached-zip-1.jpg';
  const uncachedUrl2 = 'https://cdn.example.com/uncached-zip-2.jpg';

  const prevFetch = globalThis.fetch;
  let capturedMetadata: Record<string, any> | null = null;
  let savedName = '';
  let savedBlob: Blob | null = null;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (u === '/api/download-zip' && init?.method === 'POST') {
      assert.equal(typeof init.body, 'string');
      capturedMetadata = JSON.parse(init.body as string);
      const ndjson =
        JSON.stringify({ stage: 'fetching', fetchedCount: 2, totalCount: 2, validCount: 2, bytesFetched: 400, percent: 55 }) +
        '\n' +
        JSON.stringify({
          stage: 'ready',
          token: '11111111-1111-4111-8111-111111111111',
          filename: 'RemoteArchive.zip',
          format: 'zip',
          contentType: 'application/zip',
          totalBytes: 128,
          fileCount: 2,
          percent: 85,
        }) +
        '\n';
      return new Response(ndjson, {
        status: 200,
        headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
      });
    }
    if (u.includes('/api/download-zip?token=')) {
      return new Response(new Uint8Array(128).fill(7), {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Length': '128',
        },
      });
    }
    if (u.includes('/api/download-zip?token=') === false && init?.method === 'DELETE') {
      return new Response(JSON.stringify({ deleted: true }), { status: 200 });
    }
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  try {
    const result = await downloadCompressedArchiveWithProgress({
      images: [
        {
          id: '1',
          fullUrl: uncachedUrl1,
          thumbnailUrl: uncachedUrl1,
          filename: 'uncached-zip-1.jpg',
          altText: 'Uncached 1',
          format: 'jpg',
          resolutionTier: 'hd',
          isUnshrunk: true,
          unshrinkMethod: 'Direct Master',
        },
        {
          id: '2',
          fullUrl: uncachedUrl2,
          thumbnailUrl: uncachedUrl2,
          filename: 'uncached-zip-2.jpg',
          altText: 'Uncached 2',
          format: 'jpg',
          resolutionTier: 'hd',
          isUnshrunk: true,
          unshrinkMethod: 'Direct Master',
        },
      ],
      pageTitle: 'RemoteArchive',
      sourceUrl: 'https://example.com',
      format: 'zip',
      saveBlobFn: (blob, filename) => {
        savedBlob = blob;
        savedName = filename;
      },
    });

    assert.equal(result.success, true);
    assert.equal(result.format, 'zip');
    assert.equal(savedName, 'RemoteArchive.zip');
    assert.ok(savedBlob && (savedBlob as Blob).size === 128);
    assert.ok(capturedMetadata, 'JSON metadata should have been posted');
    assert.equal(capturedMetadata!.format, 'zip');
    assert.equal(capturedMetadata!.images.length, 2);
  } finally {
    globalThis.fetch = prevFetch;
    clearClientImageCache();
  }
});

test('downloadCompressedArchiveWithProgress recovers server-failed items in browser, patches ZIP losslessly, and verifies checksums before saving', async () => {
  clearClientImageCache();
  const JSZipMod = (await import('jszip')).default;
  const { computeSha256Hex, formatSha256SumsText } = await import('./checksumUtils.ts');

  const png1 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 10, 20, 30, 40]);
  const png2 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 50, 60, 70, 80]);
  const sha1 = await computeSha256Hex(png1);

  const serverEntries = [
    { id: 'img-1', filename: 'photo_1.png', relativePath: 'photo_1.png', sha256: sha1, bytes: png1.byteLength },
  ];

  const partialZip = new JSZipMod();
  partialZip.file('photo_1.png', png1, { compression: 'STORE' });
  partialZip.file('SHA256SUMS.txt', formatSha256SumsText(serverEntries), { compression: 'DEFLATE' });
  const partialZipBuffer = new Uint8Array(
    await partialZip.generateAsync({ type: 'uint8array', compression: 'STORE' })
  );
  const partialZipSha = await computeSha256Hex(partialZipBuffer);

  const prevFetch = globalThis.fetch;
  let savedBlob: Blob | null = null;
  let savedFilename = '';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (u === '/api/download-zip' && init?.method === 'POST') {
      const ndjson =
        JSON.stringify({
          stage: 'ready',
          token: '22222222-2222-4222-8222-222222222222',
          filename: 'HybridRecovery.zip',
          format: 'zip',
          contentType: 'application/zip',
          totalBytes: partialZipBuffer.byteLength,
          fileCount: 1,
          skippedCount: 1,
          failedItems: [
            {
              index: 1,
              id: 'img-2',
              filename: 'photo_2.png',
              url: 'https://browser-only.example.com/photo_2.png',
              reason: 'HTTP 403 from server IP',
            },
          ],
          archiveSha256: partialZipSha,
          checksumEntries: serverEntries,
          percent: 85,
        }) + '\n';
      return new Response(ndjson, {
        status: 200,
        headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' },
      });
    }
    if (u.includes('/api/download-zip?token=')) {
      return new Response(partialZipBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/zip',
          'Content-Length': String(partialZipBuffer.byteLength),
        },
      });
    }
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  try {
    const result = await downloadCompressedArchiveWithProgress({
      images: [
        {
          id: 'img-1',
          fullUrl: 'https://cdn.example.com/photo_1.png',
          thumbnailUrl: 'https://cdn.example.com/photo_1.png',
          filename: 'photo_1.png',
          altText: 'Photo 1',
          format: 'png',
          resolutionTier: 'hd',
          isUnshrunk: true,
          unshrinkMethod: 'Direct Master',
        },
        {
          id: 'img-2',
          fullUrl: 'https://browser-only.example.com/photo_2.png',
          thumbnailUrl: 'https://browser-only.example.com/photo_2.png',
          filename: 'photo_2.png',
          altText: 'Photo 2',
          format: 'png',
          resolutionTier: 'hd',
          isUnshrunk: true,
          unshrinkMethod: 'Direct Master',
        },
      ],
      pageTitle: 'HybridRecovery',
      sourceUrl: 'https://example.com',
      format: 'zip',
      fetchFn: async (url) => {
        if (url === 'https://browser-only.example.com/photo_2.png') {
          return {
            ok: true,
            status: 200,
            headers: new Headers({
              'content-type': 'image/png',
              'content-length': String(png2.byteLength),
            }),
            blob: async () => new Blob([png2], { type: 'image/png' }),
          };
        }
        return {
          ok: false,
          status: 403,
          headers: new Headers(),
          blob: async () => new Blob([]),
        };
      },
      saveBlobFn: (blob, filename) => {
        savedBlob = blob;
        savedFilename = filename;
      },
    });

    assert.equal(result.success, true);
    assert.equal(savedFilename, 'HybridRecovery.zip');
    assert.equal(result.fileCount, 2);
    assert.equal(result.verifiedImages, 2);
    assert.equal(result.skippedCount, 0);
    assert.equal(result.failedItems?.length ?? 0, 0);
    assert.ok(savedBlob);

    const verifiedZip = await JSZipMod.loadAsync(await savedBlob!.arrayBuffer());
    const recoveredFile = verifiedZip.file('photo_2.png');
    assert.ok(recoveredFile, 'Expected browser-recovered photo_2.png to be patched into final ZIP');
    const recoveredBytes = await recoveredFile!.async('uint8array');
    assert.deepEqual(Array.from(recoveredBytes), Array.from(png2), 'Patched bytes must remain 100% lossless');

    const sumsText = await verifiedZip.file('SHA256SUMS.txt')!.async('string');
    const sha2 = await computeSha256Hex(png2);
    assert.ok(sumsText.includes(sha2), 'Expected updated SHA256SUMS.txt to contain patched file hash');
  } finally {
    globalThis.fetch = prevFetch;
    clearClientImageCache();
  }
});


