import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { computeSha256Hex, formatSha256SumsText, type ChecksumEntry } from './checksumUtils';
import {
  detectImageSignature,
  hasTruncatedContentLength,
  hasZipMagicHeader,
  isRetryableHttpStatus,
  parseRetryAfterMs,
  validateBinaryImageBytes,
  validateImageBlob,
  verifyZipArchiveIntegrity,
} from './downloadIntegrity';

function makePngBytes(extraLen = 32): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(8 + extraLen);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  for (let i = 8; i < buf.length; i++) buf[i] = i % 251;
  return buf;
}

function makeJpegBytes(extraLen = 32): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(4 + extraLen);
  buf.set([0xff, 0xd8, 0xff, 0xe0], 0);
  for (let i = 4; i < buf.length; i++) buf[i] = (i * 7) % 256;
  return buf;
}

test('hasTruncatedContentLength flags byte mismatches on identity streams and ignores encoded streams', () => {
  const identityHeaders = new Headers({ 'content-length': '1024' });
  assert.deepEqual(hasTruncatedContentLength(identityHeaders, 1024), {
    truncated: false,
    expectedBytes: 1024,
  });
  assert.deepEqual(hasTruncatedContentLength(identityHeaders, 512), {
    truncated: true,
    expectedBytes: 1024,
  });

  const gzipHeaders = new Headers({ 'content-length': '400', 'content-encoding': 'gzip' });
  assert.deepEqual(hasTruncatedContentLength(gzipHeaders, 1024), { truncated: false });

  assert.deepEqual(hasTruncatedContentLength(new Headers(), 123), { truncated: false });
});

test('isRetryableHttpStatus & parseRetryAfterMs classify transient failures accurately', () => {
  for (const status of [408, 425, 429, 500, 502, 503, 504, 522]) {
    assert.equal(isRetryableHttpStatus(status), true, `Expected ${status} to be retryable`);
  }
  for (const status of [200, 400, 401, 403, 404, 410]) {
    assert.equal(isRetryableHttpStatus(status), false, `Expected ${status} not to be retryable`);
  }

  assert.equal(parseRetryAfterMs(new Headers({ 'retry-after': '1' }), 2500), 1000);
  assert.equal(parseRetryAfterMs(new Headers({ 'retry-after': '60' }), 2500), 2500);
  assert.equal(parseRetryAfterMs(new Headers({}), 2500), null);
});

test('detectImageSignature recognizes lossless and raster binary headers', () => {
  assert.equal(detectImageSignature(makeJpegBytes()), 'jpeg');
  assert.equal(detectImageSignature(makePngBytes()), 'png');
  assert.equal(
    detectImageSignature(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0])),
    'gif'
  );
  assert.equal(
    detectImageSignature(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50])),
    'webp'
  );
  assert.equal(detectImageSignature(new Uint8Array([0x42, 0x4d, 0, 0, 1])), 'bmp');
  assert.equal(detectImageSignature(new Uint8Array([0x49, 0x49, 0x2a, 0x00, 8, 0])), 'tiff');
  assert.equal(
    detectImageSignature(
      new Uint8Array([0, 0, 0, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66])
    ),
    'avif'
  );
  assert.equal(
    detectImageSignature(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')),
    'svg'
  );
});

test('validateBinaryImageBytes & validateImageBlob reject HTML, JSON errors, empty, and corrupt octet-streams', async () => {
  assert.equal(validateBinaryImageBytes(new Uint8Array(0), 'image/png').valid, false);

  const htmlPayload = new TextEncoder().encode('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>');
  assert.equal(validateBinaryImageBytes(htmlPayload, 'image/jpeg').valid, false);
  assert.equal(validateBinaryImageBytes(htmlPayload, 'application/octet-stream').valid, false);

  const jsonError = new TextEncoder().encode('{"error":"Rate limit exceeded","status":429}');
  assert.equal(validateBinaryImageBytes(jsonError, 'image/png').valid, false);

  const randomOctetJunk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(validateBinaryImageBytes(randomOctetJunk, 'application/octet-stream').valid, false);

  const validPngBlob = new Blob([makePngBytes(64)], { type: 'application/octet-stream' });
  const blobRes = await validateImageBlob(validPngBlob, 'application/octet-stream');
  assert.equal(blobRes.valid, true);
  assert.equal(blobRes.detectedFormat, 'png');
});

