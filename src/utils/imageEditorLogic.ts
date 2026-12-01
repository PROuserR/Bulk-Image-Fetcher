/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type EditorToolMode = 'select' | 'brush' | 'eraser' | 'text' | 'sticker';

export type EditorFontFamily =
  | 'Plus Jakarta Sans'
  | 'Playfair Display'
  | 'JetBrains Mono'
  | 'Georgia'
  | 'Impact';

export const EDITOR_FONT_OPTIONS: { id: EditorFontFamily; label: string }[] = [
  { id: 'Plus Jakarta Sans', label: 'Sans (Jakarta)' },
  { id: 'Playfair Display', label: 'Serif (Playfair)' },
  { id: 'JetBrains Mono', label: 'Mono (JetBrains)' },
  { id: 'Georgia', label: 'Classic Georgia' },
  { id: 'Impact', label: 'Poster Impact' },
];

export const BRUSH_PALETTE_SWATCHES: string[] = [
  '#FFFFFF',
  '#0F141F',
  '#EF4444',
  '#F59E0B',
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
];

export type EditorStickerId =
  | 'star'
  | 'heart'
  | 'sparkle'
  | 'crown'
  | 'flame'
  | 'sunglasses'
  | 'speech'
  | 'arrow'
  | 'check-stamp'
  | 'trophy'
  | 'paw'
  | 'frame-badge';

export interface StickerCatalogItem {
  id: EditorStickerId;
  label: string;
  defaultColor: string;
  defaultAccent: string;
}

export const EDITOR_STICKER_CATALOG: StickerCatalogItem[] = [
  { id: 'star', label: 'Star', defaultColor: '#FACC15', defaultAccent: '#B45309' },
  { id: 'heart', label: 'Heart', defaultColor: '#F43F5E', defaultAccent: '#9F1239' },
  { id: 'sparkle', label: 'Sparkles', defaultColor: '#38BDF8', defaultAccent: '#FACC15' },
  { id: 'crown', label: 'Crown', defaultColor: '#FBBF24', defaultAccent: '#78350F' },
  { id: 'flame', label: 'Flame', defaultColor: '#FB923C', defaultAccent: '#FEF08A' },
  { id: 'sunglasses', label: 'Shades', defaultColor: '#111827', defaultAccent: '#38BDF8' },
  { id: 'speech', label: 'Callout', defaultColor: '#FFFFFF', defaultAccent: '#2563EB' },
  { id: 'arrow', label: 'Arrow', defaultColor: '#EF4444', defaultAccent: '#FFFFFF' },
  { id: 'check-stamp', label: 'Verified', defaultColor: '#10B981', defaultAccent: '#FFFFFF' },
  { id: 'trophy', label: 'Trophy', defaultColor: '#F59E0B', defaultAccent: '#FEF3C7' },
  { id: 'paw', label: 'Paw Print', defaultColor: '#A855F7', defaultAccent: '#F3E8FF' },
  { id: 'frame-badge', label: 'Studio Seal', defaultColor: '#2563EB', defaultAccent: '#FFFFFF' },
];

export interface EditorTransformState {
  rotationDeg: number; // -180 to 180
  flipH: boolean;
  flipV: boolean;
  backdrop: 'transparent' | string;
}

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface BrushStroke {
  id: string;
  mode: 'brush' | 'eraser';
  color: string;
  opacity: number; // 0.05 to 1
  sizeRatio: number; // relative to Math.max(width, height)
  points: NormalizedPoint[];
}

export interface EditorElementBase {
  id: string;
  x: number; // normalized center X [0..1]
  y: number; // normalized center Y [0..1]
  rotationDeg: number;
  opacity: number; // 0.05 to 1
}

export interface TextLayer extends EditorElementBase {
  kind: 'text';
  text: string;
  fontFamily: EditorFontFamily;
  fontSizeRatio: number; // relative to Math.min(width, height)
  color: string;
  strokeColor: string;
  strokeWidth: number; // 0..10 (scaled relative to fontSize)
  backgroundColor: string | null;
  bold: boolean;
  italic: boolean;
  align: 'left' | 'center' | 'right';
}

