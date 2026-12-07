'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  Brush,
  Copy,
  Crop,
  Download,
  Eraser,
  Eye,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Italic,
  Layers,
  Loader2,
  MousePointer2,
  Pencil,
  Redo2,
  RotateCcw,
  RotateCw,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Undo2,
  Wand2,
} from 'lucide-react';
import {
  BRUSH_PALETTE_SWATCHES,
  BrushStroke,
  EDITOR_FONT_OPTIONS,
  EDITOR_STICKER_CATALOG,
  EditorDocumentState,
  EditorFontFamily,
  EditorHistoryState,
  EditorStickerId,
  EditorToolMode,
  ImageOverlayLayer,
  StickerLayer,
  TextLayer,
  clampEditorAngle,
  clampNum,
  cloneEditorDocument,
  computeRotatedDimensions,
  countEditorEdits,
  createDefaultEditorDocument,
  createImageOverlayLayer,
  createInitialEditorHistory,
  createStickerLayer,
  createTextLayer,
  getElementPixelBox,
  hitTestEditorElement,
  moveElementOrder,
  normalizeCanvasPoint,
  pushEditorHistory,
  redoEditorHistory,
  rotateAngleBy,
  undoEditorHistory,
} from '../utils/imageEditorLogic';
import {
  drawVectorSticker,
  exportEditedImageBlob,
  loadHtmlImageForEditor,
  renderEditorDocumentToCanvas,
} from '../utils/canvasEditorRenderer';
import { OutputFormat, buildOutputFilename, formatBytesCompact } from '../utils/imageTransformLogic';
import { triggerBlobDownload } from '../utils/downloader';
import { ScrapedImage, classifyResolution } from '../utils/scraperLogic';
import { resolveSeededPreviewUrl } from '../utils/folderGalleryLogic';
import { PHOTO_EDITOR_RECIPES } from '../utils/imageGenUxLogic';
import { ARTISTIC_SAMPLE_COLLECTION } from '../utils/artisticGalleryAssets';

interface EditorQueueItem {
  id: string;
  filename: string;
  previewUrl: string;
  objectUrlToRevoke?: string;
  width: number;
  height: number;
  sizeBytes: number;
}

interface ImageEditorStudioProps {
  seededScrapedImages?: ScrapedImage[];
  seededSourceUrl?: string;
  onClearSeeded?: () => void;
  onNotify?: (message: string) => void;
  onSendToCropResize?: (targets: ScrapedImage[]) => void;
  onSendToFilterStudio?: (targets: ScrapedImage[]) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
  embedded?: boolean;
  unifiedToolHint?: 'rotate' | 'paint' | 'text' | 'stickers';
  externalToolMode?: EditorToolMode;
  onExternalToolModeChange?: (mode: EditorToolMode) => void;
  onItemsReady?: (items: ScrapedImage[]) => void;
}

interface StickerThumbnailProps {
  stickerId: EditorStickerId;
  color: string;
  accentColor: string;
}

const StickerThumbnail: React.FC<StickerThumbnailProps> = ({
  stickerId,
  color,
  accentColor,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const size = 44;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    drawVectorSticker(ctx, stickerId, size * 0.78, color, accentColor);
    ctx.restore();
  }, [stickerId, color, accentColor]);

  return <canvas ref={canvasRef} width={44} height={44} className="w-8 h-8 pointer-events-none" />;
};

type DragSession =
  | {
      kind: 'paint';
      stroke: BrushStroke;
    }
  | {
      kind: 'move';
      elementId: string;
      startNormX: number;
      startNormY: number;
      originX: number;
      originY: number;
    }
  | {
      kind: 'rotate';
      elementId: string;
      centerPxX: number;
      centerPxY: number;
      startPointerAngleDeg: number;
      originRotationDeg: number;
    }
  | {
      kind: 'resize';
      elementId: string;
      centerPxX: number;
      centerPxY: number;
      startDistPx: number;
      originSizeValue: number;
    };

