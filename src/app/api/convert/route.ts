/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  decodeInputBase64Image,
  fetchPublicImageBuffer,
  ImageProcessError,
  MAX_PROCESS_IMAGE_BYTES,
} from '@/server/imageProcessService';
import {
  convertImageBufferWithSharp,
  parseConvertOptions,
} from '@/server/imageConvertService';
import {
  buildConvertedFilename,
  IMAGE_CONVERTER_FORMATS,
} from '@/utils/imageConverterLogic';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    endpoint: '/api/convert',
    method: 'POST',
    accepts: ['multipart/form-data', 'application/json'],
    formats: IMAGE_CONVERTER_FORMATS.map((f) => ({
      id: f.id,
      extension: f.extension,
      mimeType: f.mimeType,
      supportsAlpha: f.supportsAlpha,
      supportsQuality: f.supportsQuality,
    })),
    maxInputBytes: MAX_PROCESS_IMAGE_BYTES,
  });
}

export async function POST(req: NextRequest) {
  try {
    const contentType = (req.headers.get('content-type') || '').toLowerCase();
    let rawParams: Record<string, any> = {};
    let inputBuffer: Buffer | null = null;
    let sourceFilename = 'image.png';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const fileEntry = formData.get('file');
      if (!fileEntry || typeof fileEntry === 'string') {
        return NextResponse.json(
          { error: 'Multipart upload must include a binary "file" field.' },
          { status: 400 }
        );
      }
      if (fileEntry.size > MAX_PROCESS_IMAGE_BYTES) {
        return NextResponse.json(
          { error: 'Uploaded file exceeds the 25 MB conversion limit.' },
          { status: 413 }
        );
      }
      sourceFilename = fileEntry.name || sourceFilename;
      inputBuffer = Buffer.from(await fileEntry.arrayBuffer());

      for (const key of [
        'format',
        'targetFormat',
        'quality',
        'lossless',
        'matteColor',
        'icoSize',
        'scalePercent',
        'resolutionMode',
        'customWidth',
        'customHeight',
        'responseType',
        'suffix',
      ]) {
        const val = formData.get(key);
        if (typeof val === 'string') rawParams[key] = val;
      }
    } else {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return NextResponse.json(
          { error: 'Expected multipart/form-data "file" or JSON body.' },
          { status: 400 }
        );
      }
      rawParams = body;
      if (typeof body.filename === 'string' && body.filename.trim()) {
        sourceFilename = body.filename.trim();
      }
      if (typeof body.imageBase64 === 'string' && body.imageBase64.trim()) {
        inputBuffer = decodeInputBase64Image(body.imageBase64);
      } else if (typeof body.imageUrl === 'string' && body.imageUrl.trim()) {
        inputBuffer = await fetchPublicImageBuffer(body.imageUrl);
      } else {
        return NextResponse.json(
          { error: 'Provide either "imageBase64", "imageUrl", or a multipart "file".' },
          { status: 400 }
        );
      }
    }

    const options = parseConvertOptions(rawParams);
    const result = await convertImageBufferWithSharp(inputBuffer, options);
    const suffix = typeof rawParams.suffix === 'string' ? rawParams.suffix : '';
    const downloadName = buildConvertedFilename(sourceFilename, result.format, suffix);

    if (rawParams.responseType === 'json') {
      const base64 = result.buffer.toString('base64');
      return NextResponse.json({
        success: true,
        filename: downloadName,
        format: result.format,
        mimeType: result.mimeType,
        width: result.width,
        height: result.height,
        sourceWidth: result.sourceWidth,
        sourceHeight: result.sourceHeight,
        sizeBytes: result.sizeBytes,
        dataUri: `data:${result.mimeType};base64,${base64}`,
      });
    }

    return new Response(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        'Content-Type': result.mimeType,
        'Content-Length': String(result.sizeBytes),
        'Content-Disposition': `inline; filename="${downloadName}"`,
        'X-Image-Width': String(result.width),
        'X-Image-Height': String(result.height),
        'X-Source-Width': String(result.sourceWidth),
        'X-Source-Height': String(result.sourceHeight),
        'X-Image-Format': result.format,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err: unknown) {
    if (err instanceof ImageProcessError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : 'Image conversion failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
