/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildConvertedFilename,
  computeConverterTargetDimensions,
  doesFormatUseServerEngine,
  encodePngToIcoBytes,
  encodeRgbaToBmpBytes,
  fitSquareIconDimensions,
  getConverterFormatMeta,
  type ConverterResolutionMode,
  type ConvertibleImageFormat,
} from './imageConverterLogic';

export interface ConvertImageOptions {
  sourceUrl: string;
  sourceFile?: File;
  filename: string;
  targetFormat: ConvertibleImageFormat;
  quality: number;
  lossless?: boolean;
  matteColor?: string;
  icoSize?: number;
  scalePercent?: number;
  resolutionMode?: ConverterResolutionMode;
  customWidth?: number;
  customHeight?: number;
  suffix?: string;
}

export interface ConvertedImageResult {
  blob: Blob;
  previewUrl: string;
  filename: string;
  format: ConvertibleImageFormat;
  mimeType: string;
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  sizeBytes: number;
  originalSizeBytes: number;
  engine: 'browser' | 'server';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image in browser canvas.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob && blob.size > 0) {
          resolve(blob);
        } else {
          reject(new Error(`Browser could not encode ${mime}.`));
        }
      },
      mime,
      quality
    );
  });
}

async function resolveInputBlobAndSize(
  sourceUrl: string,
  sourceFile?: File
): Promise<{ blob: Blob; sizeBytes: number } | null> {
  if (sourceFile) {
    return { blob: sourceFile, sizeBytes: sourceFile.size };
  }
  if (!sourceUrl) return null;
  if (
    sourceUrl.startsWith('blob:') ||
    sourceUrl.startsWith('data:') ||
    sourceUrl.startsWith('/') ||
    (typeof window !== 'undefined' && sourceUrl.startsWith(window.location.origin))
  ) {
    try {
      const resp = await fetch(sourceUrl);
      if (resp.ok) {
        const blob = await resp.blob();
        return { blob, sizeBytes: blob.size };
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function convertViaServerApi(
  options: ConvertImageOptions,
  knownInputBlob?: Blob | null
): Promise<ConvertedImageResult> {
  const formData = new FormData();
  const meta = getConverterFormatMeta(options.targetFormat);
  const resolved = knownInputBlob
    ? { blob: knownInputBlob, sizeBytes: knownInputBlob.size }
    : await resolveInputBlobAndSize(options.sourceUrl, options.sourceFile);

  let response: Response;
  if (resolved) {
    const uploadFile =
      options.sourceFile ||
      new File([resolved.blob], options.filename || 'image.png', {
        type: resolved.blob.type || 'application/octet-stream',
      });
    formData.append('file', uploadFile);
    formData.append('format', options.targetFormat);
    formData.append('quality', String(options.quality));
    formData.append('lossless', String(Boolean(options.lossless)));
    if (options.matteColor) formData.append('matteColor', options.matteColor);
    if (options.icoSize) formData.append('icoSize', String(options.icoSize));
    if (options.scalePercent) formData.append('scalePercent', String(options.scalePercent));
    if (options.resolutionMode) formData.append('resolutionMode', options.resolutionMode);
    if (options.customWidth) formData.append('customWidth', String(options.customWidth));
    if (options.customHeight) formData.append('customHeight', String(options.customHeight));
    if (options.suffix) formData.append('suffix', options.suffix);

    response = await fetch('/api/convert', {
      method: 'POST',
      body: formData,
    });
  } else {
    response = await fetch('/api/convert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageUrl: options.sourceUrl,
        filename: options.filename,
        format: options.targetFormat,
        quality: options.quality,
        lossless: Boolean(options.lossless),
        matteColor: options.matteColor,
        icoSize: options.icoSize,
        scalePercent: options.scalePercent,
        resolutionMode: options.resolutionMode,
        customWidth: options.customWidth,
        customHeight: options.customHeight,
        suffix: options.suffix,
      }),
    });
  }

  if (!response.ok) {
    const errPayload = await response.json().catch(() => ({}));
    throw new Error(errPayload?.error || `Server conversion failed (HTTP ${response.status}).`);
  }

  const outBlob = await response.blob();
  const width = Number(response.headers.get('X-Image-Width') || 0) || 1;
  const height = Number(response.headers.get('X-Image-Height') || 0) || 1;
  const sourceWidth = Number(response.headers.get('X-Source-Width') || 0) || width;
  const sourceHeight = Number(response.headers.get('X-Source-Height') || 0) || height;
  const typedBlob =
    outBlob.type === meta.mimeType
      ? outBlob
      : new Blob([await outBlob.arrayBuffer()], { type: meta.mimeType });

  return {
    blob: typedBlob,
    previewUrl: URL.createObjectURL(typedBlob),
    filename: buildConvertedFilename(options.filename, options.targetFormat, options.suffix),
    format: options.targetFormat,
    mimeType: meta.mimeType,
    width,
    height,
    sourceWidth,
    sourceHeight,
    sizeBytes: typedBlob.size,
    originalSizeBytes: resolved?.sizeBytes ?? 0,
    engine: 'server',
  };
}

export async function convertImageAsset(
  options: ConvertImageOptions
): Promise<ConvertedImageResult> {
  const inputInfo = await resolveInputBlobAndSize(options.sourceUrl, options.sourceFile);
  const originalSizeBytes = inputInfo?.sizeBytes ?? 0;

  if (doesFormatUseServerEngine(options.targetFormat, options.filename, options.sourceUrl)) {
    return convertViaServerApi(options, inputInfo?.blob ?? null);
  }

  // Try fast browser canvas decode + encode first, falling back to /api/convert if browser decode fails
  try {
    const decodeUrl =
      options.sourceUrl ||
      (inputInfo?.blob ? URL.createObjectURL(inputInfo.blob) : '');
    const img = await loadImageElement(decodeUrl);
    const sourceWidth = Math.max(1, img.naturalWidth || img.width || 1);
    const sourceHeight = Math.max(1, img.naturalHeight || img.height || 1);
    const resolvedDims = computeConverterTargetDimensions({
      sourceWidth,
      sourceHeight,
      resolutionMode: options.resolutionMode,
      scalePercent: options.scalePercent,
      customWidth: options.customWidth,
      customHeight: options.customHeight,
    });
    const targetW = resolvedDims.width;
    const targetH = resolvedDims.height;
    const meta = getConverterFormatMeta(options.targetFormat);
    const qualityNormalized = Math.max(0.1, Math.min(1, (options.quality || 90) / 100));

    if (options.targetFormat === 'ico') {
      const fitted = fitSquareIconDimensions(targetW, targetH, options.icoSize ?? 256);
      const canvas = document.createElement('canvas');
      canvas.width = fitted.canvasSize;
      canvas.height = fitted.canvasSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2D canvas context unavailable.');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, fitted.canvasSize, fitted.canvasSize);
      ctx.drawImage(
        img,
        fitted.offsetX,
        fitted.offsetY,
        fitted.drawWidth,
        fitted.drawHeight
      );
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
      const icoBytes = encodePngToIcoBytes(pngBytes, fitted.canvasSize, fitted.canvasSize);
      const icoBlob = new Blob([icoBytes.slice()], { type: meta.mimeType });
      return {
        blob: icoBlob,
        previewUrl: URL.createObjectURL(icoBlob),
        filename: buildConvertedFilename(options.filename, 'ico', options.suffix),
        format: 'ico',
        mimeType: meta.mimeType,
        width: fitted.canvasSize,
        height: fitted.canvasSize,
        sourceWidth,
        sourceHeight,
        sizeBytes: icoBlob.size,
        originalSizeBytes,
        engine: 'browser',
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (options.targetFormat === 'jpeg') {
      ctx.fillStyle = options.matteColor || '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    if (options.targetFormat === 'bmp') {
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      const bmpBytes = encodeRgbaToBmpBytes(imageData.data, targetW, targetH);
      const bmpBlob = new Blob([bmpBytes.slice()], { type: meta.mimeType });
      return {
        blob: bmpBlob,
        previewUrl: URL.createObjectURL(bmpBlob),
        filename: buildConvertedFilename(options.filename, 'bmp', options.suffix),
        format: 'bmp',
        mimeType: meta.mimeType,
        width: targetW,
        height: targetH,
        sourceWidth,
        sourceHeight,
        sizeBytes: bmpBlob.size,
        originalSizeBytes,
        engine: 'browser',
      };
    }

    // PNG / JPEG / WebP
    if (options.targetFormat === 'webp' && options.lossless && inputInfo?.blob) {
      // Canvas toBlob WebP ignores explicit lossless flag in some browsers; route lossless WebP through sharp when input blob is available
      return await convertViaServerApi(options, inputInfo.blob);
    }

    const encodedBlob = await canvasToBlob(
      canvas,
      meta.mimeType,
      options.targetFormat === 'png' ? undefined : qualityNormalized
    );
    return {
      blob: encodedBlob,
      previewUrl: URL.createObjectURL(encodedBlob),
      filename: buildConvertedFilename(options.filename, options.targetFormat, options.suffix),
      format: options.targetFormat,
      mimeType: encodedBlob.type || meta.mimeType,
      width: targetW,
      height: targetH,
      sourceWidth,
      sourceHeight,
      sizeBytes: encodedBlob.size,
      originalSizeBytes,
      engine: 'browser',
    };
  } catch {
    return convertViaServerApi(options, inputInfo?.blob ?? null);
  }
}
