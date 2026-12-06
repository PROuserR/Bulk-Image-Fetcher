'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Brush,
  Eraser,
  FlipHorizontal2,
  Minus,
  PaintBucket,
  Plus,
  Redo2,
  RotateCcw,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  clampInpaintBrushSize,
  clampOutpaintPad,
  computeAlphaMaskCoverageStats,
  computeOutpaintGeometry,
  computeOutpaintPresetPadding,
  type Img2ImgEditSubMode,
  type InpaintTool,
  mapClientPointToImageCoords,
  type MaskCoverageStats,
  normalizeDragRect,
  type NormalizedRect,
  OUTPAINT_PRESET_BUTTONS,
  type OutpaintGeometry,
  type OutpaintPadding,
  type OutpaintSettings,
} from '../utils/inpaintOutpaintLogic';

export interface InpaintOutpaintCanvasHandle {
  undo: () => void;
  redo: () => void;
  clearMask: () => void;
  fillAllMask: () => void;
}

interface InpaintOutpaintCanvasProps {
  sourceDataUrl: string;
  subMode: Exclude<Img2ImgEditSubMode, 'standard'>;
  tool: InpaintTool;
  onToolChange: (tool: InpaintTool) => void;
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  invertMask: boolean;
  onInvertMaskChange: (invert: boolean) => void;
  outpaintSettings: OutpaintSettings;
  onOutpaintPaddingChange: (padding: OutpaintPadding) => void;
  onNaturalSizeDetected?: (size: { width: number; height: number }) => void;
  onInpaintMaskChange: (
    maskDataUrl: string,
    stats: MaskCoverageStats,
    naturalSize: { width: number; height: number }
  ) => void;
  onOutpaintCompositeChange: (
    compositeInitDataUrl: string,
    maskDataUrl: string,
    geometry: OutpaintGeometry
  ) => void;
}

const MAX_UNDO_HISTORY = 25;

export const InpaintOutpaintCanvas = forwardRef<
  InpaintOutpaintCanvasHandle,
  InpaintOutpaintCanvasProps
