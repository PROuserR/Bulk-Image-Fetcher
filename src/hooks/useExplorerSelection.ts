'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  MARQUEE_BLOCKED_SELECTOR,
  MarqueeModifier,
  SelectionRect,
  applyExplorerClickSelection,
  applyMarqueeSelection,
  applySelectAllMatching,
  computeAutoScrollDelta,
  hasExceededDragThreshold,
  normalizeDragBox,
  rectsIntersect,
  resolveMarqueeModifier,
  shouldAllowMarqueeStart,
} from '../utils/marqueeSelectionLogic';
import { areStringSetsEqual } from '../utils/workspaceTransferHelpers';

interface UseExplorerSelectionOptions {
  orderedVisibleIds: readonly string[];
  selectedIds: Set<string>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  containerRef: React.RefObject<HTMLElement | null>;
  isActive?: boolean;
  clearOnEmptyClick?: boolean;
}

interface CachedCardDocRect {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface ActiveMarqueeSession {
  startDocX: number;
  startDocY: number;
  currentClientX: number;
  currentClientY: number;
  startedDragging: boolean;
  baselineIds: Set<string>;
  modifier: MarqueeModifier;
  targetWasCard: boolean;
  cachedRects: CachedCardDocRect[] | null;
  cachedScrollHeight: number;
}

function isContainerCurrentlyVisible(container: HTMLElement | null): boolean {
  if (!container) return false;
  if (container.closest('[hidden]')) return false;
  return container.offsetParent !== null || container.getClientRects().length > 0;
}

function measureSelectableDocRects(container: HTMLElement): CachedCardDocRect[] {
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  const rects: CachedCardDocRect[] = [];
  const cardNodes = container.querySelectorAll<HTMLElement>('[data-selectable-id]');
  for (let i = 0; i < cardNodes.length; i++) {
    const node = cardNodes[i];
    const id = node.getAttribute('data-selectable-id');
    if (!id) continue;
    const r = node.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    rects.push({
      id,
      left: r.left + scrollX,
      top: r.top + scrollY,
      right: r.right + scrollX,
      bottom: r.bottom + scrollY,
    });
  }
  return rects;
}

export function useExplorerSelection({
  orderedVisibleIds,
  selectedIds,
  setSelectedIds,
  containerRef,
  isActive = true,
  clearOnEmptyClick = true,
}: UseExplorerSelectionOptions) {
  const anchorIdRef = useRef<string | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const selectedIdsRef = useRef<Set<string>>(selectedIds);
  const visibleIdsRef = useRef<readonly string[]>(orderedVisibleIds);
  const sessionRef = useRef<ActiveMarqueeSession | null>(null);
  const rafScrollRef = useRef<number | null>(null);
  const rafMoveRef = useRef<number | null>(null);
  const pendingPointerRef = useRef<{ clientX: number; clientY: number } | null>(null);

  const [dragBox, setDragBox] = useState<SelectionRect | null>(null);
  const [activeModifier, setActiveModifier] = useState<MarqueeModifier>('replace');
  const [isDraggingMarquee, setIsDraggingMarquee] = useState<boolean>(false);

  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  useEffect(() => {
    visibleIdsRef.current = orderedVisibleIds;
  }, [orderedVisibleIds]);

  // Keep anchor valid if items get cleared or source changes
  useEffect(() => {
    if (anchorIdRef.current && !orderedVisibleIds.includes(anchorIdRef.current)) {
      anchorIdRef.current = null;
    }
  }, [orderedVisibleIds]);

  // Prevent browser blue text highlight anywhere on page while actively dragging a marquee box
  useEffect(() => {
    if (!isDraggingMarquee) return;
    document.body.classList.add('select-none');
    return () => {
      document.body.classList.remove('select-none');
    };
  }, [isDraggingMarquee]);

  const stopAutoScroll = useCallback(() => {
    if (rafScrollRef.current !== null) {
      cancelAnimationFrame(rafScrollRef.current);
      rafScrollRef.current = null;
    }
    if (rafMoveRef.current !== null) {
      cancelAnimationFrame(rafMoveRef.current);
      rafMoveRef.current = null;
    }
    pendingPointerRef.current = null;
  }, []);

  const evaluateMarqueeAtPointer = useCallback(
    (clientX: number, clientY: number) => {
      const session = sessionRef.current;
      const container = containerRef.current;
      if (!session || !container) return;

      session.currentClientX = clientX;
      session.currentClientY = clientY;

      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      const curDocX = clientX + scrollX;
      const curDocY = clientY + scrollY;
      const dx = curDocX - session.startDocX;
      const dy = curDocY - session.startDocY;

      if (!session.startedDragging) {
        if (!hasExceededDragThreshold(dx, dy, 6)) return;
        session.startedDragging = true;
        suppressNextClickRef.current = true;
        setIsDraggingMarquee(true);
        window.getSelection()?.removeAllRanges();
        session.cachedRects = measureSelectableDocRects(container);
        session.cachedScrollHeight = document.documentElement.scrollHeight;
      }

      const currentScrollHeight = document.documentElement.scrollHeight;
      if (!session.cachedRects || Math.abs(currentScrollHeight - session.cachedScrollHeight) > 8) {
        session.cachedRects = measureSelectableDocRects(container);
        session.cachedScrollHeight = currentScrollHeight;
      }

      const docRect = normalizeDragBox(
        session.startDocX,
        session.startDocY,
        curDocX,
        curDocY
      );
      const viewportRect = normalizeDragBox(
        docRect.left - scrollX,
        docRect.top - scrollY,
        docRect.right - scrollX,
        docRect.bottom - scrollY
      );

      // Hit-test against cached document-space card bounds (zero DOM layout thrashing)
      const hitIds: string[] = [];
      const cardRects = session.cachedRects;
      for (let i = 0; i < cardRects.length; i++) {
        const cr = cardRects[i];
        if (
          rectsIntersect(docRect, {
            left: cr.left,
            top: cr.top,
            right: cr.right,
            bottom: cr.bottom,
            width: cr.right - cr.left,
            height: cr.bottom - cr.top,
          })
        ) {
          hitIds.push(cr.id);
        }
      }

      const nextSelected = applyMarqueeSelection(
        session.baselineIds,
        hitIds,
        session.modifier
      );
      if (!areStringSetsEqual(selectedIdsRef.current, nextSelected)) {
        selectedIdsRef.current = nextSelected;
        setSelectedIds(nextSelected);
      }

      // Clamp rendered rectangle smoothly to viewport bounds
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const vh = document.documentElement.clientHeight || window.innerHeight;
      const clampedLeft = Math.max(0, viewportRect.left);
      const clampedTop = Math.max(0, viewportRect.top);
      const clampedRight = Math.min(vw, viewportRect.right);
      const clampedBottom = Math.min(vh, viewportRect.bottom);
      setDragBox({
        left: clampedLeft,
        top: clampedTop,
        right: clampedRight,
        bottom: clampedBottom,
        width: Math.max(0, clampedRight - clampedLeft),
        height: Math.max(0, clampedBottom - clampedTop),
      });
    },
    [containerRef, setSelectedIds]
  );

  const finishMarqueeSession = useCallback(
    (cancelled = false) => {
      stopAutoScroll();
      const session = sessionRef.current;
      sessionRef.current = null;
      setDragBox(null);
      setIsDraggingMarquee(false);

      if (!session) return;

      if (cancelled) {
        setSelectedIds(new Set(session.baselineIds));
        suppressNextClickRef.current = false;
        return;
      }

      if (session.startedDragging) {
        // Defer reset so synthetic click event emitted immediately after mouseup gets captured
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 120);
      } else if (
        clearOnEmptyClick &&
        !session.targetWasCard &&
        session.modifier === 'replace' &&
        selectedIdsRef.current.size > 0
      ) {
        setSelectedIds(new Set());
        anchorIdRef.current = null;
      }
    },
    [clearOnEmptyClick, setSelectedIds, stopAutoScroll]
  );

