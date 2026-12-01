/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BrushStroke,
  EditorDocumentState,
  EditorElement,
  EditorStickerId,
  StickerLayer,
  TextLayer,
  computeRotatedDimensions,
  getElementPixelBox,
  getResizeHandlePosition,
  getRotateHandlePosition,
} from './imageEditorLogic';
import { OutputFormat } from './imageTransformLogic';

export function loadHtmlImageForEditor(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for editor.'));
    img.src = src;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Draws a crisp vector Canvas2D sticker centered at (0, 0) inside a box of side `size`.
 */
export function drawVectorSticker(
  ctx: CanvasRenderingContext2D,
  stickerId: EditorStickerId,
  size: number,
  primaryColor: string,
  accentColor: string
) {
  const half = size * 0.44;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  switch (stickerId) {
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const angle = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? half : half * 0.45;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = primaryColor;
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.045);
      ctx.strokeStyle = accentColor;
      ctx.stroke();
      break;
    }

    case 'heart': {
      const s = half * 0.95;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.82);
      ctx.bezierCurveTo(-s * 1.25, s * 0.08, -s * 0.92, -s * 0.96, 0, -s * 0.34);
      ctx.bezierCurveTo(s * 0.92, -s * 0.96, s * 1.25, s * 0.08, 0, s * 0.82);
      ctx.closePath();
      ctx.fillStyle = primaryColor;
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.04);
      ctx.strokeStyle = accentColor;
      ctx.stroke();
      break;
    }

    case 'sparkle': {
      const drawFourPoint = (cx: number, cy: number, r: number, color: string) => {
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.quadraticCurveTo(cx, cy, cx + r, cy);
        ctx.quadraticCurveTo(cx, cy, cx, cy + r);
        ctx.quadraticCurveTo(cx, cy, cx - r, cy);
        ctx.quadraticCurveTo(cx, cy, cx, cy - r);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
      };
      drawFourPoint(-size * 0.08, 0, half * 0.78, primaryColor);
      drawFourPoint(size * 0.25, -size * 0.24, half * 0.4, accentColor);
      drawFourPoint(size * 0.24, size * 0.24, half * 0.28, primaryColor);
      break;
    }

    case 'crown': {
      const w = half * 1.75;
      const h = half * 1.3;
      ctx.beginPath();
      ctx.moveTo(-w / 2, h * 0.45);
      ctx.lineTo(-w * 0.46, -h * 0.38);
      ctx.lineTo(-w * 0.18, h * 0.05);
      ctx.lineTo(0, -h * 0.55);
      ctx.lineTo(w * 0.18, h * 0.05);
      ctx.lineTo(w * 0.46, -h * 0.38);
      ctx.lineTo(w / 2, h * 0.45);
      ctx.closePath();
      ctx.fillStyle = primaryColor;
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.045);
      ctx.strokeStyle = accentColor;
      ctx.stroke();

      // Crown jewels
      for (const jx of [-w * 0.46, 0, w * 0.46]) {
        const jy = jx === 0 ? -h * 0.55 : -h * 0.38;
        ctx.beginPath();
        ctx.arc(jx, jy, Math.max(2.5, size * 0.055), 0, Math.PI * 2);
        ctx.fillStyle = accentColor;
        ctx.fill();
      }
      break;
    }

    case 'flame': {
      const s = half * 0.95;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 0.68, -s * 0.35, s * 0.92, s * 0.22, s * 0.42, s * 0.78);
      ctx.bezierCurveTo(s * 0.18, s, -s * 0.18, s, -s * 0.42, s * 0.78);
      ctx.bezierCurveTo(-s * 0.92, s * 0.22, -s * 0.55, -s * 0.22, -s * 0.18, -s * 0.45);
      ctx.bezierCurveTo(-s * 0.05, -s * 0.72, -s * 0.06, -s * 0.85, 0, -s);
      ctx.closePath();
      ctx.fillStyle = primaryColor;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -s * 0.25);
      ctx.bezierCurveTo(s * 0.3, s * 0.08, s * 0.38, s * 0.46, 0, s * 0.78);
      ctx.bezierCurveTo(-s * 0.38, s * 0.46, -s * 0.3, s * 0.08, 0, -s * 0.25);
      ctx.closePath();
      ctx.fillStyle = accentColor;
      ctx.fill();
      break;
    }

    case 'sunglasses': {
      const lensW = size * 0.34;
      const lensH = size * 0.23;
      const gap = size * 0.08;
      ctx.fillStyle = primaryColor;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.5, size * 0.035);
      drawRoundedRectPath(ctx, -gap / 2 - lensW, -lensH / 2, lensW, lensH, size * 0.06);
      ctx.fill();
      ctx.stroke();
      drawRoundedRectPath(ctx, gap / 2, -lensH / 2, lensW, lensH, size * 0.06);
      ctx.fill();
      ctx.stroke();

      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.strokeStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(-gap / 2, -lensH * 0.15);
      ctx.lineTo(gap / 2, -lensH * 0.15);
      ctx.moveTo(-gap / 2 - lensW, -lensH * 0.2);
      ctx.lineTo(-size * 0.46, -lensH * 0.25);
      ctx.moveTo(gap / 2 + lensW, -lensH * 0.2);
      ctx.lineTo(size * 0.46, -lensH * 0.25);
      ctx.stroke();

      // Glare accent stripes
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.5, size * 0.028);
      ctx.beginPath();
      ctx.moveTo(-gap / 2 - lensW * 0.72, -lensH * 0.22);
      ctx.lineTo(-gap / 2 - lensW * 0.38, lensH * 0.2);
      ctx.moveTo(gap / 2 + lensW * 0.28, -lensH * 0.22);
      ctx.lineTo(gap / 2 + lensW * 0.62, lensH * 0.2);
      ctx.stroke();
      break;
    }

    case 'speech': {
      const w = half * 1.85;
      const h = half * 1.2;
      ctx.fillStyle = primaryColor;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(2, size * 0.05);
      drawRoundedRectPath(ctx, -w / 2, -h * 0.6, w, h, size * 0.12);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-w * 0.18, h * 0.38);
      ctx.lineTo(-w * 0.32, h * 0.78);
      ctx.lineTo(w * 0.04, h * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Three crisp dots
      ctx.fillStyle = accentColor;
      for (const dx of [-size * 0.14, 0, size * 0.14]) {
        ctx.beginPath();
        ctx.arc(dx, -h * 0.1, Math.max(2, size * 0.042), 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'arrow': {
      ctx.beginPath();
      ctx.moveTo(-half * 0.85, -half * 0.22);
      ctx.lineTo(half * 0.15, -half * 0.22);
      ctx.lineTo(half * 0.15, -half * 0.62);
      ctx.lineTo(half * 0.92, 0);
      ctx.lineTo(half * 0.15, half * 0.62);
      ctx.lineTo(half * 0.15, half * 0.22);
      ctx.lineTo(-half * 0.85, half * 0.22);
      ctx.closePath();
      ctx.fillStyle = primaryColor;
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.045);
      ctx.strokeStyle = accentColor;
      ctx.stroke();
      break;
    }

    case 'check-stamp': {
      ctx.beginPath();
      ctx.arc(0, 0, half * 0.92, 0, Math.PI * 2);
      ctx.fillStyle = primaryColor;
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.05);
      ctx.strokeStyle = accentColor;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-half * 0.42, 0.04 * size);
      ctx.lineTo(-half * 0.1, half * 0.36);
      ctx.lineTo(half * 0.46, -half * 0.34);
      ctx.lineWidth = Math.max(2.5, size * 0.09);
      ctx.strokeStyle = accentColor;
      ctx.stroke();
      break;
    }

    case 'trophy': {
      ctx.fillStyle = primaryColor;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(2, size * 0.04);

      // Cup
      ctx.beginPath();
      ctx.moveTo(-half * 0.56, -half * 0.68);
      ctx.lineTo(half * 0.56, -half * 0.68);
      ctx.quadraticCurveTo(half * 0.5, half * 0.22, 0, half * 0.26);
      ctx.quadraticCurveTo(-half * 0.5, half * 0.22, -half * 0.56, -half * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Handles
      ctx.beginPath();
      ctx.arc(-half * 0.56, -half * 0.34, half * 0.26, Math.PI * 0.5, Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(half * 0.56, -half * 0.34, half * 0.26, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();

      // Pedestal
      ctx.fillRect(-half * 0.12, half * 0.24, half * 0.24, half * 0.35);
      ctx.fillRect(-half * 0.42, half * 0.58, half * 0.84, half * 0.22);
      break;
    }

    case 'paw': {
      ctx.fillStyle = primaryColor;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(1.5, size * 0.035);

      ctx.beginPath();
      ctx.ellipse(0, half * 0.26, half * 0.48, half * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const toes = [
        { x: -half * 0.54, y: -half * 0.12, rot: -0.35 },
        { x: -half * 0.2, y: -half * 0.48, rot: -0.1 },
        { x: half * 0.2, y: -half * 0.48, rot: 0.1 },
        { x: half * 0.54, y: -half * 0.12, rot: 0.35 },
      ];
      for (const toe of toes) {
        ctx.beginPath();
        ctx.ellipse(toe.x, toe.y, half * 0.17, half * 0.23, toe.rot, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'frame-badge': {
      const w = half * 1.92;
      const h = half * 1.04;
      ctx.fillStyle = primaryColor;
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = Math.max(2, size * 0.045);
      drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, size * 0.1);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accentColor;
      ctx.font = `700 ${Math.max(7, Math.round(size * 0.145))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STUDIO', 0, 0.5, w * 0.82);
      break;
    }
  }

  ctx.restore();
}

function drawBrushStroke(
  ctx: CanvasRenderingContext2D,
  stroke: BrushStroke,
  canvasW: number,
  canvasH: number
) {
  if (stroke.points.length === 0) return;
  const maxEdge = Math.max(canvasW, canvasH, 1);
  const lineW = Math.max(1.5, stroke.sizeRatio * maxEdge);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lineW;

  if (stroke.mode === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = stroke.opacity;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  }

  if (stroke.points.length === 1) {
    const pt = stroke.points[0];
    ctx.beginPath();
    ctx.arc(pt.x * canvasW, pt.y * canvasH, lineW / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  const p0 = stroke.points[0];
  ctx.moveTo(p0.x * canvasW, p0.y * canvasH);
  for (let i = 1; i < stroke.points.length - 1; i++) {
    const curr = stroke.points[i];
    const next = stroke.points[i + 1];
    const midX = ((curr.x + next.x) * 0.5) * canvasW;
    const midY = ((curr.y + next.y) * 0.5) * canvasH;
    ctx.quadraticCurveTo(curr.x * canvasW, curr.y * canvasH, midX, midY);
  }
  const last = stroke.points[stroke.points.length - 1];
  ctx.lineTo(last.x * canvasW, last.y * canvasH);
  ctx.stroke();
  ctx.restore();
}

function drawTextLayer(
  ctx: CanvasRenderingContext2D,
  el: TextLayer,
  canvasW: number,
  canvasH: number
) {
  const minEdge = Math.max(1, Math.min(canvasW, canvasH));
  const fontPx = Math.max(12, el.fontSizeRatio * minEdge);
  const lineHeight = fontPx * 1.24;
  const lines = (el.text || ' ').split('\n');

  ctx.save();
  ctx.translate(el.x * canvasW, el.y * canvasH);
  ctx.rotate((el.rotationDeg * Math.PI) / 180);
  ctx.globalAlpha = el.opacity;

  const stylePrefix = `${el.italic ? 'italic ' : ''}${el.bold ? '700 ' : '500 '}`;
  ctx.font = `${stylePrefix}${Math.round(fontPx)}px "${el.fontFamily}", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = el.align;

  let maxLineW = 0;
  for (const line of lines) {
    maxLineW = Math.max(maxLineW, ctx.measureText(line).width);
  }
  const padX = fontPx * 0.36;
  const padY = fontPx * 0.24;
  const totalW = Math.max(fontPx * 1.4, maxLineW + padX * 2);
  const totalH = lines.length * lineHeight + padY * 2;

  if (el.backgroundColor) {
    ctx.fillStyle = el.backgroundColor;
    drawRoundedRectPath(ctx, -totalW / 2, -totalH / 2, totalW, totalH, fontPx * 0.25);
    ctx.fill();
  }

  const startY = -((lines.length - 1) * lineHeight) / 2;
  const textX =
    el.align === 'left'
      ? -totalW / 2 + padX
      : el.align === 'right'
        ? totalW / 2 - padX
        : 0;

  for (let i = 0; i < lines.length; i++) {
    const y = startY + i * lineHeight;
    if (el.strokeWidth > 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1, (el.strokeWidth * fontPx) / 28);
      ctx.strokeStyle = el.strokeColor;
      ctx.strokeText(lines[i], textX, y);
    }
    ctx.fillStyle = el.color;
    ctx.fillText(lines[i], textX, y);
  }

  ctx.restore();
}

function drawStickerElement(
  ctx: CanvasRenderingContext2D,
  el: StickerLayer,
  canvasW: number,
  canvasH: number
) {
  const minEdge = Math.max(1, Math.min(canvasW, canvasH));
  const size = Math.max(16, el.sizeRatio * minEdge);
  ctx.save();
  ctx.translate(el.x * canvasW, el.y * canvasH);
  ctx.rotate((el.rotationDeg * Math.PI) / 180);
  if (el.flipX) ctx.scale(-1, 1);
  ctx.globalAlpha = el.opacity;
  drawVectorSticker(ctx, el.stickerId, size, el.color, el.accentColor);
  ctx.restore();
}

function drawImageElement(
  ctx: CanvasRenderingContext2D,
  el: EditorElement & { kind: 'image' },
  overlayImg: HTMLImageElement | undefined,
  canvasW: number,
  canvasH: number
) {
  const box = getElementPixelBox(el, canvasW, canvasH);
  ctx.save();
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.rotationRad);
  if (el.flipX) ctx.scale(-1, 1);
  ctx.globalAlpha = el.opacity;

  const radius = Math.min(box.width, box.height) * el.borderRadiusRatio;
  if (radius > 0.5) {
    drawRoundedRectPath(ctx, -box.width / 2, -box.height / 2, box.width, box.height, radius);
    ctx.clip();
  }

  if (overlayImg && overlayImg.complete && overlayImg.naturalWidth > 0) {
    ctx.drawImage(overlayImg, -box.width / 2, -box.height / 2, box.width, box.height);
  } else {
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.fillRect(-box.width / 2, -box.height / 2, box.width, box.height);
  }
  ctx.restore();
}

function drawSelectionHandles(
  ctx: CanvasRenderingContext2D,
  el: EditorElement,
  canvasW: number,
  canvasH: number
) {
  const box = getElementPixelBox(el, canvasW, canvasH);
  const rotPos = getRotateHandlePosition(box);
  const resizePos = getResizeHandlePosition(box);

  ctx.save();
  ctx.translate(box.cx, box.cy);
  ctx.rotate(box.rotationRad);

  // Dashed bounding box
  ctx.strokeStyle = '#3B82F6';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(-box.width / 2, -box.height / 2, box.width, box.height);
  ctx.setLineDash([]);

  // Connector stem to top rotate handle
  ctx.beginPath();
  ctx.moveTo(0, -box.height / 2);
  ctx.lineTo(0, -(box.height / 2 + 28));
  ctx.strokeStyle = '#3B82F6';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Top rotate handle
  ctx.save();
  ctx.beginPath();
  ctx.arc(rotPos.x, rotPos.y, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#2563EB';
  ctx.stroke();

  // Bottom-right resize handle
  ctx.fillStyle = '#2563EB';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.fillRect(resizePos.x - 6, resizePos.y - 6, 12, 12);
  ctx.strokeRect(resizePos.x - 6, resizePos.y - 6, 12, 12);
  ctx.restore();
}

export interface RenderEditorOptions {
  maxEdge?: number;
  selectedElementId?: string | null;
  overlayImages?: Map<string, HTMLImageElement>;
  paintScratchCanvas?: HTMLCanvasElement;
}

/**
 * Renders the full non-destructive editor document (transform + paint layer + elements
 * + optional selection handles) onto `targetCanvas`.
 */
export function renderEditorDocumentToCanvas(
  baseImg: HTMLImageElement,
  targetCanvas: HTMLCanvasElement,
  doc: EditorDocumentState,
  options: RenderEditorOptions = {}
): { width: number; height: number } {
  const natW = Math.max(1, baseImg.naturalWidth || baseImg.width);
  const natH = Math.max(1, baseImg.naturalHeight || baseImg.height);
  const rotDims = computeRotatedDimensions(natW, natH, doc.transform.rotationDeg);

  let outW = rotDims.width;
  let outH = rotDims.height;
  if (options.maxEdge && options.maxEdge > 0 && Math.max(outW, outH) > options.maxEdge) {
    const scale = options.maxEdge / Math.max(outW, outH);
    outW = Math.max(1, Math.round(outW * scale));
    outH = Math.max(1, Math.round(outH * scale));
  }

  targetCanvas.width = outW;
  targetCanvas.height = outH;

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return { width: outW, height: outH };

  ctx.clearRect(0, 0, outW, outH);

  // 1. Optional canvas backdrop when transparent isn't selected
  if (doc.transform.backdrop && doc.transform.backdrop !== 'transparent') {
    ctx.fillStyle = doc.transform.backdrop;
    ctx.fillRect(0, 0, outW, outH);
  }

  // 2. Rotated + flipped base photo
  const drawScaleX = outW / rotDims.width;
  const drawScaleY = outH / rotDims.height;
  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((doc.transform.rotationDeg * Math.PI) / 180);
  ctx.scale(
    (doc.transform.flipH ? -1 : 1) * drawScaleX,
    (doc.transform.flipV ? -1 : 1) * drawScaleY
  );
  ctx.drawImage(baseImg, -natW / 2, -natH / 2, natW, natH);
  ctx.restore();

  // 3. Dedicated offscreen paint layer so Eraser strokes only erase paint, not the base photo!
  if (doc.strokes.length > 0) {
    const paintCanvas =
      options.paintScratchCanvas ?? document.createElement('canvas');
    if (paintCanvas.width !== outW || paintCanvas.height !== outH) {
      paintCanvas.width = outW;
      paintCanvas.height = outH;
    }
    const pCtx = paintCanvas.getContext('2d');
    if (pCtx) {
      pCtx.clearRect(0, 0, outW, outH);
      for (const stroke of doc.strokes) {
        drawBrushStroke(pCtx, stroke, outW, outH);
      }
      ctx.drawImage(paintCanvas, 0, 0, outW, outH);
    }
  }

  // 4. Layered stickers, images, and text elements
  for (const el of doc.elements) {
    if (el.kind === 'sticker') {
      drawStickerElement(ctx, el, outW, outH);
    } else if (el.kind === 'text') {
      drawTextLayer(ctx, el, outW, outH);
    } else if (el.kind === 'image') {
      drawImageElement(ctx, el, options.overlayImages?.get(el.src), outW, outH);
    }
  }

  // 5. Interactive selection handles on preview
  if (options.selectedElementId) {
    const selected = doc.elements.find((e) => e.id === options.selectedElementId);
    if (selected) {
      drawSelectionHandles(ctx, selected, outW, outH);
    }
  }

  return { width: outW, height: outH };
}

export async function exportEditedImageBlob(
  baseImg: HTMLImageElement,
  doc: EditorDocumentState,
  format: Exclude<OutputFormat, 'keep'>,
  quality: number,
  overlayImages?: Map<string, HTMLImageElement>
): Promise<{ blob: Blob; width: number; height: number; mimeType: string }> {
  const offscreen = document.createElement('canvas');

  // If exporting JPEG while backdrop is transparent, default fill to #0B0D12 so JPEG has no black holes
  const exportDoc: EditorDocumentState =
    format === 'jpeg' && doc.transform.backdrop === 'transparent'
      ? {
          ...doc,
          transform: { ...doc.transform, backdrop: '#0B0D12' },
        }
      : doc;

  const dims = renderEditorDocumentToCanvas(baseImg, offscreen, exportDoc, {
    overlayImages,
    selectedElementId: null,
  });

  const mimeType =
    format === 'png'
      ? 'image/png'
      : format === 'webp'
        ? 'image/webp'
        : 'image/jpeg';

  const q = Math.min(1, Math.max(0.1, quality / 100));

  const blob = await new Promise<Blob>((resolve, reject) => {
    offscreen.toBlob(
      (result) => {
        if (!result) {
          reject(new Error('Browser could not encode edited image canvas.'));
        } else {
          resolve(result);
        }
      },
      mimeType,
      mimeType === 'image/png' ? undefined : q
    );
  });

  return { blob, width: dims.width, height: dims.height, mimeType };
}