export interface StickerLayer extends EditorElementBase {
  kind: 'sticker';
  stickerId: EditorStickerId;
  label: string;
  color: string;
  accentColor: string;
  sizeRatio: number; // relative to Math.min(width, height)
  flipX: boolean;
}

export interface ImageOverlayLayer extends EditorElementBase {
  kind: 'image';
  src: string;
  filename: string;
  naturalWidth: number;
  naturalHeight: number;
  widthRatio: number; // relative to canvas width [0.04..1.5]
  borderRadiusRatio: number; // 0..0.5
  flipX: boolean;
}

export type EditorElement = TextLayer | StickerLayer | ImageOverlayLayer;

export interface EditorDocumentState {
  transform: EditorTransformState;
  strokes: BrushStroke[];
  elements: EditorElement[];
}

export interface EditorHistoryState {
  past: EditorDocumentState[];
  present: EditorDocumentState;
  future: EditorDocumentState[];
}

export type EditorHitHandle = 'body' | 'rotate' | 'resize-se';

export interface EditorHitResult {
  elementId: string;
  handle: EditorHitHandle;
}

export function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeCanvasPoint(x: number, y: number): NormalizedPoint {
  return {
    x: clampNum(x, 0, 1),
    y: clampNum(y, 0, 1),
  };
}

export function clampEditorAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let normalized = ((deg + 180) % 360 + 360) % 360 - 180;
  if (Object.is(normalized, -0) || normalized === -180) {
    // Keep -180 or convert -0 to 0
    if (deg > 0 && Math.abs((deg % 360) - 180) < 0.001) return 180;
    if (normalized === -0) normalized = 0;
  }
  return Math.round(normalized * 10) / 10;
}

export function rotateAngleBy(currentDeg: number, deltaDeg: number): number {
  return clampEditorAngle(currentDeg + deltaDeg);
}

/**
 * Computes exact bounding box dimensions when rotating a source image of size
 * `srcW x srcH` by `rotationDeg` degrees without clipping corners.
 */
export function computeRotatedDimensions(
  srcW: number,
  srcH: number,
  rotationDeg: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(srcW));
  const safeH = Math.max(1, Math.round(srcH));
  const norm = ((rotationDeg % 360) + 360) % 360;

  if (norm === 0 || norm === 180) {
    return { width: safeW, height: safeH };
  }
  if (norm === 90 || norm === 270) {
    return { width: safeH, height: safeW };
  }

  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));

  return {
    width: Math.max(1, Math.round(safeW * cos + safeH * sin)),
    height: Math.max(1, Math.round(safeW * sin + safeH * cos)),
  };
}

export function createDefaultTransform(): EditorTransformState {
  return {
    rotationDeg: 0,
    flipH: false,
    flipV: false,
    backdrop: '#0B0D12',
  };
}

export function createDefaultEditorDocument(): EditorDocumentState {
  return {
    transform: createDefaultTransform(),
    strokes: [],
    elements: [],
  };
}

export function cloneEditorDocument(doc: EditorDocumentState): EditorDocumentState {
  return {
    transform: { ...doc.transform },
    strokes: doc.strokes.map((s) => ({
      ...s,
      points: s.points.map((p) => ({ x: p.x, y: p.y })),
    })),
    elements: doc.elements.map((el) => ({ ...el })),
  };
}

export function createInitialEditorHistory(
  initialDoc?: EditorDocumentState
): EditorHistoryState {
  return {
    past: [],
    present: initialDoc ? cloneEditorDocument(initialDoc) : createDefaultEditorDocument(),
    future: [],
  };
}

