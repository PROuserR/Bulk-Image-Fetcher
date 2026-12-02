import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import pLimit from 'p-limit';
import { extractBestImageFromDetailPage } from '@/utils/htmlExtractor';
import { unshrinkImageUrl, isLowResUrl } from '@/utils/scraperLogic';
import {
  sanitizeDownloadFilename,
  ensureUniqueFilename,
  resolveImageBufferWithFallbacks,
  fetchDetailPageHtmlSmart,
} from '@/server/fetchHelpers';
import {
  buildCompressedArchive,
  saveStagedArchive,
  consumeStagedArchive,
  readStagedArchive,
  deleteStagedArchive,
  ArchiveEntry,
} from '@/server/archiveBuilder';
import { sanitizeGalleryFolderName } from '@/utils/nestedGalleryLogic';
import {
  buildArchiveFilename,
  buildContentDispositionHeader,
  normalizeArchiveFormat,
} from '@/utils/downloader';
import { formatSha256SumsText, type ChecksumEntry } from '@/utils/checksumUtils';
import { verifyZipArchiveIntegrity } from '@/utils/downloadIntegrity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ZipImageInput {
  id?: string;
  url: string;
  fallbackUrl?: string;
  linkedPageUrl?: string;
  filename?: string;
  galleryTitle?: string;
  galleryId?: string;
  onlyFullRes?: boolean;
}

export interface ServerFailedArchiveItem {
  index: number;
  id: string;
  filename: string;
  url: string;
  fallbackUrl?: string;
  linkedPageUrl?: string;
  reason: string;
}