export const ImageEditorStudio: React.FC<ImageEditorStudioProps> = ({
  seededScrapedImages = [],
  seededSourceUrl = '',
  onClearSeeded,
  onNotify,
  onSendToCropResize,
  onSendToFilterStudio,
  onStageInTray,
  embedded = false,
  unifiedToolHint,
  externalToolMode,
  onExternalToolModeChange,
  onItemsReady,
}) => {
  const [items, setItems] = useState<EditorQueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [historyMap, setHistoryMap] = useState<Record<string, EditorHistoryState>>({});
  const [internalToolMode, setInternalToolMode] = useState<EditorToolMode>('select');
  const toolMode = externalToolMode ?? internalToolMode;
  const setToolMode = useCallback(
    (next: EditorToolMode) => {
      setInternalToolMode(next);
      onExternalToolModeChange?.(next);
    },
    [onExternalToolModeChange]
  );
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);

  // Brush / Eraser Settings
  const [brushColor, setBrushColor] = useState<string>('#EF4444');
  const [brushSizePx, setBrushSizePx] = useState<number>(16);
  const [brushOpacity, setBrushOpacity] = useState<number>(95);

  // Export Settings
  const [exportFormat, setExportFormat] = useState<Exclude<OutputFormat, 'keep'>>('png');
  const [exportQuality, setExportQuality] = useState<number>(92);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [decodedImageVersion, setDecodedImageVersion] = useState<number>(0);

  // Live hover brush cursor overlay coordinates (CSS px relative to canvas wrapper)
  const [brushCursor, setBrushCursor] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });

  // Ephemeral working document while actively dragging/painting so 60fps gestures don't flood history
  const [liveDraftDoc, setLiveDraftDoc] = useState<EditorDocumentState | null>(null);
  const [isComparingOriginal, setIsComparingOriginal] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paintScratchRef = useRef<HTMLCanvasElement | null>(null);
  const baseImageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const overlayImageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const dragSessionRef = useRef<DragSession | null>(null);
  const revokableUrlsRef = useRef<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const overlayInputRef = useRef<HTMLInputElement | null>(null);
  const textTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const onClearSeededRef = useRef(onClearSeeded);
  const onItemsReadyRef = useRef(onItemsReady);
  const itemsRef = useRef<EditorQueueItem[]>(items);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    onClearSeededRef.current = onClearSeeded;
  }, [onClearSeeded]);

  useEffect(() => {
    onItemsReadyRef.current = onItemsReady;
  }, [onItemsReady]);

  useEffect(() => {
    return () => {
      for (const u of revokableUrlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const activeItem = useMemo(
    () => items.find((it) => it.id === activeId) ?? items[0] ?? null,
    [items, activeId]
  );

  const activeHistory = useMemo<EditorHistoryState>(() => {
    if (!activeItem) return createInitialEditorHistory();
    return historyMap[activeItem.id] ?? createInitialEditorHistory();
  }, [activeItem, historyMap]);

  const currentDoc = liveDraftDoc ?? activeHistory.present;

  const selectedElement = useMemo(
    () => currentDoc.elements.find((el) => el.id === selectedElementId) ?? null,
    [currentDoc.elements, selectedElementId]
  );

  // Helper to commit a full EditorDocumentState change into Undo history for active item
  const commitDoc = useCallback(
    (updater: (prev: EditorDocumentState) => EditorDocumentState) => {
      if (!activeItem) return;
      setHistoryMap((prevMap) => {
        const existing = prevMap[activeItem.id] ?? createInitialEditorHistory();
        const nextDoc = updater(existing.present);
        return {
          ...prevMap,
          [activeItem.id]: pushEditorHistory(existing, nextDoc),
        };
      });
    },
    [activeItem]
  );

  // Update element properties in-place or commit smoothly
  const updateSelectedElement = useCallback(
    (updater: (el: TextLayer | StickerLayer | ImageOverlayLayer) => TextLayer | StickerLayer | ImageOverlayLayer) => {
      if (!selectedElementId) return;
      commitDoc((doc) => ({
        ...doc,
        elements: doc.elements.map((el) => (el.id === selectedElementId ? updater(el) : el)),
      }));
    },
    [selectedElementId, commitDoc]
  );

  const handleUndo = useCallback(() => {
    if (!activeItem) return;
    setLiveDraftDoc(null);
    setHistoryMap((prevMap) => {
      const existing = prevMap[activeItem.id];
      if (!existing || existing.past.length === 0) return prevMap;
      return {
        ...prevMap,
        [activeItem.id]: undoEditorHistory(existing),
      };
    });
  }, [activeItem]);

  const handleRedo = useCallback(() => {
    if (!activeItem) return;
    setLiveDraftDoc(null);
    setHistoryMap((prevMap) => {
      const existing = prevMap[activeItem.id];
      if (!existing || existing.future.length === 0) return prevMap;
      return {
        ...prevMap,
        [activeItem.id]: redoEditorHistory(existing),
      };
    });
  }, [activeItem]);

  const handleResetDocument = useCallback(() => {
    if (!activeItem) return;
    setSelectedElementId(null);
    setLiveDraftDoc(null);
    commitDoc(() => createDefaultEditorDocument());
    onNotify?.('Reset image edits to original.');
  }, [activeItem, commitDoc, onNotify]);

  // Preload seeded images when sent from Gallery / Working Tray / AI Gen
  useEffect(() => {
    if (!seededScrapedImages || seededScrapedImages.length === 0) return;
    const stamp = Date.now();
    const seededItems: EditorQueueItem[] = seededScrapedImages.map((srcImg, i) => {
      const url = resolveSeededPreviewUrl(srcImg.fullUrl, seededSourceUrl || '');
      const fallbackName = srcImg.filename || `photo_${i + 1}.${srcImg.format || 'jpg'}`;
      return {
        id: `ed_seed_${stamp}_${i}`,
        filename: fallbackName,
        previewUrl: url,
        width: Math.max(1, srcImg.width || 1200),
        height: Math.max(1, srcImg.height || 900),
        sizeBytes: 0,
      };
    });

    setItems(seededItems);
    setActiveId(seededItems[0].id);
    setSelectedElementId(null);
    setErrorMsg(null);
    setStatusMsg(`Loaded ${seededItems.length} photo(s) into Image Editor.`);
    onClearSeededRef.current?.();
  }, [seededScrapedImages, seededSourceUrl]);

  // Decode active base image + any overlay images referenced in elements
  useEffect(() => {
    if (!activeItem) return;
    let cancelled = false;

    const cachedBase = baseImageCacheRef.current.get(activeItem.previewUrl);
    if (!cachedBase) {
      loadHtmlImageForEditor(activeItem.previewUrl)
        .then((img) => {
          if (cancelled) return;
          baseImageCacheRef.current.set(activeItem.previewUrl, img);
          const natW = Math.max(1, img.naturalWidth || img.width);
          const natH = Math.max(1, img.naturalHeight || img.height);
          setItems((prev) =>
            prev.map((it) =>
              it.id === activeItem.id ? { ...it, width: natW, height: natH } : it
            )
          );
          setDecodedImageVersion((v) => v + 1);
        })
        .catch(() => {
          if (!cancelled) {
            setErrorMsg(`Could not decode ${activeItem.filename} onto canvas.`);
          }
        });
    }

    for (const el of currentDoc.elements) {
      if (el.kind === 'image' && !overlayImageCacheRef.current.has(el.src)) {
        loadHtmlImageForEditor(el.src)
          .then((img) => {
            if (cancelled) return;
            overlayImageCacheRef.current.set(el.src, img);
            setDecodedImageVersion((v) => v + 1);
          })
          .catch(() => {
            // ignore missing overlay
          });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [activeItem, currentDoc.elements]);

  // Render preview canvas whenever document, selection, compare state, or decoded image updates
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeItem) return;
    const baseImg = baseImageCacheRef.current.get(activeItem.previewUrl);
    if (!baseImg || !baseImg.complete || baseImg.naturalWidth === 0) return;

    if (!paintScratchRef.current) {
      paintScratchRef.current = document.createElement('canvas');
    }

    const docToRender = isComparingOriginal ? createDefaultEditorDocument() : currentDoc;
    renderEditorDocumentToCanvas(baseImg, canvas, docToRender, {
      maxEdge: 1400,
      selectedElementId:
        isComparingOriginal || toolMode === 'brush' || toolMode === 'eraser'
          ? null
          : selectedElementId,
      overlayImages: overlayImageCacheRef.current,
      paintScratchCanvas: paintScratchRef.current,
    });
  }, [activeItem, currentDoc, selectedElementId, toolMode, decodedImageVersion, isComparingOriginal]);

  // Keyboard shortcuts (Ctrl+Z, Ctrl+Shift+Z, Delete) inside studio
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeItem) return;
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElementId) {
        e.preventDefault();
        commitDoc((doc) => ({
          ...doc,
          elements: doc.elements.filter((el) => el.id !== selectedElementId),
        }));
        setSelectedElementId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeItem, selectedElementId, handleUndo, handleRedo, commitDoc]);

  const handleLoadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      setErrorMsg('Please select PNG, JPEG, WebP, or SVG image files.');
      return;
    }

    setErrorMsg(null);
    const stamp = Date.now();
    const added: EditorQueueItem[] = files.map((file, i) => {
      const objUrl = URL.createObjectURL(file);
      revokableUrlsRef.current.push(objUrl);
      return {
        id: `ed_file_${stamp}_${i}`,
        filename: file.name,
        previewUrl: objUrl,
        objectUrlToRevoke: objUrl,
        width: 1200,
        height: 900,
        sizeBytes: file.size,
      };
    });

    const next = [...itemsRef.current, ...added];
    itemsRef.current = next;
    setItems(next);
    setActiveId(added[0].id);
    setSelectedElementId(null);
    setStatusMsg(`Loaded ${added.length} local photo(s).`);
    onItemsReadyRef.current?.(
      next.map((it) => ({
        id: it.id,
        thumbnailUrl: it.previewUrl,
        fullUrl: it.previewUrl,
        filename: it.filename,
        format: 'jpg',
        width: it.width,
        height: it.height,
        isUnshrunk: false,
        unshrinkMethod: 'Local Photo',
        resolutionTier: classifyResolution(it.width, it.height),
        altText: it.filename,
      }))
    );
  };

  const handleLoadSamplePhotos = () => {
    const stamp = Date.now();
    const sampleItems: EditorQueueItem[] = ARTISTIC_SAMPLE_COLLECTION.map((art, idx) => ({
      id: `ed_sample_${stamp}_${idx + 1}`,
      filename: art.filename,
      previewUrl: art.previewUrl,
      width: art.width,
      height: art.height,
      sizeBytes: art.sizeBytes,
    }));
    setErrorMsg(null);
    setItems(sampleItems);
    setActiveId(sampleItems[0].id);
    setSelectedElementId(null);
    setStatusMsg('Loaded 6 artistic studio works for editing.');
    onItemsReadyRef.current?.(
      sampleItems.map((it) => ({
        id: it.id,
        thumbnailUrl: it.previewUrl,
        fullUrl: it.previewUrl,
        filename: it.filename,
        format: 'jpg',
        width: it.width,
        height: it.height,
        isUnshrunk: false,
        unshrinkMethod: 'Sample Studio Portrait',
        resolutionTier: classifyResolution(it.width, it.height),
        altText: it.filename,
      }))
    );
    onNotify?.('Loaded 6 sample photos into Photo Editor.');
  };

  const handleInsertOverlayFiles = async (fileList: FileList | File[]) => {
    const file = Array.from(fileList).find((f) => f.type.startsWith('image/'));
    if (!file || !activeItem) return;

    const objUrl = URL.createObjectURL(file);
    revokableUrlsRef.current.push(objUrl);
    try {
      const img = await loadHtmlImageForEditor(objUrl);
      overlayImageCacheRef.current.set(objUrl, img);
      const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const count = currentDoc.elements.length;
      const layer = createImageOverlayLayer(
        id,
        {
          src: objUrl,
          filename: file.name,
          naturalWidth: img.naturalWidth || 400,
          naturalHeight: img.naturalHeight || 400,
        },
        {
          x: clampNum(0.74 - (count % 3) * 0.18, 0.22, 0.8),
          y: clampNum(0.32 + (count % 2) * 0.34, 0.24, 0.78),
        }
      );
      commitDoc((doc) => ({
        ...doc,
        elements: [...doc.elements, layer],
      }));
      setSelectedElementId(id);
      setToolMode('select');
      setStatusMsg(`Inserted "${file.name}" onto canvas.`);
      onNotify?.(`Inserted "${file.name}" onto canvas.`);
    } catch {
      setErrorMsg(`Could not load overlay image "${file.name}".`);
    }
  };

  const handleInsertQueueItemInside = async (queueItem: EditorQueueItem) => {
    if (!activeItem) return;
    try {
      const img = await loadHtmlImageForEditor(queueItem.previewUrl);
      overlayImageCacheRef.current.set(queueItem.previewUrl, img);
      const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const count = currentDoc.elements.length;
      const layer = createImageOverlayLayer(
        id,
        {
          src: queueItem.previewUrl,
          filename: queueItem.filename,
          naturalWidth: img.naturalWidth || queueItem.width,
          naturalHeight: img.naturalHeight || queueItem.height,
        },
        {
          x: clampNum(0.74 - (count % 3) * 0.18, 0.22, 0.8),
          y: clampNum(0.32 + (count % 2) * 0.34, 0.24, 0.78),
        }
      );
      commitDoc((doc) => ({
        ...doc,
        elements: [...doc.elements, layer],
      }));
      setSelectedElementId(id);
      setToolMode('select');
      onNotify?.(`Inserted "${queueItem.filename}" inside canvas.`);
    } catch {
      setErrorMsg(`Could not embed "${queueItem.filename}".`);
    }
  };

  const handleAddTextLayer = (nx?: number, ny?: number) => {
    if (!activeItem) return;
    const id = `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const count = currentDoc.elements.length;
    const layer = createTextLayer(id, {
      x: nx ?? 0.5,
      y: ny ?? clampNum(0.82 - (count % 3) * 0.26, 0.18, 0.86),
    });
    commitDoc((doc) => ({
      ...doc,
      elements: [...doc.elements, layer],
    }));
    setSelectedElementId(id);
    setToolMode('select');
    setTimeout(() => {
      textTextareaRef.current?.focus();
      textTextareaRef.current?.select();
    }, 30);
  };

  const handleAddSticker = (stickerId: EditorStickerId) => {
    if (!activeItem) return;
    const id = `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const count = currentDoc.elements.length;
    const positions = [
      { x: 0.24, y: 0.26 },
      { x: 0.76, y: 0.26 },
      { x: 0.24, y: 0.74 },
      { x: 0.76, y: 0.74 },
      { x: 0.5, y: 0.5 },
    ];
    const pos = positions[count % positions.length];
    const layer = createStickerLayer(id, stickerId, pos);
    commitDoc((doc) => ({
      ...doc,
      elements: [...doc.elements, layer],
    }));
    setSelectedElementId(id);
    setToolMode('select');
    onNotify?.(`Added ${layer.label} sticker.`);
  };

  const getCanvasPointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { px: 0, py: 0, nx: 0.5, ny: 0.5, canvasW: 1, canvasH: 1, cssX: 0, cssY: 0 };
    }
    const rect = canvas.getBoundingClientRect();
    const cssX = e.clientX - rect.left;
    const cssY = e.clientY - rect.top;
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    const px = cssX * scaleX;
    const py = cssY * scaleY;
    const norm = normalizeCanvasPoint(px / Math.max(1, canvas.width), py / Math.max(1, canvas.height));
    return {
      px,
      py,
      nx: norm.x,
      ny: norm.y,
      canvasW: canvas.width,
      canvasH: canvas.height,
      cssX,
      cssY,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeItem || !canvasRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasPointFromEvent(e);

    if (toolMode === 'text') {
      handleAddTextLayer(pt.nx, pt.ny);
      return;
    }

    if (toolMode === 'brush' || toolMode === 'eraser') {
      const rect = canvasRef.current.getBoundingClientRect();
      const maxCss = Math.max(rect.width, rect.height, 200);
      const sizeRatio = clampNum(brushSizePx / maxCss, 0.004, 0.25);

      const newStroke: BrushStroke = {
        id: `str_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        mode: toolMode,
        color: brushColor,
        opacity: brushOpacity / 100,
        sizeRatio,
        points: [{ x: pt.nx, y: pt.ny }],
      };

      const draft = cloneEditorDocument(activeHistory.present);
      draft.strokes.push(newStroke);
      dragSessionRef.current = { kind: 'paint', stroke: newStroke };
      setLiveDraftDoc(draft);
      setSelectedElementId(null);
      return;
    }

    // Select / Move / Rotate / Resize
    const hit = hitTestEditorElement(
      activeHistory.present.elements,
      pt.px,
      pt.py,
      pt.canvasW,
      pt.canvasH,
      selectedElementId
    );

    if (!hit) {
      setSelectedElementId(null);
      dragSessionRef.current = null;
      return;
    }

    setSelectedElementId(hit.elementId);
    const target = activeHistory.present.elements.find((el) => el.id === hit.elementId);
    if (!target) return;

    const box = getElementPixelBox(target, pt.canvasW, pt.canvasH);
    const draft = cloneEditorDocument(activeHistory.present);

    if (hit.handle === 'rotate') {
      const startAngle =
        (Math.atan2(pt.py - box.cy, pt.px - box.cx) * 180) / Math.PI;
      dragSessionRef.current = {
        kind: 'rotate',
        elementId: hit.elementId,
        centerPxX: box.cx,
        centerPxY: box.cy,
        startPointerAngleDeg: startAngle,
        originRotationDeg: target.rotationDeg,
      };
    } else if (hit.handle === 'resize-se') {
      const startDist = Math.max(12, Math.hypot(pt.px - box.cx, pt.py - box.cy));
      const originSize =
        target.kind === 'sticker'
          ? target.sizeRatio
          : target.kind === 'image'
            ? target.widthRatio
            : target.fontSizeRatio;
      dragSessionRef.current = {
        kind: 'resize',
        elementId: hit.elementId,
        centerPxX: box.cx,
        centerPxY: box.cy,
        startDistPx: startDist,
        originSizeValue: originSize,
      };
    } else {
      dragSessionRef.current = {
        kind: 'move',
        elementId: hit.elementId,
        startNormX: pt.nx,
        startNormY: pt.ny,
        originX: target.x,
        originY: target.y,
      };
    }
    setLiveDraftDoc(draft);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasPointFromEvent(e);
    if (toolMode === 'brush' || toolMode === 'eraser') {
      setBrushCursor({ x: pt.cssX, y: pt.cssY, visible: true });
    } else if (brushCursor.visible) {
      setBrushCursor((prev) => ({ ...prev, visible: false }));
    }

    const session = dragSessionRef.current;
    if (!session) return;

    if (session.kind === 'paint') {
      const last = session.stroke.points[session.stroke.points.length - 1];
      if (last && Math.hypot(pt.nx - last.x, pt.ny - last.y) < 0.002) {
        return;
      }
      session.stroke.points.push({ x: pt.nx, y: pt.ny });
      setLiveDraftDoc((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          strokes: prev.strokes.map((s) =>
            s.id === session.stroke.id ? { ...session.stroke, points: [...session.stroke.points] } : s
          ),
        };
      });
      return;
    }

    if (session.kind === 'move') {
      const dx = pt.nx - session.startNormX;
      const dy = pt.ny - session.startNormY;
      setLiveDraftDoc((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === session.elementId
              ? {
                  ...el,
                  x: clampNum(session.originX + dx, 0.02, 0.98),
                  y: clampNum(session.originY + dy, 0.02, 0.98),
                }
              : el
          ),
        };
      });
      return;
    }

    if (session.kind === 'rotate') {
      const currAngle =
        (Math.atan2(pt.py - session.centerPxY, pt.px - session.centerPxX) * 180) / Math.PI;
      const delta = currAngle - session.startPointerAngleDeg;
      const nextRot = clampEditorAngle(session.originRotationDeg + delta);
      setLiveDraftDoc((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === session.elementId ? { ...el, rotationDeg: nextRot } : el
          ),
        };
      });
      return;
    }

    if (session.kind === 'resize') {
      const currDist = Math.max(12, Math.hypot(pt.px - session.centerPxX, pt.py - session.centerPxY));
      const scale = currDist / session.startDistPx;
      setLiveDraftDoc((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          elements: prev.elements.map((el) => {
            if (el.id !== session.elementId) return el;
            if (el.kind === 'sticker') {
              return { ...el, sizeRatio: clampNum(session.originSizeValue * scale, 0.05, 0.95) };
            }
            if (el.kind === 'image') {
              return { ...el, widthRatio: clampNum(session.originSizeValue * scale, 0.05, 1.35) };
            }
            return { ...el, fontSizeRatio: clampNum(session.originSizeValue * scale, 0.025, 0.35) };
          }),
        };
      });
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const session = dragSessionRef.current;
    dragSessionRef.current = null;
    if (!session || !liveDraftDoc) {
      setLiveDraftDoc(null);
      return;
    }

    const committed = cloneEditorDocument(liveDraftDoc);
    setLiveDraftDoc(null);
    commitDoc(() => committed);
  };

  const renderExportToBlob = async () => {
    if (!activeItem) throw new Error('No active image loaded.');
    let baseImg = baseImageCacheRef.current.get(activeItem.previewUrl);
    if (!baseImg) {
      baseImg = await loadHtmlImageForEditor(activeItem.previewUrl);
      baseImageCacheRef.current.set(activeItem.previewUrl, baseImg);
    }
    return exportEditedImageBlob(
      baseImg,
      currentDoc,
      exportFormat,
      exportQuality,
      overlayImageCacheRef.current
    );
  };

  const handleDownloadEdited = async () => {
    if (!activeItem || isExporting) return;
    setIsExporting(true);
    setErrorMsg(null);
    try {
      const { blob, width, height } = await renderExportToBlob();
      const outName = buildOutputFilename(
        activeItem.filename,
        {
          format: exportFormat,
          quality: exportQuality,
          suffix: '_edited',
          namingTemplate: '',
          preserveSubfolders: false,
        },
        { width, height }
      );
      triggerBlobDownload(blob, outName);
      setStatusMsg(`Exported ${outName} (${width}×${height}, ${formatBytesCompact(blob.size)})`);
      onNotify?.(`Downloaded ${outName}`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export edited image.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleSendCurrentToPipeline = async (target: 'crop' | 'filters' | 'tray') => {
    if (!activeItem || isExporting) return;
    setIsExporting(true);
    setErrorMsg(null);
    try {
      const { blob, width, height } = await renderExportToBlob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to encode edited image'));
        reader.readAsDataURL(blob);
      });
      const outName = buildOutputFilename(
        activeItem.filename,
        {
          format: exportFormat,
          quality: exportQuality,
          suffix: '_edited',
          namingTemplate: '',
          preserveSubfolders: false,
        },
        { width, height }
      );
      const item: ScrapedImage = {
        id: `edited_${Date.now()}`,
        thumbnailUrl: dataUrl,
        fullUrl: dataUrl,
        filename: outName,
        format: exportFormat === 'jpeg' ? 'jpg' : exportFormat,
        width,
        height,
        isUnshrunk: false,
        unshrinkMethod: 'Photo Editor',
        resolutionTier: classifyResolution(width, height),
        altText: `Edited ${activeItem.filename}`,
      };
      if (target === 'crop') {
        onSendToCropResize?.([item]);
        onNotify?.('Applied edits and opened Crop & Resize.');
      } else if (target === 'filters') {
        onSendToFilterStudio?.([item]);
        onNotify?.('Applied edits and opened Filters & Lenses.');
      } else {
        onStageInTray?.([item]);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not prepare edited image.');
    } finally {
      setIsExporting(false);
    }
  };

  const outputDimensions = useMemo(() => {
    if (!activeItem) return { width: 0, height: 0 };
    return computeRotatedDimensions(
      activeItem.width,
      activeItem.height,
      currentDoc.transform.rotationDeg
    );
  }, [activeItem, currentDoc.transform.rotationDeg]);

  const activeEditsCount = countEditorEdits(currentDoc);
  const canUndo = activeHistory.past.length > 0;
  const canRedo = activeHistory.future.length > 0;

  return (
    <section
      aria-label="Image Editor Studio"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFiles(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFiles(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFiles(false);
        if (e.dataTransfer.files?.length) {
          void handleLoadFiles(e.dataTransfer.files);
        }
      }}
      className="space-y-5"
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) void handleLoadFiles(e.target.files);
          e.target.value = '';
        }}
        className="sr-only"
      />
      <input
        ref={overlayInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          if (e.target.files?.length) void handleInsertOverlayFiles(e.target.files);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {/* Studio Header Card (hidden when embedded in Unified Photo Editor) */}
      {!embedded && (
        <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-xl bg-blue-600/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Pencil className="w-4 h-4" />
              </span>
              <h1 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                Image Editor Studio
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
              Rotate or flip freely, paint and erase on a non-destructive layer, style custom typography, and layer crisp stickers or photos inside your frame.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111113] hover:bg-zinc-800 dark:bg-[#F4F4F6] dark:hover:bg-white text-white dark:text-[#111113] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Open Photos</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSamplePhotos}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Load Sample Photos</span>
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setItems([]);
                  setActiveId(null);
                  setSelectedElementId(null);
                  setStatusMsg(null);
                  setErrorMsg(null);
                }}
                aria-label="Clear Editor Queue"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-500 hover:text-rose-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Inline Status / Error Notice */}
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}
      {statusMsg && !errorMsg && (
        <div className="px-4 py-2 rounded-xl bg-blue-600/8 border border-blue-600/20 text-xs text-blue-700 dark:text-blue-300 flex items-center justify-between gap-2">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-[11px] opacity-70 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Empty Intake Dropzone */}
      {!activeItem ? (
        <div
          className={`fv-surface border-2 border-dashed rounded-2xl p-10 sm:p-14 text-center transition-colors ${
            isDraggingFiles
              ? 'border-blue-500 bg-blue-500/5'
              : 'border-[#E2E2DF] dark:border-white/[0.12]'
          }`}
        >
          <div className="max-w-md mx-auto space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400">
              <Brush className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]">
                Drop a photo here or open local images
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                Supports PNG, JPEG, WebP, and SVG. Rotate angles cleanly, paint freehand with an undoable eraser, style captions, or insert stickers and layered cutouts.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Select Image Files</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSamplePhotos}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/40 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Try With Studio Portraits</span>
              </button>
            </div>

            <div className="pt-4 border-t border-[#E2E2DF] dark:border-white/[0.08] text-left space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Quick Recipes
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PHOTO_EDITOR_RECIPES.map((recipe) => (
                  <button
                    key={recipe.id}
                    type="button"
                    data-testid={`editor-recipe-${recipe.id}`}
                    onClick={() => {
                      handleLoadSamplePhotos();
                      setToolMode(recipe.presetAction === 'sample-crop' ? 'brush' : 'text');
                    }}
                    className="p-3 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] hover:border-blue-500/45 text-left transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      {recipe.title}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      {recipe.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Filmstrip Queue (when multiple photos loaded) */}
          {items.length > 1 && (
            <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 overflow-x-auto">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Queue ({items.length})
              </span>
              {items.map((item) => {
                const isSelected = item.id === activeItem.id;
                const edits = historyMap[item.id] ? countEditorEdits(historyMap[item.id].present) : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveId(item.id);
                      setSelectedElementId(null);
                      setLiveDraftDoc(null);
                    }}
                    className={`relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border-2 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 dark:border-blue-500 ring-2 ring-blue-500/30'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                    title={item.filename}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.previewUrl}
                      alt={item.filename}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {edits > 0 && (
                      <span className="absolute bottom-0.5 right-0.5 px-1 py-0.2 rounded bg-blue-600 text-[9px] font-mono font-bold text-white">
                        {edits}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Main Workbench: Darkroom Canvas + Contextual Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Canvas Stage */}
            <div className="lg:col-span-8 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden">
              {/* Top Interactive Toolbar */}
              <div className="px-3.5 py-2.5 border-b border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                {/* Tool Modes: full strip standalone OR contextual sub-mode toggle when unified bar controls top tools */}
                {embedded && externalToolMode !== undefined ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {toolMode === 'brush' || toolMode === 'eraser' ? (
                      <div role="group" aria-label="Paint Mode" className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-pressed={toolMode === 'brush'}
                          onClick={() => setToolMode('brush')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            toolMode === 'brush'
                              ? 'bg-blue-600 text-white'
                              : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <Brush className="w-3.5 h-3.5" />
                          <span>Brush</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={toolMode === 'eraser'}
                          onClick={() => setToolMode('eraser')}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            toolMode === 'eraser'
                              ? 'bg-blue-600 text-white'
                              : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <Eraser className="w-3.5 h-3.5" />
                          <span>Eraser</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                        {toolMode === 'text'
                          ? 'Text Overlay Mode'
                          : toolMode === 'sticker'
                            ? 'Stickers & Cutouts Mode'
                            : 'Rotate, Flip & Layer Arrange'}
                      </span>
                    )}
                  </div>
                ) : (
                  <div role="group" aria-label="Editor Tools" className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'select', label: 'Select', icon: MousePointer2 },
                        { id: 'brush', label: 'Brush', icon: Brush },
                        { id: 'eraser', label: 'Eraser', icon: Eraser },
                        { id: 'text', label: 'Text', icon: Type },
                        { id: 'sticker', label: 'Stickers & Images', icon: Sticker },
                      ] as const
                    ).map((tool) => {
                      const Icon = tool.icon;
                      const active = toolMode === tool.id;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setToolMode(tool.id)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white'
                              : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-white/[0.1]'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Quick Rotate + Flip + Undo / Redo */}
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    aria-label="Rotate Left 90 degrees"
                    title="Rotate Left 90°"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: {
                          ...doc.transform,
                          rotationDeg: rotateAngleBy(doc.transform.rotationDeg, -90),
                        },
                      }))
                    }
                    className="w-8 h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Rotate Right 90 degrees"
                    title="Rotate Right 90°"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: {
                          ...doc.transform,
                          rotationDeg: rotateAngleBy(doc.transform.rotationDeg, 90),
                        },
                      }))
                    }
                    className="w-8 h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] cursor-pointer"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Flip Horizontal"
                    aria-pressed={currentDoc.transform.flipH}
                    title="Flip Horizontal"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: { ...doc.transform, flipH: !doc.transform.flipH },
                      }))
                    }
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                      currentDoc.transform.flipH
                        ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-[#18181D]'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Flip Vertical"
                    aria-pressed={currentDoc.transform.flipV}
                    title="Flip Vertical"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: { ...doc.transform, flipV: !doc.transform.flipV },
                      }))
                    }
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                      currentDoc.transform.flipV
                        ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-[#18181D]'
                    }`}
                  >
                    <FlipVertical2 className="w-3.5 h-3.5" />
                  </button>

                  <span className="w-px h-5 bg-[#E2E2DF] dark:bg-white/[0.08] mx-1" />

                  <button
                    type="button"
                    aria-label="Undo"
                    disabled={!canUndo}
                    onClick={handleUndo}
                    className="h-8 px-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center gap-1 text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    {activeHistory.past.length > 0 && (
                      <span className="font-mono text-[10px] tabular-nums">
                        {activeHistory.past.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Redo"
                    disabled={!canRedo}
                    onClick={handleRedo}
                    className="w-8 h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>

                  {activeEditsCount > 0 && (
                    <button
                      type="button"
                      data-testid="editor-hold-compare-btn"
                      onPointerDown={() => setIsComparingOriginal(true)}
                      onPointerUp={() => setIsComparingOriginal(false)}
                      onPointerLeave={() => setIsComparingOriginal(false)}
                      onPointerCancel={() => setIsComparingOriginal(false)}
                      onKeyDown={(e) => {
                        if (e.key === ' ' || e.key === 'Enter') {
                          e.preventDefault();
                          setIsComparingOriginal(true);
                        }
                      }}
                      onKeyUp={() => setIsComparingOriginal(false)}
                      onBlur={() => setIsComparingOriginal(false)}
                      title="Press and hold to peek at the unedited original"
                      className={`px-2.5 h-8 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap select-none cursor-pointer ${
                        isComparingOriginal
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#EEEEEC] dark:bg-[#18181D] text-[#111113] dark:text-zinc-200 hover:border-blue-500/40'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Hold to Compare</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleResetDocument}
                    disabled={activeEditsCount === 0}
                    className="px-2.5 h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-rose-500 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    Reset
                  </button>
                </div>
              </div>

              {/* Calibrated Darkroom Canvas Surface */}
              <div className="relative bg-[#09090B] min-h-[360px] sm:min-h-[480px] flex items-center justify-center p-4 sm:p-6 overflow-hidden select-none">
                {isComparingOriginal && (
                  <div className="pointer-events-none absolute top-3 left-3 z-10 px-2.5 py-1 rounded-md bg-black/75 border border-white/15 font-mono text-[10px] font-semibold uppercase tracking-wider text-white">
                    Original Preview
                  </div>
                )}
                <div className="relative inline-flex items-center justify-center max-w-full">
                  <canvas
                    ref={canvasRef}
                    data-testid="image-editor-canvas"
                    aria-label={`Interactive editing canvas for ${activeItem.filename}`}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={finishPointerDrag}
                    onPointerCancel={finishPointerDrag}
                    onPointerLeave={() =>
                      setBrushCursor((prev) => ({ ...prev, visible: false }))
                    }
                    className={`max-w-full max-h-[560px] w-auto h-auto rounded-lg shadow-2xl touch-none ${
                      toolMode === 'brush' || toolMode === 'eraser'
                        ? 'cursor-crosshair'
                        : toolMode === 'text'
                          ? 'cursor-text'
                          : 'cursor-move'
                    }`}
                  />

                  {/* Live Brush / Eraser Cursor Preview Ring */}
                  {brushCursor.visible && (toolMode === 'brush' || toolMode === 'eraser') && (
                    <div
                      aria-hidden="true"
                      style={{
                        width: `${brushSizePx}px`,
                        height: `${brushSizePx}px`,
                        left: `${brushCursor.x}px`,
                        top: `${brushCursor.y}px`,
                        transform: 'translate(-50%, -50%)',
                        borderColor: toolMode === 'eraser' ? '#F8FAFC' : brushColor,
                      }}
                      className="pointer-events-none absolute rounded-full border-2 shadow-sm opacity-85"
                    />
                  )}
                </div>
              </div>

              {/* Canvas Telemetry Footer */}
              <div className="px-4 py-2.5 border-t border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-[#111113] dark:text-zinc-200 font-semibold truncate max-w-[220px]">
                    {activeItem.filename}
                  </span>
                  <span>
                    {outputDimensions.width} × {outputDimensions.height} px
                  </span>
                  <span>Angle: {currentDoc.transform.rotationDeg}°</span>
                  <span>Edits: {activeEditsCount}</span>
                </div>
                <div className="font-sans text-[11px] text-zinc-500 dark:text-zinc-400">
                  {toolMode === 'brush' && 'Drag on canvas to paint freehand strokes'}
                  {toolMode === 'eraser' && 'Drag to erase paint strokes cleanly'}
                  {toolMode === 'text' && 'Click anywhere on canvas to drop text'}
                  {toolMode === 'select' &&
                    'Drag elements to move · Top circle rotates · Corner resizes'}
                  {toolMode === 'sticker' && 'Pick a vector sticker or insert an image inside'}
                </div>
              </div>
            </div>

            {/* Right Contextual Inspector Column */}
            <aside className="lg:col-span-4 space-y-4">
              {/* Rotation & Transform Controls */}
              {(!embedded || (unifiedToolHint ? unifiedToolHint === 'rotate' : toolMode === 'select')) && (
              <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
                    Rotate &amp; Orientation
                  </h2>
                  <span className="font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400 font-semibold">
                    {currentDoc.transform.rotationDeg}°
                  </span>
                </div>

                <div>
                  <label htmlFor="editor-angle-slider" className="sr-only">
                    Rotation Angle
                  </label>
                  <input
                    id="editor-angle-slider"
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={currentDoc.transform.rotationDeg}
                    onChange={(e) => {
                      const nextAngle = Number(e.target.value);
                      commitDoc((doc) => ({
                        ...doc,
                        transform: { ...doc.transform, rotationDeg: nextAngle },
                      }));
                    }}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-slate-400 mt-0.5">
                    <span>-180°</span>
                    <button
                      type="button"
                      onClick={() =>
                        commitDoc((doc) => ({
                          ...doc,
                          transform: { ...doc.transform, rotationDeg: 0 },
                        }))
                      }
                      className="hover:text-blue-500 cursor-pointer"
                    >
                      0° Reset
                    </button>
                    <span>+180°</span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: {
                          ...doc.transform,
                          rotationDeg: rotateAngleBy(doc.transform.rotationDeg, -90),
                        },
                      }))
                    }
                    className="py-1.5 px-2 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/40 cursor-pointer"
                  >
                    -90°
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: {
                          ...doc.transform,
                          rotationDeg: rotateAngleBy(doc.transform.rotationDeg, 90),
                        },
                      }))
                    }
                    className="py-1.5 px-2 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/40 cursor-pointer"
                  >
                    +90°
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: { ...doc.transform, flipH: !doc.transform.flipH },
                      }))
                    }
                    className={`py-1.5 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      currentDoc.transform.flipH
                        ? 'bg-blue-600/12 border-blue-500 text-blue-600 dark:text-blue-400'
                        : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-zinc-200'
                    }`}
                  >
                    Flip H
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      commitDoc((doc) => ({
                        ...doc,
                        transform: { ...doc.transform, flipV: !doc.transform.flipV },
                      }))
                    }
                    className={`py-1.5 px-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                      currentDoc.transform.flipV
                        ? 'bg-blue-600/12 border-blue-500 text-blue-600 dark:text-blue-400'
                        : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-zinc-200'
                    }`}
                  >
                    Flip V
                  </button>
                </div>

                {/* Canvas Backdrop Fill for tilted edges */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Canvas Fill
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'transparent', label: 'None', swatch: 'repeating-conic-gradient(#64748b 0% 25%, #334155 0% 50%) 50% / 8px 8px' },
                      { id: '#0B0D12', label: 'Darkroom', swatch: '#0B0D12' },
                      { id: '#FFFFFF', label: 'White', swatch: '#FFFFFF' },
                      { id: '#F5F2EB', label: 'Cream', swatch: '#F5F2EB' },
                    ].map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        title={bg.label}
                        aria-label={`Canvas fill ${bg.label}`}
                        onClick={() =>
                          commitDoc((doc) => ({
                            ...doc,
                            transform: { ...doc.transform, backdrop: bg.id },
                          }))
                        }
                        style={{ background: bg.swatch }}
                        className={`w-5 h-5 rounded-md border cursor-pointer ${
                          currentDoc.transform.backdrop === bg.id
                            ? 'border-blue-500 ring-2 ring-blue-500/40'
                            : 'border-slate-300 dark:border-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
              )}

              {/* Paint Brush & Eraser Controls */}
              {(toolMode === 'brush' || toolMode === 'eraser') && (
                <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
                      {toolMode === 'eraser' ? 'Paint Eraser' : 'Paint Brush'}
                    </h2>
                    {currentDoc.strokes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => commitDoc((doc) => ({ ...doc, strokes: [] }))}
                        className="text-[11px] font-medium text-red-500 hover:underline cursor-pointer"
                      >
                        Clear Paint ({currentDoc.strokes.length})
                      </button>
                    )}
                  </div>

                  {toolMode === 'brush' && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Color
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {BRUSH_PALETTE_SWATCHES.map((swatch) => (
                          <button
                            key={swatch}
                            type="button"
                            aria-label={`Brush color ${swatch}`}
                            onClick={() => setBrushColor(swatch)}
                            style={{ backgroundColor: swatch }}
                            className={`w-6 h-6 rounded-full border cursor-pointer ${
                              brushColor.toLowerCase() === swatch.toLowerCase()
                                ? 'border-blue-500 ring-2 ring-blue-500/40 scale-110'
                                : 'border-slate-300 dark:border-white/25'
                            }`}
                          />
                        ))}
                        <label
                          title="Custom Color"
                          className="w-6 h-6 rounded-full border border-[#E2E2DF] dark:border-white/20 overflow-hidden cursor-pointer flex items-center justify-center bg-gradient-to-tr from-red-500 via-green-400 to-blue-500"
                        >
                          <input
                            type="color"
                            aria-label="Custom brush color"
                            value={brushColor}
                            onChange={(e) => setBrushColor(e.target.value)}
                            className="opacity-0 w-full h-full cursor-pointer"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <label htmlFor="brush-size-slider" className="text-slate-600 dark:text-slate-300 font-medium">
                        Stroke Size
                      </label>
                      <span className="font-mono tabular-nums text-slate-500">{brushSizePx} px</span>
                    </div>
                    <input
                      id="brush-size-slider"
                      type="range"
                      min={2}
                      max={64}
                      value={brushSizePx}
                      onChange={(e) => setBrushSizePx(Number(e.target.value))}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>

                  {toolMode === 'brush' && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <label htmlFor="brush-opacity-slider" className="text-slate-600 dark:text-slate-300 font-medium">
                          Opacity
                        </label>
                        <span className="font-mono tabular-nums text-slate-500">{brushOpacity}%</span>
                      </div>
                      <input
                        id="brush-opacity-slider"
                        type="range"
                        min={10}
                        max={100}
                        value={brushOpacity}
                        onChange={(e) => setBrushOpacity(Number(e.target.value))}
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Text Layer Controls */}
              {(toolMode === 'text' ||
                unifiedToolHint === 'text' ||
                selectedElement?.kind === 'text') && (
                <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
                      Text Layer
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleAddTextLayer(0.5, 0.5)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Type className="w-3 h-3" />
                      <span>+ Add Text</span>
                    </button>
                  </div>

                  {selectedElement?.kind === 'text' ? (
                    <div className="space-y-3">
                      <div>
                        <label
                          htmlFor="editor-text-content"
                          className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Caption Text
                        </label>
                        <textarea
                          id="editor-text-content"
                          ref={textTextareaRef}
                          rows={2}
                          value={selectedElement.text}
                          onChange={(e) =>
                            updateSelectedElement((el) =>
                              el.kind === 'text' ? { ...el, text: e.target.value } : el
                            )
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label
                            htmlFor="editor-text-font"
                            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                          >
                            Typeface
                          </label>
                          <select
                            id="editor-text-font"
                            value={selectedElement.fontFamily}
                            onChange={(e) =>
                              updateSelectedElement((el) =>
                                el.kind === 'text'
                                  ? { ...el, fontFamily: e.target.value as EditorFontFamily }
                                  : el
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] cursor-pointer"
                          >
                            {EDITOR_FONT_OPTIONS.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-col justify-end">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Toggle Bold"
                              aria-pressed={selectedElement.bold}
                              onClick={() =>
                                updateSelectedElement((el) =>
                                  el.kind === 'text' ? { ...el, bold: !el.bold } : el
                                )
                              }
                              className={`flex-1 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                                selectedElement.bold
                                  ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                                  : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Bold className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Toggle Italic"
                              aria-pressed={selectedElement.italic}
                              onClick={() =>
                                updateSelectedElement((el) =>
                                  el.kind === 'text' ? { ...el, italic: !el.italic } : el
                                )
                              }
                              className={`flex-1 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                                selectedElement.italic
                                  ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                                  : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <Italic className="w-3.5 h-3.5" />
                            </button>
                            {(
                              [
                                { id: 'left', icon: AlignLeft },
                                { id: 'center', icon: AlignCenter },
                                { id: 'right', icon: AlignRight },
                              ] as const
                            ).map((al) => {
                              const Icon = al.icon;
                              return (
                                <button
                                  key={al.id}
                                  type="button"
                                  aria-label={`Align ${al.id}`}
                                  onClick={() =>
                                    updateSelectedElement((el) =>
                                      el.kind === 'text' ? { ...el, align: al.id } : el
                                    )
                                  }
                                  className={`flex-1 h-8 rounded-lg border flex items-center justify-center cursor-pointer ${
                                    selectedElement.align === al.id
                                      ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                                      : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  <Icon className="w-3.5 h-3.5" />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <span>Fill</span>
                          <input
                            type="color"
                            value={selectedElement.color}
                            onChange={(e) =>
                              updateSelectedElement((el) =>
                                el.kind === 'text' ? { ...el, color: e.target.value } : el
                              )
                            }
                            className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <span>Outline</span>
                          <input
                            type="color"
                            value={selectedElement.strokeColor}
                            onChange={(e) =>
                              updateSelectedElement((el) =>
                                el.kind === 'text' ? { ...el, strokeColor: e.target.value } : el
                              )
                            }
                            className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                          />
                        </label>
                        <div className="flex flex-col justify-between gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <span>Badge Box</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateSelectedElement((el) =>
                                el.kind === 'text'
                                  ? {
                                      ...el,
                                      backgroundColor: el.backgroundColor ? null : 'rgba(15, 20, 31, 0.78)',
                                    }
                                  : el
                              )
                            }
                            className={`h-8 rounded-lg border text-xs font-semibold cursor-pointer ${
                              selectedElement.backgroundColor
                                ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                                : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {selectedElement.backgroundColor ? 'On' : 'Off'}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-500">
                            <span>Font Size</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(selectedElement.fontSizeRatio * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={3}
                            max={28}
                            value={Math.round(selectedElement.fontSizeRatio * 100)}
                            onChange={(e) =>
                              updateSelectedElement((el) =>
                                el.kind === 'text'
                                  ? { ...el, fontSizeRatio: Number(e.target.value) / 100 }
                                  : el
                              )
                            }
                            className="w-full accent-blue-600 cursor-pointer"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-slate-500">
                            <span>Outline Width</span>
                            <span className="font-mono tabular-nums">{selectedElement.strokeWidth}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={10}
                            value={selectedElement.strokeWidth}
                            onChange={(e) =>
                              updateSelectedElement((el) =>
                                el.kind === 'text'
                                  ? { ...el, strokeWidth: Number(e.target.value) }
                                  : el
                              )
                            }
                            className="w-full accent-blue-600 cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Click anywhere on the canvas or press <span className="font-semibold">+ Add Text</span> to create a movable, rotatable caption layer.
                    </p>
                  )}
                </div>
              )}

              {/* Stickers & Embedded Image Picker */}
              {(toolMode === 'sticker' ||
                unifiedToolHint === 'stickers' ||
                (!embedded && toolMode === 'select')) && (
                <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
                      Stickers &amp; Insert Images
                    </h2>
                    <button
                      type="button"
                      onClick={() => overlayInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Insert Image</span>
                    </button>
                  </div>

                  {/* Crisp Vector Sticker Grid */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {EDITOR_STICKER_CATALOG.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleAddSticker(item.id)}
                        title={`Add ${item.label} sticker`}
                        aria-label={`Add ${item.label} sticker`}
                        className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/50 hover:bg-blue-600/5 transition-colors cursor-pointer"
                      >
                        <StickerThumbnail
                          stickerId={item.id}
                          color={item.defaultColor}
                          accentColor={item.defaultAccent}
                        />
                        <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-full">
                          {item.label}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Quick Embed Another Queue Photo Inside */}
                  {items.length > 1 && (
                    <div className="pt-2 border-t border-[#E2E2DF] dark:border-white/[0.08] space-y-1.5">
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Insert Queue Photo Inside Canvas
                      </span>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                        {items.map((q) => (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => void handleInsertQueueItemInside(q)}
                            title={`Insert ${q.filename} inside`}
                            className="w-10 h-10 rounded-lg overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 shrink-0 cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={q.previewUrl}
                              alt={q.filename}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Selected Sticker / Embedded Image Properties + Common Layer Actions */}
              {selectedElement && (
                <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                      {selectedElement.kind === 'text'
                        ? 'Selected Text Layer'
                        : selectedElement.kind === 'sticker'
                          ? `Sticker · ${selectedElement.label}`
                          : `Image · ${selectedElement.filename}`}
                    </h2>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Bring Forward"
                        aria-label="Bring layer forward"
                        onClick={() =>
                          commitDoc((doc) => ({
                            ...doc,
                            elements: moveElementOrder(doc.elements, selectedElement.id, 'forward'),
                          }))
                        }
                        className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Send Backward"
                        aria-label="Send layer backward"
                        onClick={() =>
                          commitDoc((doc) => ({
                            ...doc,
                            elements: moveElementOrder(doc.elements, selectedElement.id, 'backward'),
                          }))
                        }
                        className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Duplicate Layer"
                        aria-label="Duplicate selected layer"
                        onClick={() => {
                          const dupId = `${selectedElement.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
                          const clone = {
                            ...selectedElement,
                            id: dupId,
                            x: clampNum(selectedElement.x + 0.04, 0.05, 0.95),
                            y: clampNum(selectedElement.y + 0.04, 0.05, 0.95),
                          };
                          commitDoc((doc) => ({ ...doc, elements: [...doc.elements, clone] }));
                          setSelectedElementId(dupId);
                        }}
                        className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete Layer"
                        aria-label="Delete selected layer"
                        onClick={() => {
                          commitDoc((doc) => ({
                            ...doc,
                            elements: doc.elements.filter((el) => el.id !== selectedElement.id),
                          }));
                          setSelectedElementId(null);
                        }}
                        className="w-7 h-7 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] flex items-center justify-center text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {selectedElement.kind === 'sticker' && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                        <span>Primary Color</span>
                        <input
                          type="color"
                          value={selectedElement.color}
                          onChange={(e) =>
                            updateSelectedElement((el) =>
                              el.kind === 'sticker' ? { ...el, color: e.target.value } : el
                            )
                          }
                          className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-[11px] text-slate-500">
                        <span>Accent Color</span>
                        <input
                          type="color"
                          value={selectedElement.accentColor}
                          onChange={(e) =>
                            updateSelectedElement((el) =>
                              el.kind === 'sticker' ? { ...el, accentColor: e.target.value } : el
                            )
                          }
                          className="w-full h-8 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                        />
                      </label>
                    </div>
                  )}

                  {selectedElement.kind !== 'text' && (
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Size</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(
                            (selectedElement.kind === 'sticker'
                              ? selectedElement.sizeRatio
                              : selectedElement.widthRatio) * 100
                          )}
                          %
                        </span>
                      </div>
                      <input
                        type="range"
                        min={6}
                        max={85}
                        value={Math.round(
                          (selectedElement.kind === 'sticker'
                            ? selectedElement.sizeRatio
                            : selectedElement.widthRatio) * 100
                        )}
                        onChange={(e) => {
                          const ratio = Number(e.target.value) / 100;
                          updateSelectedElement((el) =>
                            el.kind === 'sticker'
                              ? { ...el, sizeRatio: ratio }
                              : el.kind === 'image'
                                ? { ...el, widthRatio: ratio }
                                : el
                          );
                        }}
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  )}

                  {selectedElement.kind === 'image' && (
                    <div className="grid grid-cols-2 gap-3 items-end">
                      <div>
                        <div className="flex justify-between text-[11px] text-slate-500">
                          <span>Corner Radius</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(selectedElement.borderRadiusRatio * 200)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={Math.round(selectedElement.borderRadiusRatio * 100)}
                          onChange={(e) =>
                            updateSelectedElement((el) =>
                              el.kind === 'image'
                                ? { ...el, borderRadiusRatio: Number(e.target.value) / 100 }
                                : el
                            )
                          }
                          className="w-full accent-blue-600 cursor-pointer"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedElement((el) =>
                            el.kind === 'image' ? { ...el, flipX: !el.flipX } : el
                          )
                        }
                        className={`h-8 rounded-lg border text-xs font-semibold cursor-pointer ${
                          selectedElement.flipX
                            ? 'border-blue-500 bg-blue-600/12 text-blue-600 dark:text-blue-400'
                            : 'border-[#E2E2DF] dark:border-white/[0.1] text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Flip Image
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Layer Angle</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(selectedElement.rotationDeg)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        value={Math.round(selectedElement.rotationDeg)}
                        onChange={(e) =>
                          updateSelectedElement((el) => ({
                            ...el,
                            rotationDeg: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Opacity</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(selectedElement.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        value={Math.round(selectedElement.opacity * 100)}
                        onChange={(e) =>
                          updateSelectedElement((el) => ({
                            ...el,
                            opacity: Number(e.target.value) / 100,
                          }))
                        }
                        className="w-full accent-blue-600 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Active Elements Layer Stack */}
              {currentDoc.elements.length > 0 && (
                <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Layers ({currentDoc.elements.length})
                    </h2>
                  </div>
                  <div className="space-y-1 max-h-36 overflow-y-auto">
                    {[...currentDoc.elements].reverse().map((el) => {
                      const isSel = el.id === selectedElementId;
                      return (
                        <button
                          key={el.id}
                          type="button"
                          onClick={() => {
                            setSelectedElementId(el.id);
                            setToolMode('select');
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isSel
                              ? 'bg-blue-600/12 border border-blue-500/40 text-blue-600 dark:text-blue-400 font-semibold'
                              : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-300 hover:bg-[#E2E2DF] dark:hover:bg-white/[0.08]'
                          }`}
                        >
                          <span className="truncate">
                            {el.kind === 'text'
                              ? `Text: ${el.text || '(empty)'}`
                              : el.kind === 'sticker'
                                ? `Sticker: ${el.label}`
                                : `Image: ${el.filename}`}
                          </span>
                          <span className="font-mono text-[10px] opacity-65 shrink-0">
                            {Math.round(el.rotationDeg)}°
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Export & Studio Handoff Card */}
              <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
                <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
                  Export Edited Photo
                </h2>

                <div className="grid grid-cols-3 gap-1.5">
                  {(['png', 'jpeg', 'webp'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setExportFormat(fmt)}
                      className={`py-1.5 rounded-lg text-xs font-mono font-semibold uppercase border cursor-pointer ${
                        exportFormat === fmt
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>

                {exportFormat !== 'png' && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-zinc-500">
                      <span>Quality</span>
                      <span className="font-mono tabular-nums">{exportQuality}%</span>
                    </div>
                    <input
                      type="range"
                      min={50}
                      max={100}
                      value={exportQuality}
                      onChange={(e) => setExportQuality(Number(e.target.value))}
                      className="w-full accent-blue-600 cursor-pointer"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleDownloadEdited()}
                  disabled={isExporting}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isExporting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isExporting ? 'Rendering...' : `Download ${exportFormat.toUpperCase()}`}
                  </span>
                </button>

                {(onSendToCropResize || onSendToFilterStudio || onStageInTray) && (
                  <div className="grid grid-cols-2 gap-2">
                    {onSendToCropResize && (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleSendCurrentToPipeline('crop')}
                        className="py-2 px-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Crop className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Apply &amp; Crop</span>
                      </button>
                    )}
                    {onSendToFilterStudio && (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleSendCurrentToPipeline('filters')}
                        className="py-2 px-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Apply &amp; Filter</span>
                      </button>
                    )}
                    {onStageInTray && (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleSendCurrentToPipeline('tray')}
                        className={`${
                          onSendToCropResize && onSendToFilterStudio ? 'col-span-2 ' : ''
                        }py-2 px-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/40 text-xs font-semibold text-[#111113] dark:text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50`}
                      >
                        <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>+ Stage in Tray</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}
    </section>
  );
};