export function pushEditorHistory(
  history: EditorHistoryState,
  nextDoc: EditorDocumentState,
  maxPast = 40
): EditorHistoryState {
  const past = [...history.past, cloneEditorDocument(history.present)];
  const trimmedPast = past.length > maxPast ? past.slice(past.length - maxPast) : past;
  return {
    past: trimmedPast,
    present: cloneEditorDocument(nextDoc),
    future: [],
  };
}

export function undoEditorHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  return {
    past: history.past.slice(0, -1),
    present: cloneEditorDocument(previous),
    future: [cloneEditorDocument(history.present), ...history.future],
  };
}

export function redoEditorHistory(history: EditorHistoryState): EditorHistoryState {
  if (history.future.length === 0) return history;
  const [next, ...rest] = history.future;
  return {
    past: [...history.past, cloneEditorDocument(history.present)],
    present: cloneEditorDocument(next),
    future: rest,
  };
}

export function createTextLayer(
  id: string,
  overrides: Partial<Omit<TextLayer, 'id' | 'kind'>> = {}
): TextLayer {
  return {
    id,
    kind: 'text',
    x: 0.5,
    y: 0.5,
    rotationDeg: 0,
    opacity: 1,
    text: 'FrameVault Studio',
    fontFamily: 'Plus Jakarta Sans',
    fontSizeRatio: 0.08,
    color: '#FFFFFF',
    strokeColor: '#0F141F',
    strokeWidth: 4,
    backgroundColor: null,
    bold: true,
    italic: false,
    align: 'center',
    ...overrides,
  };
}

export function createStickerLayer(
  id: string,
  stickerId: EditorStickerId,
  overrides: Partial<Omit<StickerLayer, 'id' | 'kind' | 'stickerId'>> = {}
): StickerLayer {
  const item =
    EDITOR_STICKER_CATALOG.find((entry) => entry.id === stickerId) ??
    EDITOR_STICKER_CATALOG[0];
  return {
    id,
    kind: 'sticker',
    stickerId: item.id,
    label: item.label,
    x: 0.5,
    y: 0.5,
    rotationDeg: 0,
    opacity: 1,
    color: item.defaultColor,
    accentColor: item.defaultAccent,
    sizeRatio: 0.22,
    flipX: false,
    ...overrides,
  };
}

export function createImageOverlayLayer(
  id: string,
  params: {
    src: string;
    filename: string;
    naturalWidth: number;
    naturalHeight: number;
  },
  overrides: Partial<Omit<ImageOverlayLayer, 'id' | 'kind' | 'src' | 'filename'>> = {}
): ImageOverlayLayer {
  return {
    id,
    kind: 'image',
    src: params.src,
    filename: params.filename,
    naturalWidth: Math.max(1, params.naturalWidth),
    naturalHeight: Math.max(1, params.naturalHeight),
    x: 0.5,
    y: 0.5,
    rotationDeg: 0,
    opacity: 1,
    widthRatio: 0.3,
    borderRadiusRatio: 0.04,
    flipX: false,
    ...overrides,
  };
}

export function moveElementOrder(
  elements: EditorElement[],
  elementId: string,
  direction: 'forward' | 'backward' | 'front' | 'back'
): EditorElement[] {
  const index = elements.findIndex((el) => el.id === elementId);
  if (index === -1) return elements;
  const copy = [...elements];
  const [target] = copy.splice(index, 1);

  if (direction === 'front') {
    copy.push(target);
  } else if (direction === 'back') {
    copy.unshift(target);
  } else if (direction === 'forward') {
    const nextIdx = Math.min(elements.length - 1, index + 1);
    copy.splice(nextIdx, 0, target);
  } else {
    const prevIdx = Math.max(0, index - 1);
    copy.splice(prevIdx, 0, target);
  }
  return copy;
}

export interface ElementPixelBox {
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotationRad: number;
}

/**
 * Estimates the unrotated pixel bounding box centered at `(cx, cy)` for hit-testing
 * and rendering selection overlays identically across preview and export sizes.
 */