/**
 * GET /api/download-zip?token=...
 * Streams a previously staged `.zip` archive with HTTP `Range` (`206 Partial Content`)
 * support for resumable client transfers. Deletes immediately on completion unless `resumable=1`.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') || '';
  if (!token) {
    return NextResponse.json({ error: 'Missing download token' }, { status: 400 });
  }

  const rangeHeader = req.headers.get('range');
  const keepResumable = req.nextUrl.searchParams.get('resumable') === '1' || Boolean(rangeHeader);

  const staged = keepResumable
    ? await readStagedArchive(token)
    : await consumeStagedArchive(token);

  if (!staged) {
    return NextResponse.json(
      { error: 'Archive download token expired or not found' },
      { status: 404 }
    );
  }

  const { buffer, meta } = staged;
  const totalBytes = buffer.length;

  if (rangeHeader) {
    const match = /^bytes=(\d+)-(\d*)$/i.exec(rangeHeader.trim());
    if (match) {
      const start = parseInt(match[1], 10);
      const requestedEnd = match[2] ? parseInt(match[2], 10) : totalBytes - 1;
      const end = Math.min(totalBytes - 1, requestedEnd);

      if (Number.isNaN(start) || start < 0 || start >= totalBytes || end < start) {
        return new Response(null, {
          status: 416,
          headers: {
            'Content-Range': `bytes */${totalBytes}`,
            'Accept-Ranges': 'bytes',
          },
        });
      }

      const slice = buffer.subarray(start, end + 1);
      return new Response(new Uint8Array(slice), {
        status: 206,
        headers: {
          'Content-Type': meta.contentType,
          'Content-Length': slice.length.toString(),
          'Content-Range': `bytes ${start}-${end}/${totalBytes}`,
          'Accept-Ranges': 'bytes',
          'Content-Disposition': buildContentDispositionHeader(meta.filename),
          'X-Archive-Format': meta.format,
          'X-Archive-Count': meta.fileCount.toString(),
          ...(meta.archiveSha256 ? { 'X-Archive-Sha256': meta.archiveSha256 } : {}),
          'Cache-Control': 'no-store',
        },
      });
    }
  }

  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': meta.contentType,
      'Content-Length': totalBytes.toString(),
      'Accept-Ranges': 'bytes',
      'Content-Disposition': buildContentDispositionHeader(meta.filename),
      'X-Archive-Format': meta.format,
      'X-Archive-Count': meta.fileCount.toString(),
      ...(meta.archiveSha256 ? { 'X-Archive-Sha256': meta.archiveSha256 } : {}),
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * DELETE /api/download-zip?token=...
 * Removes a staged archive binary and metadata file from temporary disk storage.
 */
export async function DELETE(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token') || '';
  if (!token) {
    return NextResponse.json({ error: 'Missing download token' }, { status: 400 });
  }
  await deleteStagedArchive(token);
  return NextResponse.json({ deleted: true });
}

interface ParsedArchivePayload {
  body: Record<string, any>;
  preloadedBuffers: Map<number, Buffer>;
}

async function parseArchiveRequestPayload(req: NextRequest): Promise<ParsedArchivePayload> {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  const preloadedBuffers = new Map<number, Buffer>();

  if (ct.includes('multipart/form-data')) {
    const formData = await req.formData();
    const rawMeta = formData.get('metadata');
    let body: Record<string, any> = {};
    if (typeof rawMeta === 'string') {
      try {
        body = JSON.parse(rawMeta);
      } catch {
        body = {};
      }
    }
    for (const [key, val] of formData.entries()) {
      const match = /^cached_(\d+)$/.exec(key);
      if (match && typeof val !== 'string' && typeof (val as Blob).arrayBuffer === 'function') {
        const idx = parseInt(match[1], 10);
        const buf = Buffer.from(await (val as Blob).arrayBuffer());
        if (buf.length > 0) {
          preloadedBuffers.set(idx, buf);
        }
      }
    }
    return { body, preloadedBuffers };
  }

  const body = await req.json().catch(() => ({}));
  return { body: body || {}, preloadedBuffers };
}

/**
 * POST /api/download-zip
 * Resolves full-resolution image buffers, packages them as a `.zip` archive,
 * and either returns the binary directly or streams NDJSON stage progress (`streamProgress: true`)
 * ending with a staged download token.
 */
export async function POST(req: NextRequest) {
  try {
    const { body, preloadedBuffers } = await parseArchiveRequestPayload(req);
    const {
      images,
      referer,
      relayUrl,
      archiveName,
      onlyFullRes: globalOnlyFullRes,
      format: requestedFormat,
      streamProgress,
    } = body || {};

    if (!Array.isArray(images) || images.length === 0) {
      return NextResponse.json({ error: 'No images provided for archive packaging' }, { status: 400 });
    }

    const archiveFormat = normalizeArchiveFormat(requestedFormat);
    const archiveFilename = buildArchiveFilename(
      typeof archiveName === 'string' ? archiveName : undefined,
      typeof referer === 'string' ? referer : undefined,
      archiveFormat
    );

    const cleanRelayUrl = typeof relayUrl === 'string' ? relayUrl.trim() : '';
    const seenByFolder = new Map<string, Set<string>>();

    const plannedTasks = (images as ZipImageInput[]).map((item, idx) => {
      const onlyFullRes = item.onlyFullRes ?? globalOnlyFullRes ?? true;
      const rawUrl = item.url || item.linkedPageUrl;
      const rawName = sanitizeDownloadFilename(item.filename || `image_${idx + 1}.jpg`, rawUrl);
      const folderKey = item.galleryTitle
        ? sanitizeGalleryFolderName(item.galleryTitle, item.galleryId || 'gallery')
        : '';
      let folderSeen = seenByFolder.get(folderKey);
      if (!folderSeen) {
        folderSeen = new Set<string>();
        seenByFolder.set(folderKey, folderSeen);
      }
      const uniqueFile = ensureUniqueFilename(rawName, folderSeen);
      const uniqueName = folderKey ? `${folderKey}/${uniqueFile}` : uniqueFile;
      return { idx, item, onlyFullRes, rawUrl, uniqueName };
    });

    const resolveDetailUrl = async (detailUrl: string): Promise<string | null> => {
      const subResp = await fetchDetailPageHtmlSmart(detailUrl, {
        relayUrl:
          detailUrl.includes('r.jina.ai') || (cleanRelayUrl && detailUrl.includes(cleanRelayUrl))
            ? ''
            : cleanRelayUrl,
        timeoutMs: 11000,
      });
      if (!subResp.ok) return null;
      const resolved = extractBestImageFromDetailPage(subResp.html, subResp.url || detailUrl);
      return resolved?.url || null;
    };

    interface HashedArchiveEntry {
      idx: number;
      entry: ArchiveEntry;
      checksum: ChecksumEntry;
    }

    interface FetchAllResult {
      validEntries: HashedArchiveEntry[];
      failedItems: ServerFailedArchiveItem[];
    }

    const fetchAllEntries = async (
      onImageDone?: (info: {
        fetchedCount: number;
        totalCount: number;
        validCount: number;
        bytesFetched: number;
        filename: string;
      }) => void,
      signal?: AbortSignal
    ): Promise<FetchAllResult> => {
      const limit = pLimit(6);
      let fetchedCount = 0;
      let validCount = 0;
      let bytesFetched = 0;
      const totalCount = plannedTasks.length;

      const resultsByIdx = new Array<HashedArchiveEntry | null>(totalCount).fill(null);
      const failureByIdx = new Map<number, ServerFailedArchiveItem>();

      const attemptTask = async (
        task: (typeof plannedTasks)[number],
        opts: { isRetry?: boolean } = {}
      ): Promise<HashedArchiveEntry | null> => {
        if (signal?.aborted) return null;
        const { idx, item, rawUrl, uniqueName } = task;
        const baseFilename = uniqueName.includes('/')
          ? uniqueName.slice(uniqueName.lastIndexOf('/') + 1)
          : uniqueName;

        const preloaded = preloadedBuffers.get(idx);
        if (preloaded && preloaded.length > 0) {
          const sha256 = crypto.createHash('sha256').update(preloaded).digest('hex');
          return {
            idx,
            entry: { path: uniqueName, data: preloaded },
            checksum: {
              id: item.id,
              filename: baseFilename,
              relativePath: uniqueName,
              sha256,
              bytes: preloaded.length,
              url: item.url,
              resolvedVia: 'browser-cache',
            },
          };
        }

        if (!rawUrl) {
          failureByIdx.set(idx, {
            index: idx,
            id: item.id || `zip-${idx}`,
            filename: uniqueName,
            url: '',
            reason: 'Missing image URL',
          });
          return null;
        }

        const unshrinkAttempt = unshrinkImageUrl(rawUrl);
        let targetUrl = unshrinkAttempt.fullUrl || rawUrl;

        if (isLowResUrl(targetUrl) && item.linkedPageUrl && !signal?.aborted) {
          try {
            const masterUrl = await resolveDetailUrl(item.linkedPageUrl);
            if (masterUrl && !isLowResUrl(masterUrl)) {
              targetUrl = masterUrl;
            }
          } catch {
            // ignore detail lookup failure
          }
        }

        if (signal?.aborted) return null;

        const result = await resolveImageBufferWithFallbacks({
          imageUrl: targetUrl,
          explicitReferer: referer,
          relayUrl: cleanRelayUrl,
          fallbackUrl: item.fallbackUrl || (targetUrl !== rawUrl ? rawUrl : undefined),
          linkedPageUrl: item.linkedPageUrl,
          minBytes: 128,
          allowFallbackUrl: true,
          useCache: !opts.isRetry,
          maxAttempts: opts.isRetry ? 3 : 2,
          timeoutMs: opts.isRetry ? 15000 : 11000,
          resolveDetailPageUrl: resolveDetailUrl,
        });

        if (result?.buf) {
          failureByIdx.delete(idx);
          const sha256 = crypto.createHash('sha256').update(result.buf).digest('hex');
          return {
            idx,
            entry: { path: uniqueName, data: result.buf },
            checksum: {
              id: item.id,
              filename: baseFilename,
              relativePath: uniqueName,
              sha256,
              bytes: result.buf.length,
              url: item.url,
            },
          };
        }

        failureByIdx.set(idx, {
          index: idx,
          id: item.id || `zip-${idx}`,
          filename: uniqueName,
          url: item.url,
          fallbackUrl: item.fallbackUrl,
          linkedPageUrl: item.linkedPageUrl,
          reason: 'Remote host rejected, timed out, or returned invalid image data',
        });
        return null;
      };

      await Promise.all(
        plannedTasks.map((task) =>
          limit(async () => {
            if (signal?.aborted) return;
            const entry = await attemptTask(task, { isRetry: false });
            fetchedCount++;
            if (entry) {
              resultsByIdx[task.idx] = entry;
              validCount++;
              bytesFetched += entry.entry.data.length;
            }
            onImageDone?.({
              fetchedCount,
              totalCount,
              validCount,
              bytesFetched,
              filename: task.uniqueName,
            });
          })
        )
      );

      // Automatic low-concurrency recovery retry pass for any images missed during burst fetch
      const failedIndices = Array.from(failureByIdx.keys()).sort((a, b) => a - b);
      if (failedIndices.length > 0 && !signal?.aborted) {
        const retryLimit = pLimit(2);
        await Promise.all(
          failedIndices.map((idx) =>
            retryLimit(async () => {
              if (signal?.aborted) return;
              await new Promise((r) => setTimeout(r, 300));
              if (signal?.aborted) return;
              const task = plannedTasks[idx];
              const recovered = await attemptTask(task, { isRetry: true });
              if (recovered) {
                resultsByIdx[idx] = recovered;
                validCount++;
                bytesFetched += recovered.entry.data.length;
                onImageDone?.({
                  fetchedCount,
                  totalCount,
                  validCount,
                  bytesFetched,
                  filename: task.uniqueName,
                });
              }
            })
          )
        );
      }

      const validEntries = resultsByIdx.filter((item): item is HashedArchiveEntry => item !== null);
      const failedItems = Array.from(failureByIdx.values()).sort((a, b) => a.index - b.index);
      return { validEntries, failedItems };
    };

    const appendChecksumManifestEntry = (
      hashedEntries: HashedArchiveEntry[]
    ): { entriesForArchive: ArchiveEntry[]; checksumEntries: ChecksumEntry[] } => {
      const checksumEntries = hashedEntries.map((h) => h.checksum);
      const manifestText = formatSha256SumsText(checksumEntries, [
        `Ultimate Image Processor Archive Checksums (${archiveFilename})`,
        `Images included: ${checksumEntries.length} of ${plannedTasks.length}`,
        `Verify after extraction with: sha256sum -c SHA256SUMS.txt`,
      ]);
      const entriesForArchive: ArchiveEntry[] = [
        ...hashedEntries.map((h) => h.entry),
        { path: 'SHA256SUMS.txt', data: Buffer.from(manifestText, 'utf8') },
      ];
      return { entriesForArchive, checksumEntries };
    };

    const verifyBuiltArchiveBuffer = async (
      buffer: Buffer,
      checksumEntries: ChecksumEntry[]
    ): Promise<string> => {
      const archiveSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      // Verify server-built ZIP container & entries match uncompressed lossless checksums before serving
      const blob = new Blob([new Uint8Array(buffer)], { type: 'application/zip' });
      const report = await verifyZipArchiveIntegrity({
        archiveBlob: blob,
        expectedEntries: checksumEntries,
        expectedArchiveSha256: archiveSha256,
        expectedTotalBytes: buffer.length,
      });
      if (!report.verified) {
        throw new Error(report.error || 'Server archive self-verification failed');
      }
      return archiveSha256;
    };

    if (!streamProgress) {
      const { validEntries, failedItems } = await fetchAllEntries(undefined, req.signal);
      if (validEntries.length === 0) {
        return NextResponse.json(
          {
            error:
              'Remote servers rejected or timed out image downloads. Use the in-browser direct download option.',
          },
          { status: 502 }
        );
      }

      const { entriesForArchive, checksumEntries } = appendChecksumManifestEntry(validEntries);
      const { buffer, contentType, format } = await buildCompressedArchive(
        entriesForArchive,
        archiveFormat,
        { signal: req.signal }
      );
      const archiveSha256 = await verifyBuiltArchiveBuffer(buffer, checksumEntries);

      return new Response(new Uint8Array(buffer), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': buffer.length.toString(),
          'Content-Disposition': buildContentDispositionHeader(archiveFilename),
          'X-Archive-Format': format,
          'X-Archive-Count': validEntries.length.toString(),
          'X-Archive-Missing': failedItems.length.toString(),
          'X-Archive-Sha256': archiveSha256,
          'Cache-Control': 'no-store',
        },
      });
    }

    // NDJSON streaming progress response: fetching (2..60%) -> compressing (60..85%) -> ready (token)
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const sendEvent = (payload: Record<string, unknown>) => {
          if (closed || req.signal.aborted) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
          } catch {
            closed = true;
          }
        };
        const closeStream = () => {
          if (closed) return;
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        };

        try {
          sendEvent({
            stage: 'fetching',
            format: archiveFormat,
            filename: archiveFilename,
            fetchedCount: 0,
            totalCount: plannedTasks.length,
            validCount: 0,
            bytesFetched: 0,
            percent: 2,
          });

          const { validEntries, failedItems } = await fetchAllEntries(
            ({ fetchedCount, totalCount, validCount, bytesFetched, filename }) => {
              const ratio = totalCount > 0 ? fetchedCount / totalCount : 1;
              const percent = Math.min(60, Math.max(2, Math.round(2 + ratio * 58)));
              sendEvent({
                stage: 'fetching',
                format: archiveFormat,
                filename: archiveFilename,
                currentFile: filename,
                fetchedCount,
                totalCount,
                validCount,
                bytesFetched,
                percent,
              });
            },
            req.signal
          );

          if (req.signal.aborted) {
            closeStream();
            return;
          }

          if (validEntries.length === 0) {
            sendEvent({
              stage: 'error',
              status: 502,
              failedItems,
              error:
                'Remote servers rejected or timed out image downloads. Use the in-browser direct download option.',
            });
            closeStream();
            return;
          }

          let lastCompressSentPct = -1;
          sendEvent({
            stage: 'compressing',
            format: archiveFormat,
            filename: archiveFilename,
            compressPercent: 0,
            validCount: validEntries.length,
            totalCount: plannedTasks.length,
            percent: 60,
          });

          const { entriesForArchive, checksumEntries } =
            appendChecksumManifestEntry(validEntries);

          const { buffer, contentType, format } = await buildCompressedArchive(
            entriesForArchive,
            archiveFormat,
            {
              signal: req.signal,
              onProgress: (compressPct) => {
                if (
                  compressPct === 100 ||
                  lastCompressSentPct < 0 ||
                  compressPct - lastCompressSentPct >= 2
                ) {
                  lastCompressSentPct = compressPct;
                  const overallPct = Math.min(84, Math.max(60, Math.round(60 + (compressPct / 100) * 24)));
                  sendEvent({
                    stage: 'compressing',
                    format: archiveFormat,
                    filename: archiveFilename,
                    compressPercent: compressPct,
                    validCount: validEntries.length,
                    totalCount: plannedTasks.length,
                    percent: overallPct,
                  });
                }
              },
            }
          );

          if (req.signal.aborted) {
            closeStream();
            return;
          }

          const archiveSha256 = await verifyBuiltArchiveBuffer(buffer, checksumEntries);
          const stagedMeta = await saveStagedArchive(buffer, {
            filename: archiveFilename,
            format,
            contentType,
            fileCount: validEntries.length,
            archiveSha256,
          });

          sendEvent({
            stage: 'ready',
            token: stagedMeta.token,
            filename: stagedMeta.filename,
            format: stagedMeta.format,
            contentType: stagedMeta.contentType,
            totalBytes: stagedMeta.totalBytes,
            fileCount: stagedMeta.fileCount,
            skippedCount: failedItems.length,
            failedItems,
            archiveSha256,
            checksumEntries,
            percent: 85,
          });
        } catch (err: any) {
          if (!req.signal.aborted) {
            sendEvent({
              stage: 'error',
              status: 500,
              error: `Failed to generate archive: ${err?.message || 'Unknown error'}`,
            });
          }
        } finally {
          closeStream();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: any) {
    console.error('Archive generation error:', err);
    return NextResponse.json(
      { error: `Failed to generate archive: ${err?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}

