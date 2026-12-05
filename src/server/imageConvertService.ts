/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import sharp from 'sharp';
import {
  computeConverterTargetDimensions,
  encodePngToIcoBytes,
  encodeRgbaToBmpBytes,
  fitSquareIconDimensions,
  getConverterFormatMeta,
  normalizeTargetConvertFormat,
  type ConverterResolutionMode,
  type ConvertibleImageFormat,
} from '../utils/imageConverterLogic.ts';
import {
  ImageProcessError,
  MAX_PROCESS_DIMENSION,
} from './imageProcessService.ts';

export interface ServerImageConvertOptions {
  targetFormat: ConvertibleImageFormat;
  quality?: number;
  lossless?: boolean;
  matteColor?: string;
  icoSize?: number;
  scalePercent?: number;
  resolutionMode?: ConverterResolutionMode;
  customWidth?: number;
  customHeight?: number;
}

export interface ServerImageConvertResult {
  buffer: Buffer;
  format: ConvertibleImageFormat;
  mimeType: string;
  extension: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  sizeBytes: number;
}

function sanitizeHexColor(raw?: string): string {
  const cleaned = (raw || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(cleaned)) {
    return cleaned;
  }
  return '#FFFFFF';
}

export function parseConvertOptions(raw: Record<string, any>): ServerImageConvertOptions {
  const fmt = normalizeTargetConvertFormat(String(raw?.format || raw?.targetFormat || ''));
  if (!fmt) {
    throw new ImageProcessError(
      'Unsupported target format. Choose png, jpeg, webp, avif, ico, bmp, tiff, or gif.',
      400
    );
  }
  const qualityNum = Number(raw?.quality);
  const quality = Number.isFinite(qualityNum)
    ? Math.max(10, Math.min(100, Math.round(qualityNum)))
    : 90;

  const lossless = raw?.lossless === true || raw?.lossless === 'true';
  const matteColor = sanitizeHexColor(typeof raw?.matteColor === 'string' ? raw?.matteColor : undefined);

  const icoNum = Number(raw?.icoSize);
  const icoSize = Number.isFinite(icoNum)
    ? Math.max(16, Math.min(256, Math.round(icoNum)))
    : 256;

  const scaleNum = Number(raw?.scalePercent);
  const scalePercent = Number.isFinite(scaleNum)
    ? Math.max(10, Math.min(100, Math.round(scaleNum)))
    : 100;

  const resolutionMode: ConverterResolutionMode | undefined =
    raw?.resolutionMode === 'original' || raw?.resolutionMode === 'custom'
      ? raw.resolutionMode
      : undefined;

  const customWidthNum = Number(raw?.customWidth);
  const customWidth =
    Number.isFinite(customWidthNum) && customWidthNum >= 1
      ? Math.max(1, Math.min(MAX_PROCESS_DIMENSION, Math.round(customWidthNum)))
      : undefined;

  const customHeightNum = Number(raw?.customHeight);
  const customHeight =
    Number.isFinite(customHeightNum) && customHeightNum >= 1
      ? Math.max(1, Math.min(MAX_PROCESS_DIMENSION, Math.round(customHeightNum)))
      : undefined;

  return {
    targetFormat: fmt,
    quality,
    lossless,
    matteColor,
    icoSize,
    scalePercent,
    resolutionMode,
    customWidth,
    customHeight,
  };
}

export async function convertImageBufferWithSharp(
  inputBuffer: Buffer,
  options: ServerImageConvertOptions
): Promise<ServerImageConvertResult> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw new ImageProcessError('Input image payload is empty.', 400);
  }

  let base = sharp(inputBuffer, { animated: false }).rotate();
  let metadata;
  try {
    metadata = await base.metadata();
  } catch {
    throw new ImageProcessError('Unable to decode input image file.', 400);
  }

  const sourceWidth = Math.max(1, metadata.width || 1);
  const sourceHeight = Math.max(1, metadata.height || 1);
  const resolved = computeConverterTargetDimensions({
    sourceWidth,
    sourceHeight,
    resolutionMode: options.resolutionMode,
    scalePercent: options.scalePercent,
    customWidth: options.customWidth,
    customHeight: options.customHeight,
    maxDimension: MAX_PROCESS_DIMENSION,
  });
  const targetW = resolved.width;
  const targetH = resolved.height;

  if (targetW !== sourceWidth || targetH !== sourceHeight) {
    base = base.resize(targetW, targetH, {
      fit: 'fill',
      kernel: 'lanczos3',
    });
  }

  const meta = getConverterFormatMeta(options.targetFormat);
  const quality = Math.max(10, Math.min(100, options.quality ?? 90));
  const matte = sanitizeHexColor(options.matteColor);

  if (options.targetFormat === 'ico') {
    const fitted = fitSquareIconDimensions(targetW, targetH, options.icoSize ?? 256);
    const pngBuffer = await base
      .resize(fitted.canvasSize, fitted.canvasSize, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .png({ compressionLevel: 9 })
      .toBuffer();

    const icoBytes = encodePngToIcoBytes(
      new Uint8Array(pngBuffer.buffer, pngBuffer.byteOffset, pngBuffer.byteLength),
      fitted.canvasSize,
      fitted.canvasSize
    );
    const outBuffer = Buffer.from(icoBytes);
    return {
      buffer: outBuffer,
      format: 'ico',
      mimeType: meta.mimeType,
      extension: meta.extension,
      width: fitted.canvasSize,
      height: fitted.canvasSize,
      sourceWidth,
      sourceHeight,
      sizeBytes: outBuffer.length,
    };
  }

  if (options.targetFormat === 'bmp') {
    const { data, info } = await base
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const bmpBytes = encodeRgbaToBmpBytes(
      new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
      info.width,
      info.height
    );
    const outBuffer = Buffer.from(bmpBytes);
    return {
      buffer: outBuffer,
      format: 'bmp',
      mimeType: meta.mimeType,
      extension: meta.extension,
      width: info.width,
      height: info.height,
      sourceWidth,
      sourceHeight,
      sizeBytes: outBuffer.length,
    };
  }

  let pipeline = base;
  if (options.targetFormat === 'jpeg') {
    pipeline = pipeline.flatten({ background: matte }).jpeg({
      quality,
      mozjpeg: true,
    });
  } else if (options.targetFormat === 'png') {
    pipeline = pipeline.png({ compressionLevel: 9 });
  } else if (options.targetFormat === 'webp') {
    pipeline = pipeline.webp({
      quality,
      lossless: Boolean(options.lossless),
    });
  } else if (options.targetFormat === 'avif') {
    pipeline = pipeline.avif({
      quality,
      lossless: Boolean(options.lossless),
    });
  } else if (options.targetFormat === 'tiff') {
    pipeline = pipeline.tiff({ compression: 'lzw' });
  } else if (options.targetFormat === 'gif') {
    pipeline = pipeline.gif();
  }

  const { data: outBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return {
    buffer: outBuffer,
    format: options.targetFormat,
    mimeType: meta.mimeType,
    extension: meta.extension,
    width: info.width || targetW,
    height: info.height || targetH,
    sourceWidth,
    sourceHeight,
    sizeBytes: outBuffer.length,
  };
}
