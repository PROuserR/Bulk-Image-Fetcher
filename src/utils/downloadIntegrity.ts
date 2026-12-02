/**
 * @module downloadIntegrity
 * Shared lossless image payload inspection, Content-Length truncation detection,
 * transient HTTP retry classification, and pre-completion `.zip` container + SHA-256 verification.
 */
import JSZip from 'jszip';
import { computeSha256Hex, type ChecksumEntry } from './checksumUtils';

export interface ImageValidationResult {
  valid: boolean;
  detectedFormat?: string;
  reason?: string;
}

export interface ZipIntegrityReport {
  verified: boolean;
  actualArchiveSha256: string;
  totalBytes: number;
  verifiedEntriesCount: number;
  expectedEntriesCount: number;
  missingPaths: string[];
  mismatchedPaths: string[];
  hasChecksumManifest: boolean;
  error?: string;
}

/** HTTP status codes that indicate temporary throttling or gateway/upstream instability. */
export function isRetryableHttpStatus(status?: number): boolean {
  if (!status) return false;
  return (
    status === 408 ||
    status === 425 ||
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    (status >= 520 && status <= 524)
  );
}

/** Parses `Retry-After` seconds (clamped cleanly for interactive client/server retries). */
export function parseRetryAfterMs(
  headers: Pick<Headers, 'get'> | undefined,
  maxDelayMs = 2500
): number | null {
  const raw = headers?.get?.('retry-after');
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d+$/.test(trimmed)) {
    const ms = Number(trimmed) * 1000;
    return Math.min(maxDelayMs, Math.max(150, ms));
  }
  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const delta = parsedDate - Date.now();
    if (delta > 0) return Math.min(maxDelayMs, Math.max(150, delta));
  }
  return null;
}

/**
 * Checks whether an uncompressed HTTP response's actual byte length disagrees with `Content-Length`,
 * catching prematurely terminated streams before a truncated image or archive reaches disk.
 */
export function hasTruncatedContentLength(
  headers: Pick<Headers, 'get'> | undefined,
  actualBytes: number
): { truncated: boolean; expectedBytes?: number } {
  const lenHeader = headers?.get?.('content-length');
  if (!lenHeader) return { truncated: false };
  const encoding = (headers?.get?.('content-encoding') || '').toLowerCase().trim();
  if (encoding && encoding !== 'identity') {
    // Compressed transport (gzip/br): Content-Length tracks compressed wire size, not decoded body size.
    return { truncated: false };
  }
  const expected = Number.parseInt(lenHeader.trim(), 10);
  if (!Number.isFinite(expected) || expected <= 0) {
    return { truncated: false };
  }
  if (actualBytes !== expected) {
    return { truncated: true, expectedBytes: expected };
  }
  return { truncated: false, expectedBytes: expected };
}

/** Recognizes binary file signatures for common lossless & raster image formats. */
export function detectImageSignature(bytes: Uint8Array): string | undefined {
  const len = bytes.byteLength;
  if (len < 3) return undefined;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    len >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }
  // GIF: GIF87a / GIF89a
  if (
    len >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'gif';
  }
  // WebP: RIFF....WEBP
  if (
    len >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }
  // BMP: BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'bmp';
  }
  // TIFF: II*\0 or MM\0*
  if (
    len >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return 'tiff';
  }
  // ICO: 00 00 01 00
  if (
    len >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return 'ico';
  }
  // AVIF / HEIC / HEIF ISO BMFF container: ....ftyp
  if (
    len >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (
      brand === 'avif' ||
      brand === 'avis' ||
      brand === 'heic' ||
      brand === 'heix' ||
      brand === 'mif1' ||
      brand === 'msf1'
    ) {
      return brand.startsWith('avi') ? 'avif' : 'heic';
    }
  }
  // JPEG XL codestream or container
  if (
    (bytes[0] === 0xff && bytes[1] === 0x0a) ||
    (len >= 12 &&
      bytes[0] === 0x00 &&
      bytes[1] === 0x00 &&
      bytes[2] === 0x00 &&
      bytes[3] === 0x0c &&
      bytes[4] === 0x4a &&
      bytes[5] === 0x58 &&
      bytes[6] === 0x4c &&
      bytes[7] === 0x20)
  ) {
    return 'jxl';
  }
  // SVG text document
  const asciiHead = decodeAsciiHead(bytes, 160).trimStart().toLowerCase();
  if (asciiHead.startsWith('<svg') || (asciiHead.startsWith('<?xml') && asciiHead.includes('<svg'))) {
    return 'svg';
  }
  return undefined;
}