export function getElementPixelBox(
  element: EditorElement,
  canvasW: number,
  canvasH: number
): ElementPixelBox {
  const minEdge = Math.max(1, Math.min(canvasW, canvasH));
  const cx = element.x * canvasW;
  const cy = element.y * canvasH;
  const rotationRad = (element.rotationDeg * Math.PI) / 180;

  if (element.kind === 'sticker') {
    const size = Math.max(16, element.sizeRatio * minEdge);
    return { cx, cy, width: size, height: size, rotationRad };
  }

  if (element.kind === 'image') {
    const w = Math.max(20, element.widthRatio * canvasW);
    const aspect = Math.max(0.1, element.naturalHeight / Math.max(1, element.naturalWidth));
    const h = Math.max(20, w * aspect);
    return { cx, cy, width: w, height: h, rotationRad };
  }

  // Text layer multi-line bounding estimate
  const lines = (element.text || ' ').split('\n');
  const fontPx = Math.max(12, element.fontSizeRatio * minEdge);
  const longestLen = Math.max(1, ...lines.map((l) => l.length));
  const width = Math.max(fontPx * 2.2, longestLen * fontPx * 0.62 + fontPx * 0.6);
  const lineHeight = fontPx * 1.24;
  const height = Math.max(lineHeight, lines.length * lineHeight + fontPx * 0.35);
  return { cx, cy, width, height, rotationRad };
}

export function getRotateHandlePosition(box: ElementPixelBox, offsetPx = 28): { x: number; y: number } {
  const localX = 0;
  const localY = -(box.height / 2 + offsetPx);
  const cos = Math.cos(box.rotationRad);
  const sin = Math.sin(box.rotationRad);
  return {
    x: box.cx + localX * cos - localY * sin,
    y: box.cy + localX * sin + localY * cos,
  };
}

export function getResizeHandlePosition(box: ElementPixelBox): { x: number; y: number } {
  const localX = box.width / 2;
  const localY = box.height / 2;
  const cos = Math.cos(box.rotationRad);
  const sin = Math.sin(box.rotationRad);
  return {
    x: box.cx + localX * cos - localY * sin,
    y: box.cy + localX * sin + localY * cos,
  };
}

/**
 * Hit-tests elements top-to-bottom (last element is frontmost) in pixel coordinates,
 * checking the selected element's rotate/resize handles first.
 */
export function hitTestEditorElement(
  elements: EditorElement[],
  px: number,
  py: number,
  canvasW: number,
  canvasH: number,
  selectedId: string | null = null
): EditorHitResult | null {
  const handleRadius = 14;

  if (selectedId) {
    const selected = elements.find((el) => el.id === selectedId);
    if (selected) {
      const box = getElementPixelBox(selected, canvasW, canvasH);
      const rotPos = getRotateHandlePosition(box);
      if (Math.hypot(px - rotPos.x, py - rotPos.y) <= handleRadius) {
        return { elementId: selected.id, handle: 'rotate' };
      }
      const resizePos = getResizeHandlePosition(box);
      if (Math.hypot(px - resizePos.x, py - resizePos.y) <= handleRadius) {
        return { elementId: selected.id, handle: 'resize-se' };
      }
    }
  }

  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    const box = getElementPixelBox(el, canvasW, canvasH);
    const dx = px - box.cx;
    const dy = py - box.cy;
    const cos = Math.cos(-box.rotationRad);
    const sin = Math.sin(-box.rotationRad);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    const pad = 8;
    if (
      Math.abs(localX) <= box.width / 2 + pad &&
      Math.abs(localY) <= box.height / 2 + pad
    ) {
      return { elementId: el.id, handle: 'body' };
    }
  }

  return null;
}

export function countEditorEdits(doc: EditorDocumentState): number {
  let count = 0;
  if (doc.transform.rotationDeg !== 0) count += 1;
  if (doc.transform.flipH) count += 1;
  if (doc.transform.flipV) count += 1;
  count += doc.strokes.length;
  count += doc.elements.length;
  return count;
}
