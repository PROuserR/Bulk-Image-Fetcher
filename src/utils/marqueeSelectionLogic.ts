export interface SelectionRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export type MarqueeModifier = 'replace' | 'add' | 'toggle';

/**
 * Normalizes any pair of start/current pointer coordinates into a non-negative axis-aligned rectangle.
 */
export function normalizeDragBox(
  startX: number,
  startY: number,
  currentX: number,
  currentY: number
): SelectionRect {
  const left = Math.min(startX, currentX);
  const right = Math.max(startX, currentX);
  const top = Math.min(startY, currentY);
  const bottom = Math.max(startY, currentY);
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

/**
 * Axis-aligned bounding box intersection check for marquee hit-testing.
 */
export function rectsIntersect(a: SelectionRect, b: SelectionRect): boolean {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

/**
 * Returns true once pointer movement exceeds the click-vs-drag deadzone.
 */
export function hasExceededDragThreshold(
  dx: number,
  dy: number,
  thresholdPx = 6
): boolean {
  return Math.hypot(dx, dy) >= thresholdPx;
}

/**
 * Computes vertical window auto-scroll speed (px per frame) when dragging near viewport top/bottom edges.
 */
export function computeAutoScrollDelta(
  clientY: number,
  viewportHeight: number,
  edgeThresholdPx = 56,
  maxStepPx = 22
): number {
  if (viewportHeight <= 0 || edgeThresholdPx <= 0) return 0;
  if (clientY < edgeThresholdPx) {
    const ratio = Math.min(1, Math.max(0, (edgeThresholdPx - clientY) / edgeThresholdPx));
    return -Math.round(Math.max(3, ratio * maxStepPx));
  }
  const distBottom = viewportHeight - clientY;
  if (distBottom < edgeThresholdPx) {
    const ratio = Math.min(1, Math.max(0, (edgeThresholdPx - distBottom) / edgeThresholdPx));
    return Math.round(Math.max(3, ratio * maxStepPx));
  }
  return 0;
}

/**
 * Resolves File Explorer marquee modifier semantics:
 * - Shift+Drag adds hits to existing selection
 * - Ctrl/Cmd+Drag toggles (XOR) hits against baseline selection
 * - Plain Drag replaces selection with enclosed hits
 */
export function resolveMarqueeModifier(mods: {
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}): MarqueeModifier {
  if (mods.shiftKey) return 'add';
  if (mods.ctrlKey || mods.metaKey) return 'toggle';
  return 'replace';
}

/**
 * Applies a live or completed marquee hit set against a baseline selection snapshot.
 */
export function applyMarqueeSelection(
  baselineIds: ReadonlySet<string>,
  hitIds: readonly string[],
  modifier: MarqueeModifier
): Set<string> {
  if (modifier === 'replace') {
    return new Set(hitIds);
  }
  const next = new Set(baselineIds);
  if (modifier === 'add') {
    for (const id of hitIds) {
      next.add(id);
    }
    return next;
  }
  // toggle (XOR against baseline)
  const hitSet = new Set(hitIds);
  for (const id of hitSet) {
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
  }
  return next;
}

export interface ExplorerClickParams {
  orderedVisibleIds: readonly string[];
  currentSelectedIds: ReadonlySet<string>;
  clickedId: string;
  anchorId: string | null;
  shiftKey: boolean;
  ctrlOrMetaKey: boolean;
}

export interface ExplorerClickResult {
  nextSelectedIds: Set<string>;
  nextAnchorId: string | null;
}

/**
 * Applies Windows File Explorer / Finder click selection rules:
 * - Shift+Click: selects contiguous range of visible matching items from anchor (or first item)
 * - Ctrl/Cmd+Shift+Click: unions contiguous range onto existing selection
 * - Normal checkbox / Ctrl+Click: toggles clicked item and sets it as the new anchor
 */
export function applyExplorerClickSelection(
  params: ExplorerClickParams
): ExplorerClickResult {
  const {
    orderedVisibleIds,
    currentSelectedIds,
    clickedId,
    anchorId,
    shiftKey,
    ctrlOrMetaKey,
  } = params;

  const clickedIdx = orderedVisibleIds.indexOf(clickedId);
  if (clickedIdx === -1) {
    return {
      nextSelectedIds: new Set(currentSelectedIds),
      nextAnchorId: anchorId,
    };
  }

  if (shiftKey) {
    const existingAnchorIdx = anchorId ? orderedVisibleIds.indexOf(anchorId) : -1;
    const startIdx = existingAnchorIdx >= 0 ? existingAnchorIdx : 0;
    const from = Math.min(startIdx, clickedIdx);
    const to = Math.max(startIdx, clickedIdx);
    const rangeSlice = orderedVisibleIds.slice(from, to + 1);
    const nextSelectedIds = ctrlOrMetaKey
      ? new Set(currentSelectedIds)
      : new Set<string>();
    for (const id of rangeSlice) {
      nextSelectedIds.add(id);
    }
    return {
      nextSelectedIds,
      nextAnchorId: orderedVisibleIds[startIdx] ?? clickedId,
    };
  }

  const nextSelectedIds = new Set(currentSelectedIds);
  if (nextSelectedIds.has(clickedId)) {
    nextSelectedIds.delete(clickedId);
  } else {
    nextSelectedIds.add(clickedId);
  }
  return {
    nextSelectedIds,
    nextAnchorId: clickedId,
  };
}

/**
 * Selects all visible matching items (replacing or adding onto existing selection).
 */
export function applySelectAllMatching(
  currentSelectedIds: ReadonlySet<string>,
  visibleIds: readonly string[],
  mode: 'replace' | 'add' = 'replace'
): Set<string> {
  if (mode === 'add') {
    const next = new Set(currentSelectedIds);
    for (const id of visibleIds) {
      next.add(id);
    }
    return next;
  }
  return new Set(visibleIds);
}

/**
 * Selector matching interactive controls and shell navigation regions where a click
 * should behave normally rather than initiating a File Explorer marquee drag.
 */
export const MARQUEE_BLOCKED_SELECTOR = [
  'aside',
  'header',
  'nav',
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'label',
  'summary',
  'code',
  'pre',
  '[role="button"]',
  '[role="tab"]',
  '[role="radio"]',
  '[role="checkbox"]',
  '[role="slider"]',
  '[role="switch"]',
  '[role="menu"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[contenteditable="true"]',
  '[data-no-marquee="true"]',
].join(', ');

export interface MarqueeStartCheckParams {
  button: number;
  isActive: boolean;
  hasVisibleContainer: boolean;
  hasVisibleItems: boolean;
  hasOpenModal: boolean;
  insideScrollbarGutter: boolean;
  matchedBlockedElement: boolean;
  isMarqueeSurfaceOptIn: boolean;
}

/**
 * Pure guard deciding whether a left mouse-down anywhere in the document may initiate
 * a File Explorer rectangular marquee selection box.
 */
export function shouldAllowMarqueeStart(params: MarqueeStartCheckParams): boolean {
  if (params.button !== 0) return false;
  if (!params.isActive || !params.hasVisibleContainer || !params.hasVisibleItems) {
    return false;
  }
  if (params.hasOpenModal || params.insideScrollbarGutter) return false;
  if (params.matchedBlockedElement && !params.isMarqueeSurfaceOptIn) {
    return false;
  }
  return true;
}

