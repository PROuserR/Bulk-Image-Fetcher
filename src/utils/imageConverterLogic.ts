/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ConvertibleImageFormat =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'avif'
  | 'ico'
  | 'bmp'
  | 'tiff'
  | 'gif';

export interface ImageConverterFormatMeta {
  id: ConvertibleImageFormat;
  label: string;
  extension: string;
  mimeType: string;
  supportsAlpha: boolean;
  supportsQuality: boolean;
  supportsLossless: boolean;
  requiresServer: boolean;
  summary: string;
}

export const ICO_SIZE_OPTIONS = [16, 32, 48, 64, 128, 256] as const;
export type IcoIconSize = (typeof ICO_SIZE_OPTIONS)[number];

export const CONVERTER_SCALE_OPTIONS = [100, 75, 50, 25] as const;

export const IMAGE_CONVERTER_FORMATS: ImageConverterFormatMeta[] = [
  {
    id: 'png',
    label: 'PNG',
    extension: 'png',
    mimeType: 'image/png',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLossless: true,
    requiresServer: false,
    summary: 'Lossless raster with full alpha transparency',
  },
  {
    id: 'jpeg',
    label: 'JPEG',
    extension: 'jpg',
    mimeType: 'image/jpeg',
    supportsAlpha: false,
    supportsQuality: true,
    supportsLossless: false,
    requiresServer: false,
    summary: 'Compact photo format with matte background fill',
  },
  {
    id: 'webp',
    label: 'WebP',
    extension: 'webp',
    mimeType: 'image/webp',
    supportsAlpha: true,
    supportsQuality: true,
    supportsLossless: true,
    requiresServer: false,
    summary: 'Modern web standard with alpha & tiny size',
  },
  {
    id: 'avif',
    label: 'AVIF',
    extension: 'avif',
    mimeType: 'image/avif',
    supportsAlpha: true,
    supportsQuality: true,
    supportsLossless: true,
    requiresServer: true,
    summary: 'Next-gen HDR compression with minimal artifacts',
  },
  {
    id: 'ico',
    label: 'ICO',
    extension: 'ico',
    mimeType: 'image/x-icon',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLossless: true,
    requiresServer: false,
    summary: 'Favicon & Windows icon embedding crisp PNG',
  },
  {
    id: 'bmp',
    label: 'BMP',
    extension: 'bmp',
    mimeType: 'image/bmp',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLossless: true,
    requiresServer: false,
    summary: 'Uncompressed 32-bit Windows bitmap image',
  },
  {
    id: 'tiff',
    label: 'TIFF',
    extension: 'tiff',
    mimeType: 'image/tiff',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLossless: true,
    requiresServer: true,
    summary: 'Archival studio lossless print container',
  },
  {
    id: 'gif',
    label: 'GIF',
    extension: 'gif',
    mimeType: 'image/gif',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLossless: false,
    requiresServer: true,
    summary: 'Universal 256-color static graphic interchange',
  },
];

export function getConverterFormatMeta(
  format: ConvertibleImageFormat
): ImageConverterFormatMeta {
  return (
    IMAGE_CONVERTER_FORMATS.find((item) => item.id === format) ?? IMAGE_CONVERTER_FORMATS[0]
  );
}

export function normalizeTargetConvertFormat(raw: string): ConvertibleImageFormat | null {
  const cleaned = (raw || '').trim().toLowerCase().replace(/^\./, '');
  if (cleaned === 'jpg' || cleaned === 'jpeg') return 'jpeg';
  if (cleaned === 'png') return 'png';
  if (cleaned === 'webp') return 'webp';
  if (cleaned === 'avif') return 'avif';
  if (cleaned === 'ico' || cleaned === 'icon') return 'ico';
  if (cleaned === 'bmp') return 'bmp';
  if (cleaned === 'tif' || cleaned === 'tiff') return 'tiff';
  if (cleaned === 'gif') return 'gif';
  return null;
}

export function detectImageFormatFromFilenameOrMime(
  filename: string,
  mimeType?: string
): string {
  const cleanMime = (mimeType || '').toLowerCase().trim();
  if (cleanMime.includes('image/')) {
    const sub = cleanMime.split('/')[1]?.split(';')[0]?.trim() || '';
    if (sub === 'jpeg' || sub === 'jpg') return 'JPEG';
    if (sub === 'png') return 'PNG';
    if (sub === 'webp') return 'WebP';
    if (sub === 'avif') return 'AVIF';
    if (sub === 'svg+xml' || sub === 'svg') return 'SVG';
    if (sub === 'gif') return 'GIF';
    if (sub === 'bmp' || sub === 'x-ms-bmp') return 'BMP';
    if (sub === 'tiff') return 'TIFF';
    if (sub === 'x-icon' || sub === 'vnd.microsoft.icon' || sub === 'ico') return 'ICO';
    if (sub === 'heic' || sub === 'heif') return sub.toUpperCase();
  }

  const extMatch = (filename || '').toLowerCase().match(/\.([a-z0-9]+)(?:$|\?)/);
  const ext = extMatch ? extMatch[1] : '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'JPEG';
    case 'png':
      return 'PNG';
    case 'webp':
      return 'WebP';
    case 'avif':
      return 'AVIF';
    case 'svg':
      return 'SVG';
    case 'gif':
      return 'GIF';
    case 'bmp':
      return 'BMP';
    case 'tif':
    case 'tiff':
      return 'TIFF';
    case 'ico':
      return 'ICO';
    case 'heic':
    case 'heif':
      return ext.toUpperCase();
    default:
      return 'Image';
  }
}