>(
  (
    {
      sourceDataUrl,
      subMode,
      tool,
      onToolChange,
      brushSize,
      onBrushSizeChange,
      invertMask,
      onInvertMaskChange,
      outpaintSettings,
      onOutpaintPaddingChange,
      onNaturalSizeDetected,
      onInpaintMaskChange,
      onOutpaintCompositeChange,
    },
    ref
  ) => {
    const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const loadedImgRef = useRef<HTMLImageElement | null>(null);
    const prevSourceUrlRef = useRef<string>('');

    const undoStackRef = useRef<ImageData[]>([]);
    const redoStackRef = useRef<ImageData[]>([]);

    const isDrawingRef = useRef<boolean>(false);
    const lastPointRef = useRef<{ x: number; y: number } | null>(null);
    const rectStartRef = useRef<{ x: number; y: number } | null>(null);
    const previewRectRef = useRef<NormalizedRect | null>(null);

    const outpaintDragRef = useRef<{
      edge: 'top' | 'bottom' | 'left' | 'right';
      startClientX: number;
      startClientY: number;
      startPadding: OutpaintPadding;
      scaleX: number;
      scaleY: number;
    } | null>(null);

    const [naturalSize, setNaturalSize] = useState<{ width: number; height: number }>({
      width: 0,
      height: 0,
    });
    const [canUndo, setCanUndo] = useState<boolean>(false);
    const [canRedo, setCanRedo] = useState<boolean>(false);
    const [maskStats, setMaskStats] = useState<MaskCoverageStats>({
      maskedPixelCount: 0,
      totalPixels: 0,
      coveragePercent: 0,
      bounds: null,
    });
    const [hoverCursor, setHoverCursor] = useState<{
      visible: boolean;
      cssX: number;
      cssY: number;
      scale: number;
    }>({ visible: false, cssX: 0, cssY: 0, scale: 1 });
    const [liveRectLabel, setLiveRectLabel] = useState<string>('');

    const onNaturalSizeDetectedRef = useRef(onNaturalSizeDetected);
    useEffect(() => {
      onNaturalSizeDetectedRef.current = onNaturalSizeDetected;
    }, [onNaturalSizeDetected]);

    const onInpaintMaskChangeRef = useRef(onInpaintMaskChange);
    useEffect(() => {
      onInpaintMaskChangeRef.current = onInpaintMaskChange;
    }, [onInpaintMaskChange]);

    const onOutpaintCompositeChangeRef = useRef(onOutpaintCompositeChange);
    useEffect(() => {
      onOutpaintCompositeChangeRef.current = onOutpaintCompositeChange;
    }, [onOutpaintCompositeChange]);

    const outpaintGeometry = useMemo(() => {
      if (naturalSize.width <= 0 || naturalSize.height <= 0) return null;
      return computeOutpaintGeometry(
        naturalSize.width,
        naturalSize.height,
        outpaintSettings.padding
      );
    }, [naturalSize.width, naturalSize.height, outpaintSettings.padding]);

    const exportBinaryMaskAndNotify = useCallback(() => {
      const maskCanvas = maskCanvasRef.current;
      if (!maskCanvas || maskCanvas.width <= 0 || maskCanvas.height <= 0) return;
      const w = maskCanvas.width;
      const h = maskCanvas.height;
      const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
      if (!mCtx) return;

      const imgData = mCtx.getImageData(0, 0, w, h);
      const stats = computeAlphaMaskCoverageStats(imgData.data, w, h);
      setMaskStats(stats);

      if (stats.maskedPixelCount === 0) {
        onInpaintMaskChangeRef.current('', stats, { width: w, height: h });
        return;
      }

      // Build opaque binary PNG mask: pure WHITE (#FFFFFF) on painted regions, BLACK (#000000) elsewhere
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = w;
      exportCanvas.height = h;
      const eCtx = exportCanvas.getContext('2d', { willReadFrequently: true });
      if (!eCtx) return;
      const outData = eCtx.createImageData(w, h);
      const src = imgData.data;
      const dst = outData.data;
      for (let i = 0; i < src.length; i += 4) {
        const isPainted = src[i + 3] >= 64;
        const val = isPainted ? 255 : 0;
        dst[i] = val;
        dst[i + 1] = val;
        dst[i + 2] = val;
        dst[i + 3] = 255;
      }
      eCtx.putImageData(outData, 0, 0);
      const dataUrl = exportCanvas.toDataURL('image/png');
      onInpaintMaskChangeRef.current(dataUrl, stats, { width: w, height: h });
    }, []);

    const renderInpaintCanvas = useCallback(() => {
      const canvas = displayCanvasRef.current;
      const img = loadedImgRef.current;
      const maskCanvas = maskCanvasRef.current;
      if (!canvas || !img || !maskCanvas || img.naturalWidth <= 0) return;

      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      // Tint masked region clearly (crimson-amber overlay matching SD WebUI, or blue-tinted keep zone if inverted)
      ctx.save();
      if (invertMask) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
        ctx.fillRect(0, 0, w, h);
        // Punch out painted area so user sees kept pixels clearly + outline
        ctx.globalCompositeOperation = 'destination-over';
      }
      const overlayCanvas = document.createElement('canvas');
      overlayCanvas.width = w;
      overlayCanvas.height = h;
      const oCtx = overlayCanvas.getContext('2d');
      if (oCtx) {
        oCtx.drawImage(maskCanvas, 0, 0);
        oCtx.globalCompositeOperation = 'source-in';
        oCtx.fillStyle = invertMask ? 'rgba(34, 197, 94, 0.42)' : 'rgba(239, 68, 68, 0.52)';
        oCtx.fillRect(0, 0, w, h);
        ctx.drawImage(overlayCanvas, 0, 0);
      }
      ctx.restore();

      // Draw live rectangle marquee preview while dragging
      const preview = previewRectRef.current;
      if (preview && (preview.width > 0 || preview.height > 0)) {
        const isErase = tool === 'eraser-rect';
        ctx.save();
        ctx.fillStyle = isErase ? 'rgba(24, 24, 29, 0.35)' : 'rgba(37, 99, 235, 0.25)';
        ctx.fillRect(preview.x, preview.y, preview.width, preview.height);
        const strokeScale = Math.max(1.5, Math.min(4, Math.max(w, h) / 360));
        ctx.lineWidth = strokeScale;
        ctx.setLineDash([strokeScale * 4, strokeScale * 3]);
        ctx.strokeStyle = isErase ? '#F4F4F6' : '#60A5FA';
        ctx.strokeRect(preview.x, preview.y, preview.width, preview.height);
        ctx.restore();
      }
    }, [invertMask, tool]);

    const renderOutpaintAndExport = useCallback(() => {
      const canvas = displayCanvasRef.current;
      const img = loadedImgRef.current;
      if (!canvas || !img || !outpaintGeometry || img.naturalWidth <= 0) return;

      const geo = outpaintGeometry;
      if (canvas.width !== geo.targetWidth || canvas.height !== geo.targetHeight) {
        canvas.width = geo.targetWidth;
        canvas.height = geo.targetHeight;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. Build clean composite canvas (used both as API init image and visual base)
      const compCanvas = document.createElement('canvas');
      compCanvas.width = geo.targetWidth;
      compCanvas.height = geo.targetHeight;
      const compCtx = compCanvas.getContext('2d');
      if (!compCtx) return;

      if (outpaintSettings.edgeFill === 'neutral-light') {
        compCtx.fillStyle = '#E5E5E2';
        compCtx.fillRect(0, 0, geo.targetWidth, geo.targetHeight);
      } else if (outpaintSettings.edgeFill === 'neutral-dark') {
        compCtx.fillStyle = '#18181D';
        compCtx.fillRect(0, 0, geo.targetWidth, geo.targetHeight);
      } else {
        // Edge-stretch blur fill (seamless ambient color continuity at outpaint seams)
        compCtx.save();
        compCtx.filter = 'blur(24px)';
        compCtx.drawImage(img, -24, -24, geo.targetWidth + 48, geo.targetHeight + 48);
        compCtx.restore();
        compCtx.fillStyle = 'rgba(15, 15, 19, 0.16)';
        compCtx.fillRect(0, 0, geo.targetWidth, geo.targetHeight);
      }

      // Stamp original image cleanly at exact offset
      compCtx.drawImage(
        img,
        geo.sourceX,
        geo.sourceY,
        geo.sourceWidth,
        geo.sourceHeight
      );

      // 2. Render interactive editor display canvas
      ctx.clearRect(0, 0, geo.targetWidth, geo.targetHeight);
      ctx.drawImage(compCanvas, 0, 0);

      // Subtle architectural hatch overlay on expanded border regions
      const hatchColor = 'rgba(37, 99, 235, 0.20)';
      ctx.fillStyle = hatchColor;
      for (const rect of geo.maskRects) {
        ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
      }

      // Dashed frame marking original image boundary
      const lineScale = Math.max(1.5, Math.min(4, Math.max(geo.targetWidth, geo.targetHeight) / 420));
      ctx.save();
      ctx.lineWidth = lineScale;
      ctx.setLineDash([lineScale * 4, lineScale * 3]);
      ctx.strokeStyle = '#60A5FA';
      ctx.strokeRect(geo.sourceX, geo.sourceY, geo.sourceWidth, geo.sourceHeight);
      ctx.restore();

      // 3. Export composite PNG & binary outpaint mask PNG
      if (!geo.hasExpansion) {
        onOutpaintCompositeChangeRef.current(sourceDataUrl, '', geo);
        return;
      }

      const maskExport = document.createElement('canvas');
      maskExport.width = geo.targetWidth;
      maskExport.height = geo.targetHeight;
      const mCtx = maskExport.getContext('2d');
      if (!mCtx) return;

      // White everywhere = outpaint region; black center = keep original pixels
      mCtx.fillStyle = '#FFFFFF';
      mCtx.fillRect(0, 0, geo.targetWidth, geo.targetHeight);

      const featherPx = Math.max(0, Math.min(48, Math.round(outpaintSettings.feather || 0)));
      const inset = Math.min(
        Math.floor(featherPx / 2),
        Math.floor(geo.sourceWidth / 4),
        Math.floor(geo.sourceHeight / 4)
      );
      mCtx.fillStyle = '#000000';
      mCtx.fillRect(
        geo.sourceX + inset,
        geo.sourceY + inset,
        Math.max(8, geo.sourceWidth - inset * 2),
        Math.max(8, geo.sourceHeight - inset * 2)
      );

      const compositeDataUrl = compCanvas.toDataURL('image/png');
      const maskDataUrl = maskExport.toDataURL('image/png');
      onOutpaintCompositeChangeRef.current(compositeDataUrl, maskDataUrl, geo);
    }, [outpaintGeometry, outpaintSettings.edgeFill, outpaintSettings.feather, sourceDataUrl]);

    // Load source image whenever sourceDataUrl changes
    useEffect(() => {
      if (!sourceDataUrl) return;
      let cancelled = false;
      const img = new window.Image();
      img.onload = () => {
        if (cancelled) return;
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        if (w <= 0 || h <= 0) return;

        loadedImgRef.current = img;
        const dimsChanged =
          !maskCanvasRef.current ||
          maskCanvasRef.current.width !== w ||
          maskCanvasRef.current.height !== h ||
          prevSourceUrlRef.current !== sourceDataUrl;

        if (dimsChanged) {
          prevSourceUrlRef.current = sourceDataUrl;
          const mCanvas = document.createElement('canvas');
          mCanvas.width = w;
          mCanvas.height = h;
          maskCanvasRef.current = mCanvas;
          undoStackRef.current = [];
          redoStackRef.current = [];
          setCanUndo(false);
          setCanRedo(false);
          setMaskStats({
            maskedPixelCount: 0,
            totalPixels: w * h,
            coveragePercent: 0,
            bounds: null,
          });
        }

        setNaturalSize({ width: w, height: h });
        onNaturalSizeDetectedRef.current?.({ width: w, height: h });
      };
      img.src = sourceDataUrl;
      return () => {
        cancelled = true;
      };
    }, [sourceDataUrl]);

    // Re-render stage whenever mode/mask/outpaint geometry updates
    useEffect(() => {
      if (naturalSize.width <= 0 || naturalSize.height <= 0) return;
      if (subMode === 'inpaint') {
        renderInpaintCanvas();
        exportBinaryMaskAndNotify();
      } else {
        renderOutpaintAndExport();
      }
    }, [
      subMode,
      naturalSize.width,
      naturalSize.height,
      renderInpaintCanvas,
      exportBinaryMaskAndNotify,
      renderOutpaintAndExport,
    ]);

    const pushUndoSnapshot = useCallback(() => {
      const mCanvas = maskCanvasRef.current;
      if (!mCanvas || mCanvas.width <= 0 || mCanvas.height <= 0) return;
      const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
      if (!mCtx) return;
      const snap = mCtx.getImageData(0, 0, mCanvas.width, mCanvas.height);
      undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_HISTORY - 1)), snap];
      redoStackRef.current = [];
      setCanUndo(true);
      setCanRedo(false);
    }, []);

    const handleUndo = useCallback(() => {
      const mCanvas = maskCanvasRef.current;
      if (!mCanvas || undoStackRef.current.length === 0) return;
      const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
      if (!mCtx) return;
      const current = mCtx.getImageData(0, 0, mCanvas.width, mCanvas.height);
      const previous = undoStackRef.current[undoStackRef.current.length - 1];
      undoStackRef.current = undoStackRef.current.slice(0, -1);
      redoStackRef.current = [...redoStackRef.current.slice(-(MAX_UNDO_HISTORY - 1)), current];
      mCtx.putImageData(previous, 0, 0);
      setCanUndo(undoStackRef.current.length > 0);
      setCanRedo(true);
      renderInpaintCanvas();
      exportBinaryMaskAndNotify();
    }, [renderInpaintCanvas, exportBinaryMaskAndNotify]);

    const handleRedo = useCallback(() => {
      const mCanvas = maskCanvasRef.current;
      if (!mCanvas || redoStackRef.current.length === 0) return;
      const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
      if (!mCtx) return;
      const current = mCtx.getImageData(0, 0, mCanvas.width, mCanvas.height);
      const next = redoStackRef.current[redoStackRef.current.length - 1];
      redoStackRef.current = redoStackRef.current.slice(0, -1);
      undoStackRef.current = [...undoStackRef.current.slice(-(MAX_UNDO_HISTORY - 1)), current];
      mCtx.putImageData(next, 0, 0);
      setCanUndo(true);
      setCanRedo(redoStackRef.current.length > 0);
      renderInpaintCanvas();
      exportBinaryMaskAndNotify();
    }, [renderInpaintCanvas, exportBinaryMaskAndNotify]);

    const handleClearMask = useCallback(() => {
      const mCanvas = maskCanvasRef.current;
      if (!mCanvas) return;
      const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
      if (!mCtx) return;
      pushUndoSnapshot();
      mCtx.clearRect(0, 0, mCanvas.width, mCanvas.height);
      renderInpaintCanvas();
      exportBinaryMaskAndNotify();
    }, [pushUndoSnapshot, renderInpaintCanvas, exportBinaryMaskAndNotify]);

    const handleFillAllMask = useCallback(() => {
      const mCanvas = maskCanvasRef.current;
      if (!mCanvas) return;
      const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
      if (!mCtx) return;
      pushUndoSnapshot();
      mCtx.fillStyle = '#FFFFFF';
      mCtx.fillRect(0, 0, mCanvas.width, mCanvas.height);
      renderInpaintCanvas();
      exportBinaryMaskAndNotify();
    }, [pushUndoSnapshot, renderInpaintCanvas, exportBinaryMaskAndNotify]);

    useImperativeHandle(
      ref,
      () => ({
        undo: handleUndo,
        redo: handleRedo,
        clearMask: handleClearMask,
        fillAllMask: handleFillAllMask,
      }),
      [handleUndo, handleRedo, handleClearMask, handleFillAllMask]
    );

    const drawBrushDot = useCallback(
      (x: number, y: number, isErase: boolean) => {
        const mCanvas = maskCanvasRef.current;
        if (!mCanvas) return;
        const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
        if (!mCtx) return;
        mCtx.save();
        mCtx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
        mCtx.fillStyle = '#FFFFFF';
        mCtx.beginPath();
        mCtx.arc(x, y, Math.max(2, brushSize / 2), 0, Math.PI * 2);
        mCtx.fill();
        mCtx.restore();
      },
      [brushSize]
    );

    const drawBrushSegment = useCallback(
      (from: { x: number; y: number }, to: { x: number; y: number }, isErase: boolean) => {
        const mCanvas = maskCanvasRef.current;
        if (!mCanvas) return;
        const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
        if (!mCtx) return;
        mCtx.save();
        mCtx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
        mCtx.strokeStyle = '#FFFFFF';
        mCtx.lineWidth = Math.max(4, brushSize);
        mCtx.lineCap = 'round';
        mCtx.lineJoin = 'round';
        mCtx.beginPath();
        mCtx.moveTo(from.x, from.y);
        mCtx.lineTo(to.x, to.y);
        mCtx.stroke();
        mCtx.restore();
      },
      [brushSize]
    );

    const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (subMode !== 'inpaint' || e.button !== 0) return;
      const canvas = displayCanvasRef.current;
      if (!canvas || canvas.width <= 0 || canvas.height <= 0) return;

      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);

      const rect = canvas.getBoundingClientRect();
      const pt = mapClientPointToImageCoords({
        clientX: e.clientX,
        clientY: e.clientY,
        rectLeft: rect.left,
        rectTop: rect.top,
        rectWidth: rect.width,
        rectHeight: rect.height,
        imageWidth: canvas.width,
        imageHeight: canvas.height,
      });

      pushUndoSnapshot();
      isDrawingRef.current = true;

      if (tool === 'rect' || tool === 'eraser-rect') {
        rectStartRef.current = pt;
        previewRectRef.current = { x: Math.round(pt.x), y: Math.round(pt.y), width: 0, height: 0 };
        setLiveRectLabel('0 × 0 px');
      } else {
        lastPointRef.current = pt;
        drawBrushDot(pt.x, pt.y, tool === 'eraser-brush');
      }

      renderInpaintCanvas();
    };

    const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = displayCanvasRef.current;
      if (!canvas || canvas.width <= 0 || canvas.height <= 0) return;
      const rect = canvas.getBoundingClientRect();
      const scale = rect.width > 0 ? rect.width / canvas.width : 1;

      setHoverCursor({
        visible: subMode === 'inpaint' && (tool === 'brush' || tool === 'eraser-brush'),
        cssX: e.clientX - rect.left,
        cssY: e.clientY - rect.top,
        scale,
      });

      if (subMode !== 'inpaint' || !isDrawingRef.current) return;

      const pt = mapClientPointToImageCoords({
        clientX: e.clientX,
        clientY: e.clientY,
        rectLeft: rect.left,
        rectTop: rect.top,
        rectWidth: rect.width,
        rectHeight: rect.height,
        imageWidth: canvas.width,
        imageHeight: canvas.height,
      });

      if (tool === 'rect' || tool === 'eraser-rect') {
        const start = rectStartRef.current ?? pt;
        const box = normalizeDragRect(start.x, start.y, pt.x, pt.y, canvas.width, canvas.height);
        previewRectRef.current = box;
        setLiveRectLabel(`${box.width} × ${box.height} px`);
      } else {
        const prev = lastPointRef.current ?? pt;
        drawBrushSegment(prev, pt, tool === 'eraser-brush');
        lastPointRef.current = pt;
      }

      renderInpaintCanvas();
    };

    const finishInpaintStroke = () => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;

      if ((tool === 'rect' || tool === 'eraser-rect') && previewRectRef.current && maskCanvasRef.current) {
        const box = previewRectRef.current;
        const mCtx = maskCanvasRef.current.getContext('2d', { willReadFrequently: true });
        if (mCtx && box.width > 0 && box.height > 0) {
          if (tool === 'eraser-rect') {
            mCtx.clearRect(box.x, box.y, box.width, box.height);
          } else {
            mCtx.fillStyle = '#FFFFFF';
            mCtx.fillRect(box.x, box.y, box.width, box.height);
          }
        }
      }

      lastPointRef.current = null;
      rectStartRef.current = null;
      previewRectRef.current = null;
      setLiveRectLabel('');
      renderInpaintCanvas();
      exportBinaryMaskAndNotify();
    };

    // Edge handle drag interactions for interactive Outpaint framing
    const startOutpaintEdgeDrag = (
      edge: 'top' | 'bottom' | 'left' | 'right',
      e: React.PointerEvent<HTMLButtonElement>
    ) => {
      const canvas = displayCanvasRef.current;
      if (!canvas || !outpaintGeometry) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      outpaintDragRef.current = {
        edge,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPadding: { ...outpaintSettings.padding },
        scaleX: rect.width > 0 ? outpaintGeometry.targetWidth / rect.width : 1,
        scaleY: rect.height > 0 ? outpaintGeometry.targetHeight / rect.height : 1,
      };
    };

    useEffect(() => {
      const handleWinMove = (e: PointerEvent) => {
        const drag = outpaintDragRef.current;
        if (!drag) return;
        const dx = (e.clientX - drag.startClientX) * drag.scaleX;
        const dy = (e.clientY - drag.startClientY) * drag.scaleY;
        const next = { ...drag.startPadding };
        if (drag.edge === 'top') next.top = clampOutpaintPad(drag.startPadding.top - dy);
        if (drag.edge === 'bottom') next.bottom = clampOutpaintPad(drag.startPadding.bottom + dy);
        if (drag.edge === 'left') next.left = clampOutpaintPad(drag.startPadding.left - dx);
        if (drag.edge === 'right') next.right = clampOutpaintPad(drag.startPadding.right + dx);
        onOutpaintPaddingChange(next);
      };
      const handleWinUp = () => {
        outpaintDragRef.current = null;
      };
      window.addEventListener('pointermove', handleWinMove);
      window.addEventListener('pointerup', handleWinUp);
      return () => {
        window.removeEventListener('pointermove', handleWinMove);
        window.removeEventListener('pointerup', handleWinUp);
      };
    }, [onOutpaintPaddingChange]);

    const cursorDiameterCss = Math.max(8, Math.round(brushSize * hoverCursor.scale));

    return (
      <div
        data-testid="inpaint-outpaint-stage"
        className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-hidden"
      >
        {/* Top Editor Toolbar */}
        <div className="px-4 py-3 border-b border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5 bg-[#F6F6F4] dark:bg-[#111115]">
          {subMode === 'inpaint' ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-[#111113] dark:text-[#F4F4F6] mr-1">
                  Inpaint Mask
                </span>
                {(
                  [
                    { id: 'brush', label: 'Brush', icon: Brush },
                    { id: 'rect', label: 'Box / Rect', icon: Square },
                    { id: 'eraser-brush', label: 'Erase', icon: Eraser },
                    { id: 'eraser-rect', label: 'Erase Box', icon: Eraser },
                  ] as Array<{ id: InpaintTool; label: string; icon: React.ComponentType<{ className?: string }> }>
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-testid={`inpaint-tool-${item.id}`}
                      aria-pressed={active}
                      onClick={() => onToolChange(item.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 hover:border-blue-500/40'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(tool === 'brush' || tool === 'eraser-brush') && (
                  <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]">
                    <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      Size
                    </span>
                    <input
                      type="range"
                      min={6}
                      max={200}
                      step={2}
                      value={brushSize}
                      onChange={(e) => onBrushSizeChange(clampInpaintBrushSize(Number(e.target.value)))}
                      aria-label="Inpaint brush size"
                      className="w-20 accent-blue-600 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6] w-9 text-right">
                      {brushSize}px
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  data-testid="inpaint-undo-btn"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  title="Undo last stroke/box"
                  className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>Undo</span>
                </button>

                <button
                  type="button"
                  data-testid="inpaint-redo-btn"
                  onClick={handleRedo}
                  disabled={!canRedo}
                  title="Redo"
                  className="h-8 px-2 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  data-testid="inpaint-invert-btn"
                  aria-pressed={invertMask}
                  onClick={() => onInvertMaskChange(!invertMask)}
                  title="Invert mask (keep painted region and edit everything outside it)"
                  className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    invertMask
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 hover:border-blue-500/40'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  <span>{invertMask ? 'Inverted' : 'Invert'}</span>
                </button>

                <button
                  type="button"
                  data-testid="inpaint-fill-all-btn"
                  onClick={handleFillAllMask}
                  title="Fill entire image mask"
                  className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 hover:border-blue-500/40 cursor-pointer"
                >
                  <PaintBucket className="w-3.5 h-3.5" />
                  <span>Fill All</span>
                </button>

                <button
                  type="button"
                  data-testid="inpaint-clear-btn"
                  onClick={handleClearMask}
                  title="Clear mask"
                  className="h-8 px-2.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.1] bg-white dark:bg-[#18181D] text-xs font-medium text-zinc-600 hover:text-red-500 dark:text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#111113] dark:text-[#F4F4F6]">
                  Outpaint Canvas Frame
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Drag any edge handle or adjust padding on the left to extend the scene
                </span>
              </div>
              {outpaintGeometry && (
                <span
                  data-testid="outpaint-dims-readout"
                  className="font-mono text-xs tabular-nums font-semibold text-blue-700 dark:text-blue-300"
                >
                  {outpaintGeometry.sourceWidth}×{outpaintGeometry.sourceHeight} →{' '}
                  {outpaintGeometry.targetWidth}×{outpaintGeometry.targetHeight} (
                  {outpaintGeometry.aspectLabel})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Interactive Stage Surface */}
        <div className="relative bg-[#141418] flex items-center justify-center p-5 pb-16 sm:p-7 sm:pb-16 min-h-[410px] select-none overflow-hidden">
          <div className="relative inline-flex items-center justify-center max-w-full">
            <canvas
              ref={displayCanvasRef}
              data-testid="inpaint-outpaint-canvas"
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={finishInpaintStroke}
              onPointerCancel={finishInpaintStroke}
              onPointerLeave={() =>
                setHoverCursor((prev) => ({ ...prev, visible: false }))
              }
              className={`max-w-full max-h-[540px] w-auto h-auto rounded-lg shadow-lg touch-none block ${
                subMode === 'inpaint'
                  ? tool === 'rect' || tool === 'eraser-rect'
                    ? 'cursor-crosshair'
                    : 'cursor-none'
                  : 'cursor-default'
              }`}
            />

            {/* Scaled Live Brush Cursor Ring */}
            {subMode === 'inpaint' && hoverCursor.visible && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute rounded-full border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
                style={{
                  left: hoverCursor.cssX,
                  top: hoverCursor.cssY,
                  width: cursorDiameterCss,
                  height: cursorDiameterCss,
                  transform: 'translate(-50%, -50%)',
                  borderColor: tool === 'eraser-brush' ? '#F4F4F6' : '#EF4444',
                  backgroundColor:
                    tool === 'eraser-brush'
                      ? 'rgba(255,255,255,0.12)'
                      : 'rgba(239,68,68,0.22)',
                }}
              />
            )}

            {/* Draggable Outpaint Edge Handles */}
            {subMode === 'outpaint' && outpaintGeometry && (
              <>
                <button
                  type="button"
                  aria-label="Drag top outpaint expansion"
                  onPointerDown={(e) => startOutpaintEdgeDrag('top', e)}
                  className="absolute -top-2.5 left-1/2 -translate-x-1/2 h-5 px-2.5 rounded-md border border-blue-400/60 bg-blue-600 hover:bg-blue-500 text-white font-mono text-[10px] tabular-nums font-bold shadow-md cursor-ns-resize flex items-center"
                >
                  +{outpaintGeometry.padding.top}px
                </button>
                <button
                  type="button"
                  aria-label="Drag bottom outpaint expansion"
                  onPointerDown={(e) => startOutpaintEdgeDrag('bottom', e)}
                  className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 h-5 px-2.5 rounded-md border border-blue-400/60 bg-blue-600 hover:bg-blue-500 text-white font-mono text-[10px] tabular-nums font-bold shadow-md cursor-ns-resize flex items-center"
                >
                  +{outpaintGeometry.padding.bottom}px
                </button>
                <button
                  type="button"
                  aria-label="Drag left outpaint expansion"
                  onPointerDown={(e) => startOutpaintEdgeDrag('left', e)}
                  className="absolute top-1/2 -left-3 -translate-y-1/2 px-1.5 py-1.5 rounded-md border border-blue-400/60 bg-blue-600 hover:bg-blue-500 text-white font-mono text-[10px] tabular-nums font-bold shadow-md cursor-ew-resize"
                >
                  +{outpaintGeometry.padding.left}
                </button>
                <button
                  type="button"
                  aria-label="Drag right outpaint expansion"
                  onPointerDown={(e) => startOutpaintEdgeDrag('right', e)}
                  className="absolute top-1/2 -right-3 -translate-y-1/2 px-1.5 py-1.5 rounded-md border border-blue-400/60 bg-blue-600 hover:bg-blue-500 text-white font-mono text-[10px] tabular-nums font-bold shadow-md cursor-ew-resize"
                >
                  +{outpaintGeometry.padding.right}
                </button>
              </>
            )}

            {/* Live Box Drag Dimension Pill */}
            {liveRectLabel && (
              <div className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-1 rounded bg-black/75 text-white font-mono text-[11px] tabular-nums">
                {liveRectLabel}
              </div>
            )}
          </div>

          {/* Floating Canvas Micro-Toolbar */}
          <div
            data-testid="canvas-floating-micro-toolbar"
            className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-20 max-w-[95%] overflow-x-auto rounded-xl border border-white/[0.14] bg-[#111114]/92 backdrop-blur-md px-2 py-1 shadow-xl flex items-center gap-1"
          >
            {subMode === 'inpaint' ? (
              <>
                {(
                  [
                    { id: 'brush', label: 'Brush', icon: Brush },
                    { id: 'rect', label: 'Box', icon: Square },
                    { id: 'eraser-brush', label: 'Erase', icon: Eraser },
                  ] as Array<{ id: InpaintTool; label: string; icon: React.ComponentType<{ className?: string }> }>
                ).map((item) => {
                  const Icon = item.icon;
                  const active = tool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onToolChange(item.id)}
                      title={item.label}
                      className={`h-7 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}

                <span aria-hidden="true" className="w-px h-4 bg-white/[0.12] mx-0.5 shrink-0" />

                <button
                  type="button"
                  onClick={() => onBrushSizeChange(clampInpaintBrushSize(brushSize - 10))}
                  aria-label="Decrease brush size"
                  className="w-6 h-7 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="font-mono text-[10px] tabular-nums text-zinc-200 w-9 text-center shrink-0">
                  {brushSize}px
                </span>
                <button
                  type="button"
                  onClick={() => onBrushSizeChange(clampInpaintBrushSize(brushSize + 10))}
                  aria-label="Increase brush size"
                  className="w-6 h-7 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>

                <span aria-hidden="true" className="w-px h-4 bg-white/[0.12] mx-0.5 shrink-0" />

                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={!canUndo}
                  aria-label="Undo brush stroke"
                  className="w-7 h-7 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={!canRedo}
                  aria-label="Redo brush stroke"
                  className="w-7 h-7 rounded-lg text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onInvertMaskChange(!invertMask)}
                  aria-pressed={invertMask}
                  className={`h-7 px-2 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                    invertMask
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-300 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  <FlipHorizontal2 className="w-3 h-3" />
                  <span>Invert</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearMask}
                  aria-label="Clear mask"
                  className="w-7 h-7 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                {OUTPAINT_PRESET_BUTTONS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      if (!naturalSize.width || !naturalSize.height) return;
                      onOutpaintPaddingChange(
                        computeOutpaintPresetPadding(
                          naturalSize.width,
                          naturalSize.height,
                          preset.id
                        )
                      );
                    }}
                    className="h-7 px-2 rounded-lg text-[11px] font-mono font-semibold text-zinc-200 hover:text-white hover:bg-blue-600/80 whitespace-nowrap cursor-pointer transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
                <span aria-hidden="true" className="w-px h-4 bg-white/[0.12] mx-0.5 shrink-0" />
                <button
                  type="button"
                  onClick={() =>
                    onOutpaintPaddingChange({
                      top: clampOutpaintPad(outpaintSettings.padding.top + 64),
                      bottom: clampOutpaintPad(outpaintSettings.padding.bottom + 64),
                      left: clampOutpaintPad(outpaintSettings.padding.left + 64),
                      right: clampOutpaintPad(outpaintSettings.padding.right + 64),
                    })
                  }
                  className="h-7 px-2 rounded-lg text-[11px] font-semibold text-blue-300 hover:bg-white/[0.08] whitespace-nowrap cursor-pointer"
                >
                  +64 All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onOutpaintPaddingChange({ top: 0, bottom: 0, left: 0, right: 0 })
                  }
                  className="h-7 px-2 rounded-lg text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-white/[0.08] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Bottom Telemetry Footer */}
        <div className="px-4 py-2.5 border-t border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#111115] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
          {subMode === 'inpaint' ? (
            <>
              <span data-testid="inpaint-mask-stats" className="font-mono tabular-nums">
                {maskStats.maskedPixelCount > 0
                  ? `Mask: ${maskStats.coveragePercent.toFixed(1)}% covered · Region ${
                      maskStats.bounds
                        ? `${maskStats.bounds.width}×${maskStats.bounds.height}`
                        : '—'
                    }${invertMask ? ' · Inverted (editing outside mask)' : ' · Editing painted region'}`
                  : 'Paint with Brush or drag Box / Rect on the image above to mask an area to inpaint.'}
              </span>
              <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                Source {naturalSize.width}×{naturalSize.height}
              </span>
            </>
          ) : (
            <>
              <span className="font-mono tabular-nums">
                {outpaintGeometry?.hasExpansion
                  ? `Expanded margins: T +${outpaintGeometry.padding.top} · B +${outpaintGeometry.padding.bottom} · L +${outpaintGeometry.padding.left} · R +${outpaintGeometry.padding.right}`
                  : 'Set Top / Bottom / Left / Right padding > 0 or pick an Outpaint preset to expand canvas.'}
              </span>
              <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                Feather {outpaintSettings.feather}px · {outpaintSettings.edgeFill}
              </span>
            </>
          )}
        </div>
      </div>
    );
  }
);

InpaintOutpaintCanvas.displayName = 'InpaintOutpaintCanvas';