  // Global document marquee initiation so users can drag-select starting ANYWHERE on the page
  // outside the image grid (margins, empty whitespace, above/below panels) just like File Explorer.
  useEffect(() => {
    if (!isActive) return;

    let activeMoveCleanup: (() => void) | null = null;

    const onWindowClickCapture = (clickEvent: MouseEvent) => {
      if (suppressNextClickRef.current) {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        suppressNextClickRef.current = false;
      }
    };

    const onDocumentMouseDown = (e: MouseEvent) => {
      if (sessionRef.current) return;
      const container = containerRef.current;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const blockedAncestor = target.closest(MARQUEE_BLOCKED_SELECTOR);
      const docEl = document.documentElement;
      const insideScrollbarGutter =
        e.clientX >= (docEl.clientWidth || window.innerWidth) ||
        e.clientY >= (docEl.clientHeight || window.innerHeight);

      const allowed = shouldAllowMarqueeStart({
        button: e.button,
        isActive,
        hasVisibleContainer: isContainerCurrentlyVisible(container),
        hasVisibleItems: visibleIdsRef.current.length > 0,
        hasOpenModal: Boolean(document.querySelector('[aria-modal="true"]')),
        insideScrollbarGutter,
        matchedBlockedElement: Boolean(blockedAncestor),
        isMarqueeSurfaceOptIn:
          blockedAncestor?.getAttribute('data-marquee-surface') === 'true',
      });
      if (!allowed) return;

      const insideCard = Boolean(target.closest('[data-selectable-id]'));
      const modifier = resolveMarqueeModifier({
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
      });

      sessionRef.current = {
        startDocX: e.clientX + window.scrollX,
        startDocY: e.clientY + window.scrollY,
        currentClientX: e.clientX,
        currentClientY: e.clientY,
        startedDragging: false,
        baselineIds: new Set(selectedIdsRef.current),
        modifier,
        targetWasCard: insideCard,
        cachedRects: null,
        cachedScrollHeight: 0,
      };
      setActiveModifier(modifier);

      const startAutoScrollTick = () => {
        const s = sessionRef.current;
        if (!s) return;
        if (s.startedDragging) {
          const deltaY = computeAutoScrollDelta(s.currentClientY, window.innerHeight);
          if (deltaY !== 0) {
            window.scrollBy(0, deltaY);
            evaluateMarqueeAtPointer(s.currentClientX, s.currentClientY);
          }
        }
        rafScrollRef.current = requestAnimationFrame(startAutoScrollTick);
      };

      const onWindowMouseMove = (moveEvent: MouseEvent) => {
        const activeSession = sessionRef.current;
        if (!activeSession) return;
        const nextModifier = resolveMarqueeModifier({
          shiftKey: moveEvent.shiftKey,
          ctrlKey: moveEvent.ctrlKey,
          metaKey: moveEvent.metaKey,
        });
        if (nextModifier !== activeSession.modifier) {
          activeSession.modifier = nextModifier;
          setActiveModifier(nextModifier);
        }
        pendingPointerRef.current = {
          clientX: moveEvent.clientX,
          clientY: moveEvent.clientY,
        };
        if (rafMoveRef.current === null) {
          rafMoveRef.current = requestAnimationFrame(() => {
            rafMoveRef.current = null;
            const latest = pendingPointerRef.current;
            if (!latest || !sessionRef.current) return;
            evaluateMarqueeAtPointer(latest.clientX, latest.clientY);
            if (sessionRef.current.startedDragging && rafScrollRef.current === null) {
              rafScrollRef.current = requestAnimationFrame(startAutoScrollTick);
            }
          });
        }
      };

      const cleanupListeners = () => {
        window.removeEventListener('mousemove', onWindowMouseMove);
        window.removeEventListener('mouseup', onWindowMouseUp);
        window.removeEventListener('blur', onWindowBlur);
        activeMoveCleanup = null;
      };

      const onWindowMouseUp = () => {
        cleanupListeners();
        finishMarqueeSession(false);
      };

      const onWindowBlur = () => {
        cleanupListeners();
        finishMarqueeSession(true);
      };

      activeMoveCleanup = cleanupListeners;
      window.addEventListener('mousemove', onWindowMouseMove);
      window.addEventListener('mouseup', onWindowMouseUp);
      window.addEventListener('blur', onWindowBlur);
    };

    document.addEventListener('mousedown', onDocumentMouseDown);
    window.addEventListener('click', onWindowClickCapture, true);
    return () => {
      document.removeEventListener('mousedown', onDocumentMouseDown);
      window.removeEventListener('click', onWindowClickCapture, true);
      activeMoveCleanup?.();
    };
  }, [containerRef, evaluateMarqueeAtPointer, finishMarqueeSession, isActive]);

