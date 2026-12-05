/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type Img2ImgEditSubMode = 'standard' | 'inpaint' | 'outpaint';
export type InpaintTool = 'brush' | 'rect' | 'eraser-brush' | 'eraser-rect';
export type InpaintFillMode = 0 | 1 | 2 | 3; // 0=fill, 1=original, 2=latent noise, 3=latent nothing
export type OutpaintEdgeFill = 'edge-blur' | 'neutral-dark' | 'neutral-light';

export interface InpaintSettings {
  maskBlur: number;
  inpaintingFill: InpaintFillMode;
  inpaintFullRes: boolean;
  inpaintFullResPadding: number;
  invertMask: boolean;
}

export interface OutpaintPadding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface OutpaintSettings {
  padding: OutpaintPadding;
  feather: number;
  edgeFill: OutpaintEdgeFill;
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OutpaintGeometry {
  sourceWidth: number;
  sourceHeight: number;
  targetWidth: number;
  targetHeight: number;
  sourceX: number;
  sourceY: number;
  padding: OutpaintPadding;
  hasExpansion: boolean;
  maskRects: NormalizedRect[];
  aspectLabel: string;
}

export interface MaskCoverageStats {
  maskedPixelCount: number;
  totalPixels: number;
  coveragePercent: number;
  bounds: NormalizedRect | null;
}

export const DEFAULT_INPAINT_SETTINGS: InpaintSettings = {
  maskBlur: 8,
  inpaintingFill: 1,
  inpaintFullRes: false,
  inpaintFullResPadding: 32,
  invertMask: false,
};

export const DEFAULT_OUTPAINT_PADDING: OutpaintPadding = {
  top: 0,
  bottom: 0,
  left: 128,
  right: 128,
};

export const DEFAULT_OUTPAINT_SETTINGS: OutpaintSettings = {
  padding: { ...DEFAULT_OUTPAINT_PADDING },
  feather: 12,
  edgeFill: 'edge-blur',
};

export const INPAINT_FILL_MODE_OPTIONS: Array<{
  value: InpaintFillMode;
  label: string;
  hint: string;
}> = [
  { value: 1, label: 'Original', hint: 'Uses underlying image pixels before adding noise' },
  { value: 0, label: 'Fill', hint: 'Blends surrounding border colors inside mask (great for removal)' },
  { value: 2, label: 'Latent Noise', hint: 'Replaces masked area with fresh random latent noise' },
  { value: 3, label: 'Latent Nothing', hint: 'Zeros out masked latents before denoising' },
];

export type OutpaintPresetId =
  | 'expand-128'
  | 'expand-256'
  | 'wide-lr'
  | 'tall-tb'
  | '16:9'
  | '9:16'
  | '1:1'
  | '4:3'
  | 'reset';

export const OUTPAINT_PRESET_BUTTONS: Array<{ id: OutpaintPresetId; label: string }> = [
  { id: 'expand-128', label: '+128px All' },
  { id: 'expand-256', label: '+256px All' },
  { id: 'wide-lr', label: 'Expand L/R' },
  { id: 'tall-tb', label: 'Expand T/B' },
  { id: '16:9', label: 'To 16:9' },
  { id: '9:16', label: 'To 9:16' },
  { id: '1:1', label: 'To 1:1' },
  { id: '4:3', label: 'To 4:3' },
  { id: 'reset', label: 'Reset 0' },
];

export function clampInpaintBrushSize(raw: number): number {
  if (!Number.isFinite(raw)) return 36;
  return Math.max(4, Math.min(240, Math.round(raw)));
}

export function clampMaskBlur(raw: number): number {
  if (!Number.isFinite(raw)) return 8;
  return Math.max(0, Math.min(64, Math.round(raw)));
}

export function clampOutpaintPad(raw: number, maxPad = 1536): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  const clamped = Math.min(maxPad, Math.max(0, Math.round(raw)));
  // Snap to multiple of 8 for latent grid alignment
  return Math.round(clamped / 8) * 8;
}

export function normalizeDragRect(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  maxWidth: number,
  maxHeight: number
): NormalizedRect {
  const safeMaxW = Math.max(1, Math.round(maxWidth));
  const safeMaxH = Math.max(1, Math.round(maxHeight));
  const x1 = Math.max(0, Math.min(safeMaxW, Math.round(Math.min(startX, endX))));
  const y1 = Math.max(0, Math.min(safeMaxH, Math.round(Math.min(startY, endY))));
  const x2 = Math.max(0, Math.min(safeMaxW, Math.round(Math.max(startX, endX))));
  const y2 = Math.max(0, Math.min(safeMaxH, Math.round(Math.max(startY, endY))));
  return {
    x: x1,
    y: y1,
    width: Math.max(0, x2 - x1),
    height: Math.max(0, y2 - y1),
  };
}