test('verifyZipArchiveIntegrity verifies intact lossless STORE archive and catches missing or corrupted entries', async () => {
  const pngBytes = makePngBytes(120);
  const jpegBytes = makeJpegBytes(140);
  const pngSha = await computeSha256Hex(pngBytes);
  const jpegSha = await computeSha256Hex(jpegBytes);

  const entries: ChecksumEntry[] = [
    { filename: 'photo1.png', relativePath: 'photo1.png', sha256: pngSha, bytes: pngBytes.byteLength },
    { filename: 'photo2.jpg', relativePath: 'photo2.jpg', sha256: jpegSha, bytes: jpegBytes.byteLength },
  ];

  const zip = new JSZip();
  zip.file('photo1.png', pngBytes, { compression: 'STORE' });
  zip.file('photo2.jpg', jpegBytes, { compression: 'STORE' });
  zip.file('SHA256SUMS.txt', formatSha256SumsText(entries), { compression: 'DEFLATE' });

  const archiveBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const archiveSha = await computeSha256Hex(archiveBlob);
  assert.equal(hasZipMagicHeader(new Uint8Array(await archiveBlob.slice(0, 4).arrayBuffer())), true);

  // 1. Valid archive passes pre-save verification
  const okReport = await verifyZipArchiveIntegrity({
    archiveBlob,
    expectedEntries: entries,
    expectedArchiveSha256: archiveSha,
    expectedTotalBytes: archiveBlob.size,
  });
  assert.equal(okReport.verified, true);
  assert.equal(okReport.verifiedEntriesCount, 2);
  assert.equal(okReport.hasChecksumManifest, true);
  assert.equal(okReport.actualArchiveSha256, archiveSha);

  // 2. Archive SHA-256 mismatch is rejected
  const badShaReport = await verifyZipArchiveIntegrity({
    archiveBlob,
    expectedEntries: entries,
    expectedArchiveSha256: '0'.repeat(64),
  });
  assert.equal(badShaReport.verified, false);
  assert.match(badShaReport.error || '', /SHA-256 verification failed/i);

  // 3. Truncated transfer length is rejected
  const truncatedReport = await verifyZipArchiveIntegrity({
    archiveBlob,
    expectedEntries: entries,
    expectedTotalBytes: archiveBlob.size + 512,
  });
  assert.equal(truncatedReport.verified, false);
  assert.match(truncatedReport.error || '', /incomplete/i);

  // 4. Modified entry bytes fail per-entry checksum inside ZIP
  const corruptedZip = new JSZip();
  const alteredPng = new Uint8Array(pngBytes);
  alteredPng[alteredPng.length - 1] ^= 0xff;
  corruptedZip.file('photo1.png', alteredPng, { compression: 'STORE' });
  corruptedZip.file('photo2.jpg', jpegBytes, { compression: 'STORE' });
  const corruptedBlob = await corruptedZip.generateAsync({ type: 'blob', compression: 'STORE' });
  const corruptedReport = await verifyZipArchiveIntegrity({
    archiveBlob: corruptedBlob,
    expectedEntries: entries,
  });
  assert.equal(corruptedReport.verified, false);
  assert.deepEqual(corruptedReport.mismatchedPaths, ['photo1.png']);

  // 5. Missing entry inside ZIP is caught
  const incompleteZip = new JSZip();
  incompleteZip.file('photo1.png', pngBytes, { compression: 'STORE' });
  const incompleteBlob = await incompleteZip.generateAsync({ type: 'blob', compression: 'STORE' });
  const missingReport = await verifyZipArchiveIntegrity({
    archiveBlob: incompleteBlob,
    expectedEntries: entries,
  });
  assert.equal(missingReport.verified, false);
  assert.deepEqual(missingReport.missingPaths, ['photo2.jpg']);
});