function decodeAsciiHead(bytes: Uint8Array, maxBytes = 128): string {
  const sliceLen = Math.min(bytes.byteLength, maxBytes);
  let out = '';
  for (let i = 0; i < sliceLen; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

/**
 * Validates that raw bytes represent an intact, non-HTML/non-JSON image payload.
 * Enforces magic-byte inspection when `contentType` is generic (`octet-stream`) or empty.
 */
export function validateBinaryImageBytes(
  bytes: Uint8Array,
  contentType = 'image/jpeg',
  minBytes = 1
): ImageValidationResult {
  if (!bytes || bytes.byteLength === 0) {
    return { valid: false, reason: 'Empty file received' };
  }
  if (bytes.byteLength < minBytes) {
    return {
      valid: false,
      reason: `Payload too small (${bytes.byteLength} < ${minBytes} bytes)`,
    };
  }

  const lowerType = (contentType || '').toLowerCase();
  if (
    lowerType.includes('text/html') ||
    lowerType.includes('application/json') ||
    lowerType.includes('application/xhtml+xml') ||
    lowerType.includes('text/plain') ||
    ((lowerType.includes('text/xml') || lowerType.includes('application/xml')) &&
      !lowerType.includes('svg'))
  ) {
    return { valid: false, reason: `Unexpected ${lowerType} response` };
  }

  const head = decodeAsciiHead(bytes, 128).trimStart().toLowerCase();
  const sig = detectImageSignature(bytes);

  if (!sig) {
    if (
      head.startsWith('<!doc') ||
      head.startsWith('<html') ||
      head.startsWith('<head') ||
      head.startsWith('<body') ||
      head.startsWith('<script') ||
      head.startsWith('<?xml') ||
      head.startsWith('<error')
    ) {
      return { valid: false, reason: 'HTML/XML error page returned instead of image' };
    }
    if (
      (head.startsWith('{') || head.startsWith('[')) &&
      (head.includes('"error"') ||
        head.includes('"message"') ||
        head.includes('"status"') ||
        head.includes('"code"'))
    ) {
      return { valid: false, reason: 'JSON error payload returned instead of image' };
    }

    // Require a recognized binary signature when server did not declare an image/* content type
    const isDeclaredImageMime = lowerType.startsWith('image/');
    if (!isDeclaredImageMime && lowerType !== '') {
      return {
        valid: false,
        reason: `Unrecognized image signature for content-type "${lowerType}"`,
      };
    }
  }

  return { valid: true, detectedFormat: sig };
}

/** Validates a browser `Blob` before saving or adding to an archive. */
export async function validateImageBlob(
  blob: Blob,
  contentType?: string,
  minBytes = 1
): Promise<ImageValidationResult> {
  if (!blob || blob.size === 0) {
    return { valid: false, reason: 'Empty image blob' };
  }
  if (blob.size < minBytes) {
    return { valid: false, reason: `Image too small (${blob.size} bytes)` };
  }
  const headSlice = blob.slice(0, Math.min(blob.size, 256));
  const headBytes = new Uint8Array(await headSlice.arrayBuffer());
  return validateBinaryImageBytes(headBytes, contentType ?? (blob.type || 'image/jpeg'), minBytes);
}

/** Checks whether the first bytes match a ZIP local file header or EOCD marker. */
export function hasZipMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x01 && bytes[3] === 0x02))
  );
}

/**
 * Verifies a `.zip` Blob (or Node buffer) end-to-end before saving to disk:
 * - Rejects empty/truncated or HTML/JSON payloads and confirms `expectedTotalBytes` if known
 * - Computes archive SHA-256 and enforces `expectedArchiveSha256` equality if provided
 * - Opens container with `JSZip.loadAsync` and verifies every packed file's uncompressed
 *   byte size and SHA-256 against `expectedEntries`
 */