export function mapClientPointToImageCoords(params: {
  clientX: number;
  clientY: number;
  rectLeft: number;
  rectTop: number;
  rectWidth: number;
  rectHeight: number;
  imageWidth: number;
  imageHeight: number;
}): { x: number; y: number } {
  const rw = Math.max(1, params.rectWidth);
  const rh = Math.max(1, params.rectHeight);
  const relX = (params.clientX - params.rectLeft) / rw;
  const relY = (params.clientY - params.rectTop) / rh;
  const clampedX = Math.max(0, Math.min(1, relX));
  const clampedY = Math.max(0, Math.min(1, relY));
  return {
    x: clampedX * Math.max(1, params.imageWidth),
    y: clampedY * Math.max(1, params.imageHeight),
  };
}

export function computeOutpaintGeometry(
  sourceWidth: number,
  sourceHeight: number,
  rawPadding: Partial<OutpaintPadding>
): OutpaintGeometry {
  const srcW = Math.max(64, Math.round(Number(sourceWidth) || 512));
  const srcH = Math.max(64, Math.round(Number(sourceHeight) || 512));

  const padding: OutpaintPadding = {
    top: clampOutpaintPad(rawPadding.top ?? 0),
    bottom: clampOutpaintPad(rawPadding.bottom ?? 0),
    left: clampOutpaintPad(rawPadding.left ?? 0),
    right: clampOutpaintPad(rawPadding.right ?? 0),
  };

  const targetWidth = Math.max(64, Math.ceil((srcW + padding.left + padding.right) / 8) * 8);
  const targetHeight = Math.max(64, Math.ceil((srcH + padding.top + padding.bottom) / 8) * 8);

  const maskRects: NormalizedRect[] = [];
  if (padding.top > 0) {
    maskRects.push({ x: 0, y: 0, width: targetWidth, height: padding.top });
  }
  const bottomStart = padding.top + srcH;
  if (targetHeight > bottomStart) {
    maskRects.push({
      x: 0,
      y: bottomStart,
      width: targetWidth,
      height: targetHeight - bottomStart,
    });
  }
  if (padding.left > 0) {
    maskRects.push({
      x: 0,
      y: padding.top,
      width: padding.left,
      height: srcH,
    });
  }
  const rightStart = padding.left + srcW;
  if (targetWidth > rightStart) {
    maskRects.push({
      x: rightStart,
      y: padding.top,
      width: targetWidth - rightStart,
      height: srcH,
    });
  }

  const hasExpansion =
    padding.top > 0 || padding.bottom > 0 || padding.left > 0 || padding.right > 0;

  return {
    sourceWidth: srcW,
    sourceHeight: srcH,
    targetWidth,
    targetHeight,
    sourceX: padding.left,
    sourceY: padding.top,
    padding,
    hasExpansion,
    maskRects,
    aspectLabel: formatApproxAspectRatio(targetWidth, targetHeight),
  };
}

export function formatApproxAspectRatio(width: number, height: number): string {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const ratio = safeW / safeH;
  const known: Array<{ label: string; value: number }> = [
    { label: '1:1', value: 1 },
    { label: '4:3', value: 4 / 3 },
    { label: '3:4', value: 3 / 4 },
    { label: '16:9', value: 16 / 9 },
    { label: '9:16', value: 9 / 16 },
    { label: '3:2', value: 3 / 2 },
    { label: '2:3', value: 2 / 3 },
    { label: '21:9', value: 21 / 9 },
  ];
  for (const item of known) {
    if (Math.abs(ratio - item.value) < 0.04) {
      return item.label;
    }
  }
  return ratio >= 1 ? `${ratio.toFixed(2)}:1` : `1:${(1 / ratio).toFixed(2)}`;
}

export function computeOutpaintPresetPadding(
  sourceWidth: number,
  sourceHeight: number,
  preset: OutpaintPresetId
): OutpaintPadding {
  const srcW = Math.max(64, Math.round(Number(sourceWidth) || 512));
  const srcH = Math.max(64, Math.round(Number(sourceHeight) || 512));

  if (preset === 'reset') {
    return { top: 0, bottom: 0, left: 0, right: 0 };
  }
  if (preset === 'expand-128') {
    return { top: 128, bottom: 128, left: 128, right: 128 };
  }
  if (preset === 'expand-256') {
    return { top: 256, bottom: 256, left: 256, right: 256 };
  }
  if (preset === 'wide-lr') {
    const padX = clampOutpaintPad(Math.max(128, Math.round(srcW * 0.25)));
    return { top: 0, bottom: 0, left: padX, right: padX };
  }
  if (preset === 'tall-tb') {
    const padY = clampOutpaintPad(Math.max(128, Math.round(srcH * 0.25)));
    return { top: padY, bottom: padY, left: 0, right: 0 };
  }

  const targetRatioMap: Record<'16:9' | '9:16' | '1:1' | '4:3', number> = {
    '16:9': 16 / 9,
    '9:16': 9 / 16,
    '1:1': 1,
    '4:3': 4 / 3,
  };
  const targetRatio = targetRatioMap[preset];
  const currentRatio = srcW / srcH;

  if (Math.abs(currentRatio - targetRatio) < 0.02) {
    return { top: 64, bottom: 64, left: 64, right: 64 };
  }

  if (currentRatio < targetRatio) {
    // Expand horizontally (left + right) so the existing image isn't cropped
    const desiredW = srcH * targetRatio;
    const totalPadX = clampOutpaintPad(desiredW - srcW);
    const left = clampOutpaintPad(totalPadX / 2);
    const right = clampOutpaintPad(totalPadX - left);
    return { top: 0, bottom: 0, left, right };
  }

  // Expand vertically (top + bottom)
  const desiredH = srcW / targetRatio;
  const totalPadY = clampOutpaintPad(desiredH - srcH);
  const top = clampOutpaintPad(totalPadY / 2);
  const bottom = clampOutpaintPad(totalPadY - top);
  return { top, bottom, left: 0, right: 0 };
}