export function buildConvertedFilename(
  originalFilename: string,
  targetFormat: ConvertibleImageFormat,
  suffix = ''
): string {
  const meta = getConverterFormatMeta(targetFormat);
  const normalized = (originalFilename || 'image.png')
    .replace(/\\/g, '/')
    .split('/')
    .pop() || 'image.png';
  const dotIdx = normalized.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? normalized.slice(0, dotIdx) : normalized;
  const safeStem = rawStem.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'image';
  const safeSuffix = (suffix || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `${safeStem}${safeSuffix}.${meta.extension}`;
}

export function computeFormatSizeDelta(
  originalBytes: number,
  convertedBytes: number
): {
  deltaBytes: number;
  percentChange: number;
  label: string;
  direction: 'smaller' | 'larger' | 'same';
} {
  if (!Number.isFinite(originalBytes) || originalBytes <= 0 || !Number.isFinite(convertedBytes) || convertedBytes <= 0) {
    return {
      deltaBytes: 0,
      percentChange: 0,
      label: '—',
      direction: 'same',
    };
  }

  const deltaBytes = convertedBytes - originalBytes;
  const percentChange = (deltaBytes / originalBytes) * 100;
  if (Math.abs(percentChange) < 0.05) {
    return {
      deltaBytes: 0,
      percentChange: 0,
      label: '0.0%',
      direction: 'same',
    };
  }
  if (deltaBytes < 0) {
    return {
      deltaBytes,
      percentChange,
      label: `-${Math.abs(percentChange).toFixed(1)}%`,
      direction: 'smaller',
    };
  }
  return {
    deltaBytes,
    percentChange,
    label: `+${percentChange.toFixed(1)}%`,
    direction: 'larger',
  };
}

export function fitSquareIconDimensions(
  srcWidth: number,
  srcHeight: number,
  iconSize: number
): {
  canvasSize: number;
  drawWidth: number;
  drawHeight: number;
  offsetX: number;
  offsetY: number;
} {
  const safeSize = Math.max(16, Math.min(256, Math.round(iconSize || 256)));
  const safeW = Math.max(1, Math.round(srcWidth || 1));
  const safeH = Math.max(1, Math.round(srcHeight || 1));
  const scale = Math.min(safeSize / safeW, safeSize / safeH);
  const drawWidth = Math.max(1, Math.round(safeW * scale));
  const drawHeight = Math.max(1, Math.round(safeH * scale));
  const offsetX = Math.floor((safeSize - drawWidth) / 2);
  const offsetY = Math.floor((safeSize - drawHeight) / 2);
  return {
    canvasSize: safeSize,
    drawWidth,
    drawHeight,
    offsetX,
    offsetY,
  };
}

export type ConverterResolutionMode = 'original' | 'custom';

/**
 * Computes exact output pixel dimensions for Format Converter across Original, Percentage Scale, and Custom WxH.
 */
export function computeConverterTargetDimensions(params: {
  sourceWidth: number;
  sourceHeight: number;
  resolutionMode?: ConverterResolutionMode;
  scalePercent?: number;
  customWidth?: number;
  customHeight?: number;
  maxDimension?: number;
}): { width: number; height: number } {
  const cap = Math.max(64, Math.round(params.maxDimension ?? 8192));
  const srcW = Math.max(1, Math.round(params.sourceWidth || 1));
  const srcH = Math.max(1, Math.round(params.sourceHeight || 1));

  let outW = srcW;
  let outH = srcH;

  if (params.resolutionMode === 'custom') {
    const cw = Number(params.customWidth);
    const ch = Number(params.customHeight);
    if (Number.isFinite(cw) && cw >= 1 && Number.isFinite(ch) && ch >= 1) {
      outW = Math.round(cw);
      outH = Math.round(ch);
    } else if (Number.isFinite(cw) && cw >= 1) {
      outW = Math.round(cw);
      outH = Math.max(1, Math.round((srcH * outW) / srcW));
    } else if (Number.isFinite(ch) && ch >= 1) {
      outH = Math.round(ch);
      outW = Math.max(1, Math.round((srcW * outH) / srcH));
    }
  } else {
    const hasCustomWithoutMode =
      (Number.isFinite(Number(params.customWidth)) && Number(params.customWidth) >= 1) ||
      (Number.isFinite(Number(params.customHeight)) && Number(params.customHeight) >= 1);
    if (params.resolutionMode !== 'original' && hasCustomWithoutMode) {
      const cw = Number(params.customWidth);
      const ch = Number(params.customHeight);
      outW = Number.isFinite(cw) && cw >= 1 ? Math.round(cw) : Math.max(1, Math.round((srcW * ch) / srcH));
      outH = Number.isFinite(ch) && ch >= 1 ? Math.round(ch) : Math.max(1, Math.round((srcH * cw) / srcW));
    } else if (params.resolutionMode !== 'original') {
      const scale = Math.max(10, Math.min(100, params.scalePercent ?? 100)) / 100;
      outW = Math.max(1, Math.round(srcW * scale));
      outH = Math.max(1, Math.round(srcH * scale));
    }
  }

  if (outW > cap || outH > cap) {
    const ratio = Math.min(cap / outW, cap / outH);
    outW = Math.max(1, Math.round(outW * ratio));
    outH = Math.max(1, Math.round(outH * ratio));
  }

  return { width: outW, height: outH };
}

export function doesFormatUseServerEngine(
  targetFormat: ConvertibleImageFormat,
  sourceFilename?: string,
  sourceUrl?: string
): boolean {
  const meta = getConverterFormatMeta(targetFormat);
  if (meta.requiresServer) return true;

  const lowerName = (sourceFilename || '').toLowerCase();
  if (/\.(tiff?|heic|heif|avif)(?:$|\?)/i.test(lowerName)) {
    return true;
  }

  if (
    sourceUrl &&
    /^https?:\/\//i.test(sourceUrl) &&
    typeof window !== 'undefined' &&
    !sourceUrl.startsWith(window.location.origin)
  ) {
    return true;
  }

  return false;
}

/**
 * Encodes an RGBA pixel buffer (top-down scanline order) into a valid 32-bit BGRA Windows BMP.
 */
export function encodeRgbaToBmpBytes(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (rgba.length < w * h * 4) {
    throw new Error('RGBA buffer is smaller than expected dimensions.');
  }

  const fileHeaderSize = 14;
  const dibHeaderSize = 40;
  const pixelOffset = fileHeaderSize + dibHeaderSize;
  const pixelDataSize = w * h * 4;
  const totalSize = pixelOffset + pixelDataSize;

  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  // BITMAPFILEHEADER (14 bytes)
  view.setUint8(0, 0x42); // 'B'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint32(2, totalSize, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(10, pixelOffset, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, dibHeaderSize, true);
  view.setInt32(18, w, true);
  view.setInt32(22, h, true); // Positive = bottom-up rows
  view.setUint16(26, 1, true); // Color planes
  view.setUint16(28, 32, true); // Bits per pixel (BGRA)
  view.setUint32(30, 0, true); // BI_RGB uncompressed
  view.setUint32(34, pixelDataSize, true);
  view.setInt32(38, 2835, true); // 72 DPI horizontal
  view.setInt32(42, 2835, true); // 72 DPI vertical
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  // Bottom-up BGRA scanlines
  let dst = pixelOffset;
  for (let y = h - 1; y >= 0; y--) {
    const rowStart = y * w * 4;
    for (let x = 0; x < w; x++) {
      const src = rowStart + x * 4;
      out[dst++] = rgba[src + 2]; // B
      out[dst++] = rgba[src + 1]; // G
      out[dst++] = rgba[src]; // R
      out[dst++] = rgba[src + 3]; // A
    }
  }

  return out;
}

/**
 * Wraps an encoded PNG image inside a standard Windows ICO container (ICONDIR + ICONDIRENTRY).
 */
export function encodePngToIcoBytes(
  pngBytes: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  if (!pngBytes || pngBytes.length === 0) {
    throw new Error('PNG payload cannot be empty when building ICO.');
  }
  const safeW = Math.max(1, Math.min(256, Math.round(width)));
  const safeH = Math.max(1, Math.min(256, Math.round(height)));

  const headerSize = 6 + 16; // ICONDIR (6) + 1 ICONDIRENTRY (16)
  const totalSize = headerSize + pngBytes.length;
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  // ICONDIR
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // Image type: 1 = icon
  view.setUint16(4, 1, true); // Image count: 1

  // ICONDIRENTRY (256px is encoded as 0 per ICO spec)
  view.setUint8(6, safeW >= 256 ? 0 : safeW);
  view.setUint8(7, safeH >= 256 ? 0 : safeH);
  view.setUint8(8, 0); // Color palette count (0 for >= 8bpp)
  view.setUint8(9, 0); // Reserved
  view.setUint16(10, 1, true); // Color planes
  view.setUint16(12, 32, true); // Bits per pixel
  view.setUint32(14, pngBytes.length, true); // Size of PNG bytes
  view.setUint32(18, headerSize, true); // Offset of PNG payload

  out.set(pngBytes, headerSize);
  return out;
}