export async function verifyZipArchiveIntegrity(params: {
  archiveBlob: Blob;
  expectedEntries?: ChecksumEntry[];
  expectedArchiveSha256?: string;
  expectedTotalBytes?: number;
}): Promise<ZipIntegrityReport> {
  const { archiveBlob, expectedEntries = [], expectedArchiveSha256, expectedTotalBytes } = params;

  if (!archiveBlob || archiveBlob.size === 0) {
    return {
      verified: false,
      actualArchiveSha256: '',
      totalBytes: 0,
      verifiedEntriesCount: 0,
      expectedEntriesCount: expectedEntries.length,
      missingPaths: expectedEntries.map((e) => e.relativePath || e.filename),
      mismatchedPaths: [],
      hasChecksumManifest: false,
      error: 'Downloaded archive is empty (0 bytes).',
    };
  }

  if (expectedTotalBytes && expectedTotalBytes > 0 && archiveBlob.size !== expectedTotalBytes) {
    return {
      verified: false,
      actualArchiveSha256: '',
      totalBytes: archiveBlob.size,
      verifiedEntriesCount: 0,
      expectedEntriesCount: expectedEntries.length,
      missingPaths: expectedEntries.map((e) => e.relativePath || e.filename),
      mismatchedPaths: [],
      hasChecksumManifest: false,
      error: `Archive transfer incomplete (${archiveBlob.size} of ${expectedTotalBytes} bytes received).`,
    };
  }

  const headBytes = new Uint8Array(
    await archiveBlob.slice(0, Math.min(archiveBlob.size, 160)).arrayBuffer()
  );
  const headText = decodeAsciiHead(headBytes, 128).trimStart().toLowerCase();
  if (headText.startsWith('<!doc') || headText.startsWith('<html') || headText.startsWith('{"error"')) {
    return {
      verified: false,
      actualArchiveSha256: '',
      totalBytes: archiveBlob.size,
      verifiedEntriesCount: 0,
      expectedEntriesCount: expectedEntries.length,
      missingPaths: expectedEntries.map((e) => e.relativePath || e.filename),
      mismatchedPaths: [],
      hasChecksumManifest: false,
      error: 'Server returned an HTML/JSON error instead of a valid .ZIP archive.',
    };
  }

  const actualArchiveSha256 = await computeSha256Hex(archiveBlob);

  if (
    expectedArchiveSha256 &&
    actualArchiveSha256.toLowerCase() !== expectedArchiveSha256.trim().toLowerCase()
  ) {
    return {
      verified: false,
      actualArchiveSha256,
      totalBytes: archiveBlob.size,
      verifiedEntriesCount: 0,
      expectedEntriesCount: expectedEntries.length,
      missingPaths: [],
      mismatchedPaths: [],
      hasChecksumManifest: false,
      error: `Archive SHA-256 verification failed (expected ${expectedArchiveSha256.slice(0, 12)}…, got ${actualArchiveSha256.slice(0, 12)}…).`,
    };
  }

  const shouldInspectZipStructure =
    hasZipMagicHeader(headBytes) ||
    expectedEntries.length > 0 ||
    Boolean(expectedArchiveSha256);

  if (!shouldInspectZipStructure) {
    return {
      verified: true,
      actualArchiveSha256,
      totalBytes: archiveBlob.size,
      verifiedEntriesCount: 0,
      expectedEntriesCount: 0,
      missingPaths: [],
      mismatchedPaths: [],
      hasChecksumManifest: false,
    };
  }

  let loadedZip: JSZip;
  try {
    loadedZip = await JSZip.loadAsync(await archiveBlob.arrayBuffer());
  } catch (err: any) {
    return {
      verified: false,
      actualArchiveSha256,
      totalBytes: archiveBlob.size,
      verifiedEntriesCount: 0,
      expectedEntriesCount: expectedEntries.length,
      missingPaths: expectedEntries.map((e) => e.relativePath || e.filename),
      mismatchedPaths: [],
      hasChecksumManifest: false,
      error: `Archive container verification failed: ${err?.message || 'corrupt ZIP directory'}.`,
    };
  }

  const hasChecksumManifest = Boolean(loadedZip.file('SHA256SUMS.txt'));
  const missingPaths: string[] = [];
  const mismatchedPaths: string[] = [];
  let verifiedEntriesCount = 0;

  for (const entry of expectedEntries) {
    const targetPath = (entry.relativePath || entry.filename).replace(/^\/+/, '');
    const zipEntry = loadedZip.file(targetPath) || loadedZip.file(entry.filename);
    if (!zipEntry || zipEntry.dir) {
      missingPaths.push(targetPath);
      continue;
    }

    const entryBytes = await zipEntry.async('uint8array');
    if (entryBytes.byteLength === 0 || (entry.bytes > 0 && entryBytes.byteLength !== entry.bytes)) {
      mismatchedPaths.push(targetPath);
      continue;
    }

    if (entry.sha256) {
      const actualEntrySha = await computeSha256Hex(entryBytes);
      if (actualEntrySha.toLowerCase() !== entry.sha256.toLowerCase()) {
        mismatchedPaths.push(targetPath);
        continue;
      }
    }

    verifiedEntriesCount++;
  }

  if (missingPaths.length > 0 || mismatchedPaths.length > 0) {
    const parts: string[] = [];
    if (missingPaths.length > 0) {
      parts.push(`${missingPaths.length} file(s) missing inside ZIP (${missingPaths.slice(0, 2).join(', ')})`);
    }
    if (mismatchedPaths.length > 0) {
      parts.push(`${mismatchedPaths.length} file(s) failed SHA-256 check (${mismatchedPaths.slice(0, 2).join(', ')})`);
    }
    return {
      verified: false,
      actualArchiveSha256,
      totalBytes: archiveBlob.size,
      verifiedEntriesCount,
      expectedEntriesCount: expectedEntries.length,
      missingPaths,
      mismatchedPaths,
      hasChecksumManifest,
      error: `Pre-save archive verification failed: ${parts.join('; ')}.`,
    };
  }

  return {
    verified: true,
    actualArchiveSha256,
    totalBytes: archiveBlob.size,
    verifiedEntriesCount,
    expectedEntriesCount: expectedEntries.length,
    missingPaths,
    mismatchedPaths,
    hasChecksumManifest,
  };
}