/**
 * Computes mask coverage percent and bounding box from RGBA canvas pixels (R > 127)
 * or grayscale Luma bytes (1 byte/pixel).
 */
export function computeMaskCoverageStats(
  pixelBytes: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  channels: 1 | 4 = 4
): MaskCoverageStats {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const totalPixels = safeW * safeH;
  let maskedPixelCount = 0;
  let minX = safeW;
  let minY = safeH;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < safeH; y++) {
    for (let x = 0; x < safeW; x++) {
      const idx = (y * safeW + x) * channels;
      const val = channels === 4 ? Math.max(pixelBytes[idx] || 0, pixelBytes[idx + 3] || 0) : (pixelBytes[idx] || 0);
      // For opaque black-and-white mask canvas (RGB grayscale, alpha=255), check RGB red channel primarily
      const isMasked =
        channels === 4
          ? (pixelBytes[idx] ?? 0) >= 128 && (pixelBytes[idx + 3] ?? 255) >= 128
          : val >= 128;
      if (isMasked) {
        maskedPixelCount += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const coveragePercent =
    totalPixels > 0 ? Math.round((maskedPixelCount / totalPixels) * 1000) / 10 : 0;

  return {
    maskedPixelCount,
    totalPixels,
    coveragePercent,
    bounds:
      maskedPixelCount > 0 && maxX >= minX && maxY >= minY
        ? {
            x: minX,
            y: minY,
            width: maxX - minX + 1,
            height: maxY - minY + 1,
          }
        : null,
  };
}

export function computeAlphaMaskCoverageStats(
  rgbaBytes: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number
): MaskCoverageStats {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const totalPixels = safeW * safeH;
  let maskedPixelCount = 0;
  let minX = safeW;
  let minY = safeH;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < safeH; y++) {
    for (let x = 0; x < safeW; x++) {
      const alpha = rgbaBytes[(y * safeW + x) * 4 + 3] ?? 0;
      if (alpha >= 64) {
        maskedPixelCount += 1;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  const coveragePercent =
    totalPixels > 0 ? Math.round((maskedPixelCount / totalPixels) * 1000) / 10 : 0;

  return {
    maskedPixelCount,
    totalPixels,
    coveragePercent,
    bounds:
      maskedPixelCount > 0 && maxX >= minX && maxY >= minY
        ? {
            x: minX,
            y: minY,
            width: maxX - minX + 1,
            height: maxY - minY + 1,
          }
        : null,
  };
}

export function buildInpaintPromptInstruction(params: {
  userPrompt: string;
  invertMask?: boolean;
  extraRefCount?: number;
}): string {
  const cleanPrompt = params.userPrompt.trim();
  const targetRule = params.invertMask
    ? 'Keep the WHITE region in Image 2 (the Inpaint Mask) strictly preserved and unchanged, and edit ONLY the BLACK region.'
    : 'Edit ONLY the WHITE painted region shown in Image 2 (the Inpaint Mask). Keep everything inside the BLACK unmasked region strictly untouched with identical pixels, lighting, composition, and identity.';
  const refNote =
    params.extraRefCount && params.extraRefCount > 0
      ? ` Use Image ${3}..${2 + params.extraRefCount} as style/object references inside the masked edit area.`
      : '';
  return `${targetRule}${refNote}\n\nInpaint instruction: ${cleanPrompt}`;
}

export function buildOutpaintPromptInstruction(params: {
  userPrompt: string;
  padding?: Partial<OutpaintPadding>;
}): string {
  const cleanPrompt = params.userPrompt.trim();
  const dirs: string[] = [];
  if ((params.padding?.top ?? 0) > 0) dirs.push(`top (+${params.padding?.top}px)`);
  if ((params.padding?.bottom ?? 0) > 0) dirs.push(`bottom (+${params.padding?.bottom}px)`);
  if ((params.padding?.left ?? 0) > 0) dirs.push(`left (+${params.padding?.left}px)`);
  if ((params.padding?.right ?? 0) > 0) dirs.push(`right (+${params.padding?.right}px)`);
  const dirText = dirs.length > 0 ? dirs.join(', ') : 'extended margins';
  return `Outpaint Task: Image 1 shows the expanded canvas where the original image sits inside the BLACK region of Image 2 (the Outpaint Mask), and the WHITE borders in Image 2 (${dirText}) must be seamlessly extended and filled in. Preserve the exact original photo content inside the black center area completely unchanged, while seamlessly continuing perspective, lighting, environment, and fine textures across the seam.\n\nContinuation prompt: ${cleanPrompt}`;
}