  // Kept for backwards compatibility with container props; global listener now handles full viewport
  const handleContainerMouseDown = useCallback((_e: React.MouseEvent<HTMLElement>) => {
    // Handled globally on document mousedown so drags can start anywhere outside the image grid
  }, []);

  const handleContainerClickCapture = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = false;
    }
  }, []);

  const handleExplorerItemClick = useCallback(
    (
      clickedId: string,
      e: Pick<MouseEvent | React.MouseEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>
    ) => {
      const result = applyExplorerClickSelection({
        orderedVisibleIds: visibleIdsRef.current,
        currentSelectedIds: selectedIdsRef.current,
        clickedId,
        anchorId: anchorIdRef.current,
        shiftKey: Boolean(e.shiftKey),
        ctrlOrMetaKey: Boolean(e.ctrlKey || e.metaKey),
      });
      anchorIdRef.current = result.nextAnchorId;
      setSelectedIds(result.nextSelectedIds);
    },
    [setSelectedIds]
  );

  // File Explorer keyboard shortcuts: Ctrl/Cmd+A (select matching), Ctrl+Shift+A (add matching), Escape (clear)
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const container = containerRef.current;
      if (!isContainerCurrentlyVisible(container)) return;

      // Never intercept when typing in inputs or when a modal/dialog is open
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditable) return;

      if (document.querySelector('[aria-modal="true"]')) {
        return;
      }

      const keyLower = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && keyLower === 'a') {
        const visibleIds = visibleIdsRef.current;
        if (visibleIds.length === 0) return;
        e.preventDefault();
        setSelectedIds((prev) =>
          applySelectAllMatching(prev, visibleIds, e.shiftKey ? 'add' : 'replace')
        );
        anchorIdRef.current = visibleIds[0] ?? null;
        return;
      }

      if (e.key === 'Escape') {
        if (sessionRef.current?.startedDragging) {
          e.preventDefault();
          finishMarqueeSession(true);
        } else if (selectedIdsRef.current.size > 0) {
          e.preventDefault();
          setSelectedIds(new Set());
          anchorIdRef.current = null;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [containerRef, finishMarqueeSession, isActive, setSelectedIds]);

  return {
    dragBox,
    activeModifier,
    isDraggingMarquee,
    handleContainerMouseDown,
    handleContainerClickCapture,
    handleExplorerItemClick,
  };
}
