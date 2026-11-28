/**
 * @module archiveBuilder
 * Server-side `.zip` archive packager and resumable staging store.
 * Builds `STORE`/`DEFLATE` `.zip` archives via `JSZip`, and temporarily stages built archives
 * on `/tmp` by UUIDv4 token so clients can resume interrupted transfers via HTTP `Range` (`206 Partial Content`).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import JSZip from 'jszip';
import {
  ArchiveFormat,
  getArchiveContentType,
  normalizeArchiveFormat,
} from '../utils/downloader.ts';

export interface ArchiveEntry {
  /** Relative archive path, e.g. "photo_1.jpg" or "Gallery_A/photo_1.jpg" */
  path: string;
  data: Buffer;
}

export interface BuiltArchiveResult {
  buffer: Buffer;
  format: ArchiveFormat;
  contentType: string;
}

export interface BuildArchiveOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface StagedArchiveMetadata {
  token: string;
  filename: string;
  format: ArchiveFormat;
  contentType: string;
  totalBytes: number;
  fileCount: number;
  archiveSha256?: string;
  createdAt: number;
}

function sanitizeArchiveRelativePath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const parts = normalized
    .split('/')
    .map((segment) => segment.replace(/[<>:"|?*\x00-\x1f]/g, '_').trim())
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
  return parts.length > 0 ? parts.join('/') : 'image.jpg';
}

const ALREADY_COMPRESSED_EXT = /\.(?:jpe?g|png|webp|avif|gif|heic|mp4|webm|zip)$/i;

/**
 * Packages binary entries into a fast `.zip` archive via `JSZip`.
 */
export async function buildCompressedArchive(
  entries: ArchiveEntry[],
  requestedFormat: ArchiveFormat = 'zip',
  options: BuildArchiveOptions = {}
): Promise<BuiltArchiveResult> {
  const format = normalizeArchiveFormat(requestedFormat);
  const contentType = getArchiveContentType(format);

  if (entries.length === 0) {
    throw new Error('Cannot build an empty archive.');
  }
  if (options.signal?.aborted) {
    throw new Error('Archive compression cancelled');
  }

  options.onProgress?.(0);

  const zip = new JSZip();
  for (const entry of entries) {
    const safePath = sanitizeArchiveRelativePath(entry.path);
    const useStore = ALREADY_COMPRESSED_EXT.test(safePath);
    zip.file(safePath, entry.data, {
      compression: useStore ? 'STORE' : 'DEFLATE',
      compressionOptions: useStore ? undefined : { level: 3 },
    });
  }
  let lastPct = -1;
  const buffer = await zip.generateAsync({ type: 'nodebuffer' }, (metadata) => {
    const pct = Math.min(100, Math.max(0, Math.round(metadata.percent)));
    if (pct > lastPct) {
      lastPct = pct;
      options.onProgress?.(pct);
    }
  });
  if (lastPct < 100) options.onProgress?.(100);
  return { buffer, format: 'zip', contentType };
}

const STAGED_ARCHIVE_DIR = path.join(os.tmpdir(), 'fullres-staged-archives');
const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STAGED_ARCHIVE_TTL_MS = 15 * 60 * 1000;

async function pruneExpiredStagedArchives(): Promise<void> {
  try {
    const files = await fs.promises.readdir(STAGED_ARCHIVE_DIR);
    const now = Date.now();
    await Promise.all(
      files.map(async (name) => {
        const full = path.join(STAGED_ARCHIVE_DIR, name);
        const stat = await fs.promises.stat(full).catch(() => null);
        if (stat && now - stat.mtimeMs > STAGED_ARCHIVE_TTL_MS) {
          await fs.promises.unlink(full).catch(() => {});
        }
      })
    );
  } catch {
    // Directory may not exist yet
  }
}

/** Persists a built archive buffer in `/tmp` under a random UUIDv4 token for 15 minutes. */
export async function saveStagedArchive(
  buffer: Buffer,
  meta: Omit<StagedArchiveMetadata, 'token' | 'totalBytes' | 'createdAt'>
): Promise<StagedArchiveMetadata> {
  await fs.promises.mkdir(STAGED_ARCHIVE_DIR, { recursive: true });
  void pruneExpiredStagedArchives();

  const token = crypto.randomUUID();
  const fullMeta: StagedArchiveMetadata = {
    ...meta,
    token,
    totalBytes: buffer.length,
    createdAt: Date.now(),
  };

  const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);
  await Promise.all([
    fs.promises.writeFile(binPath, buffer),
    fs.promises.writeFile(metaPath, JSON.stringify(fullMeta), 'utf8'),
  ]);
  return fullMeta;
}

/** Reads a staged archive and its metadata without deleting it (used for HTTP Range resumes). */
export async function readStagedArchive(
  token: string
): Promise<{ buffer: Buffer; meta: StagedArchiveMetadata } | null> {
  if (!UUID_V4_RE.test(token)) {
    return null;
  }
  const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);

  try {
    const [metaRaw, buffer] = await Promise.all([
      fs.promises.readFile(metaPath, 'utf8'),
      fs.promises.readFile(binPath),
    ]);
    const meta = JSON.parse(metaRaw) as StagedArchiveMetadata;
    return { buffer, meta };
  } catch {
    return null;
  }
}

/** Deletes a staged archive binary and metadata pair from `/tmp`. */
export async function deleteStagedArchive(token: string): Promise<void> {
  if (!UUID_V4_RE.test(token)) return;
  const binPath = path.join(STAGED_ARCHIVE_DIR, `${token}.bin`);
  const metaPath = path.join(STAGED_ARCHIVE_DIR, `${token}.meta.json`);
  await Promise.all([
    fs.promises.unlink(binPath).catch(() => {}),
    fs.promises.unlink(metaPath).catch(() => {}),
  ]);
}

/** Reads a staged archive once and immediately deletes the temporary files on completion. */
export async function consumeStagedArchive(
  token: string
): Promise<{ buffer: Buffer; meta: StagedArchiveMetadata } | null> {
  try {
    return await readStagedArchive(token);
  } finally {
    await deleteStagedArchive(token);
  }
}


