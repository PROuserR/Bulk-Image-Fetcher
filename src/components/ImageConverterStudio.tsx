'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Download,
  FileArchive,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CONVERTER_SCALE_OPTIONS,
  ICO_SIZE_OPTIONS,
  IMAGE_CONVERTER_FORMATS,
  buildConvertedFilename,
  computeConverterTargetDimensions,
  computeFormatSizeDelta,
  detectImageFormatFromFilenameOrMime,
  getConverterFormatMeta,
  type ConverterResolutionMode,
  type ConvertibleImageFormat,
  type IcoIconSize,
} from '../utils/imageConverterLogic';
import {
  convertImageAsset,
  type ConvertedImageResult,
} from '../utils/browserImageConverter';
import { formatBytesCompact } from '../utils/imageTransformLogic';
import { triggerBlobDownload } from '../utils/downloader';
import { ScrapedImage, classifyResolution } from '../utils/scraperLogic';

export interface ConverterQueueItem {
  id: string;
  filename: string;
  sourceUrl: string;
  sourceFile?: File;
  sourceFormat: string;
  width: number;
  height: number;
  sizeBytes: number;
  isObjectUrl: boolean;
}

interface ImageConverterStudioProps {
  seededScrapedImages?: ScrapedImage[];
  onClearSeeded?: () => void;
  onNotify?: (message: string) => void;
  onItemsReady?: (items: ScrapedImage[]) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
  onLoadSamplePhotos?: () => void;
}

function probeFileDimensions(
  url: string,
  fallbackW = 1200,
  fallbackH = 900
): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: Math.max(1, img.naturalWidth || img.width || fallbackW),
        height: Math.max(1, img.naturalHeight || img.height || fallbackH),
      });
    img.onerror = () => resolve({ width: fallbackW, height: fallbackH });
    img.src = url;
  });
}

function toScrapedFormat(raw: string): ScrapedImage['format'] {
  const lower = (raw || '').toLowerCase();
  if (lower === 'jpeg' || lower === 'jpg') return 'jpg';
  if (lower === 'png' || lower === 'webp' || lower === 'avif' || lower === 'gif' || lower === 'svg') {
    return lower;
  }
  return 'other';
}

function toScrapedImage(item: ConverterQueueItem): ScrapedImage {
  return {
    id: item.id,
    thumbnailUrl: item.sourceUrl,
    fullUrl: item.sourceUrl,
    filename: item.filename,
    format: toScrapedFormat(item.sourceFormat),
    width: item.width,
    height: item.height,
    isUnshrunk: false,
    unshrinkMethod: 'Format Converter',
    resolutionTier: classifyResolution(item.width, item.height),
    altText: item.filename,
  };
}

export const ImageConverterStudio: React.FC<ImageConverterStudioProps> = ({
  seededScrapedImages = [],
  onClearSeeded,
  onNotify,
  onItemsReady,
  onStageInTray,
  onLoadSamplePhotos,
}) => {
  const [queue, setQueue] = useState<ConverterQueueItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [targetFormat, setTargetFormat] = useState<ConvertibleImageFormat>('webp');
  const [quality, setQuality] = useState<number>(90);
  const [lossless, setLossless] = useState<boolean>(false);
  const [matteColor, setMatteColor] = useState<string>('#FFFFFF');
  const [icoSize, setIcoSize] = useState<IcoIconSize>(256);
  const [resolutionMode, setResolutionMode] = useState<ConverterResolutionMode>('original');
  const [customMethod, setCustomMethod] = useState<'pixels' | 'scale'>('pixels');
  const [scalePercent, setScalePercent] = useState<number>(100);
  const [customWidth, setCustomWidth] = useState<number>(1200);
  const [customHeight, setCustomHeight] = useState<number>(900);
  const [lockAspectRatio, setLockAspectRatio] = useState<boolean>(true);
  const [filenameSuffix, setFilenameSuffix] = useState<string>('');

  const [resultsById, setResultsById] = useState<Record<string, ConvertedImageResult>>({});
  const [previewView, setPreviewView] = useState<'converted' | 'original'>('converted');
  const [isConverting, setIsConverting] = useState<boolean>(false);
  const [isBatchZipping, setIsBatchZipping] = useState<boolean>(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const queueRef = useRef<ConverterQueueItem[]>([]);
  const revokableUrlsRef = useRef<string[]>([]);
  const onClearSeededRef = useRef(onClearSeeded);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    onClearSeededRef.current = onClearSeeded;
  }, [onClearSeeded]);

  useEffect(() => {
    const revokableUrls = revokableUrlsRef.current;
    return () => {
      for (const u of revokableUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Load seeded images from Photo Editor / Gallery / Tray / Capture
  useEffect(() => {
    if (!seededScrapedImages || seededScrapedImages.length === 0) return;
    const mapped: ConverterQueueItem[] = seededScrapedImages.map((img, idx) => ({
      id: `conv_seed_${img.id || idx}_${Date.now()}`,
      filename: img.filename || `image_${idx + 1}.jpg`,
      sourceUrl: img.fullUrl || img.thumbnailUrl,
      sourceFormat: detectImageFormatFromFilenameOrMime(
        img.filename || '',
        img.format ? `image/${img.format}` : undefined
      ),
      width: Math.max(1, img.width || 1200),
      height: Math.max(1, img.height || 900),
      sizeBytes: 0,
      isObjectUrl: false,
    }));
    queueRef.current = mapped;
    setQueue(mapped);
    setActiveId(mapped[0]?.id ?? null);
    if (mapped[0]) {
      setCustomWidth(mapped[0].width);
      setCustomHeight(mapped[0].height);
    }
    setResultsById({});
    setErrorMsg(null);
    onClearSeededRef.current?.();
  }, [seededScrapedImages]);

  const activeItem = useMemo(
    () => queue.find((it) => it.id === activeId) ?? queue[0] ?? null,
    [queue, activeId]
  );

  const resolvedTargetDims = useMemo(() => {
    const srcW = activeItem?.width || 1200;
    const srcH = activeItem?.height || 900;
    if (resolutionMode === 'original') {
      return { width: srcW, height: srcH };
    }
    if (customMethod === 'scale') {
      return computeConverterTargetDimensions({
        sourceWidth: srcW,
        sourceHeight: srcH,
        scalePercent,
      });
    }
    return computeConverterTargetDimensions({
      sourceWidth: srcW,
      sourceHeight: srcH,
      resolutionMode: 'custom',
      customWidth,
      customHeight,
    });
  }, [
    activeItem?.width,
    activeItem?.height,
    resolutionMode,
    customMethod,
    scalePercent,
    customWidth,
    customHeight,
  ]);

  const activeResult = activeItem ? resultsById[activeItem.id] ?? null : null;
  const selectedMeta = useMemo(() => getConverterFormatMeta(targetFormat), [targetFormat]);

  const addLocalFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => {
        if (f.type && f.type.startsWith('image/')) return true;
        return /\.(jpe?g|png|webp|avif|gif|bmp|ico|tiff?|svg|heic|heif)$/i.test(f.name);
      });
      if (files.length === 0) {
        setErrorMsg('Select one or more image files (PNG, JPEG, WebP, AVIF, GIF, BMP, ICO, TIFF, SVG).');
        return;
      }

      setErrorMsg(null);
      const stamp = Date.now();
      const additions: ConverterQueueItem[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const objUrl = URL.createObjectURL(file);
        revokableUrlsRef.current.push(objUrl);
        const dims = await probeFileDimensions(objUrl);
        additions.push({
          id: `conv_file_${stamp}_${i}`,
          filename: file.name || `image_${i + 1}.png`,
          sourceUrl: objUrl,
          sourceFile: file,
          sourceFormat: detectImageFormatFromFilenameOrMime(file.name, file.type),
          width: dims.width,
          height: dims.height,
          sizeBytes: file.size,
          isObjectUrl: true,
        });
      }

      const hadEmptyQueue = queueRef.current.length === 0;
      const next = [...queueRef.current, ...additions];
      queueRef.current = next;
      setQueue(next);
      setActiveId(additions[0].id);
      if (hadEmptyQueue && additions[0]) {
        setCustomWidth(additions[0].width);
        setCustomHeight(additions[0].height);
      }
      onItemsReady?.(next.map(toScrapedImage));
      onNotify?.(
        `Added ${additions.length} image${additions.length === 1 ? '' : 's'} to Format Converter.`
      );
    },
    [onItemsReady, onNotify]
  );

  // Support Ctrl+V image paste while Format Converter is visible
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        void addLocalFiles(imageFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addLocalFiles]);

  const handleConvertActive = async () => {
    if (!activeItem || isConverting || isBatchZipping) return;
    setIsConverting(true);
    setErrorMsg(null);
    setProgressLabel(`Converting ${activeItem.filename} to ${selectedMeta.label}...`);
    try {
      const converted = await convertImageAsset({
        sourceUrl: activeItem.sourceUrl,
        sourceFile: activeItem.sourceFile,
        filename: activeItem.filename,
        targetFormat,
        quality,
        lossless,
        matteColor,
        icoSize,
        scalePercent: resolutionMode === 'custom' && customMethod === 'scale' ? scalePercent : 100,
        resolutionMode:
          resolutionMode === 'original'
            ? 'original'
            : customMethod === 'pixels'
              ? 'custom'
              : undefined,
        customWidth:
          resolutionMode === 'custom' && customMethod === 'pixels' ? customWidth : undefined,
        customHeight:
          resolutionMode === 'custom' && customMethod === 'pixels' ? customHeight : undefined,
        suffix: filenameSuffix,
      });
      revokableUrlsRef.current.push(converted.previewUrl);

      setResultsById((prev) => ({
        ...prev,
        [activeItem.id]: converted,
      }));
      if (converted.originalSizeBytes > 0 && activeItem.sizeBytes === 0) {
        setQueue((prev) =>
          prev.map((it) =>
            it.id === activeItem.id
              ? {
                  ...it,
                  sizeBytes: converted.originalSizeBytes,
                  width: converted.sourceWidth || it.width,
                  height: converted.sourceHeight || it.height,
                }
              : it
          )
        );
      }
      setPreviewView('converted');
      onNotify?.(
        `Converted ${activeItem.filename} → ${converted.filename} (${formatBytesCompact(converted.sizeBytes)}).`
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to convert image format.';
      setErrorMsg(message);
    } finally {
      setIsConverting(false);
      setProgressLabel(null);
    }
  };

  const handleBatchConvertAndZip = async () => {
    if (queue.length === 0 || isConverting || isBatchZipping) return;
    setIsBatchZipping(true);
    setErrorMsg(null);

    try {
      const zip = new JSZip();
      const usedNames = new Set<string>();
      const newResults: Record<string, ConvertedImageResult> = {};

      for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        setProgressLabel(
          `Converting ${i + 1} of ${queue.length}: ${item.filename} → ${selectedMeta.label}`
        );
        const converted = await convertImageAsset({
          sourceUrl: item.sourceUrl,
          sourceFile: item.sourceFile,
          filename: item.filename,
          targetFormat,
          quality,
          lossless,
          matteColor,
          icoSize,
          scalePercent: resolutionMode === 'custom' && customMethod === 'scale' ? scalePercent : 100,
          resolutionMode:
            resolutionMode === 'original'
              ? 'original'
              : customMethod === 'pixels'
                ? 'custom'
                : undefined,
          customWidth:
            resolutionMode === 'custom' && customMethod === 'pixels' ? customWidth : undefined,
          customHeight:
            resolutionMode === 'custom' && customMethod === 'pixels' ? customHeight : undefined,
          suffix: filenameSuffix,
        });
        revokableUrlsRef.current.push(converted.previewUrl);
        newResults[item.id] = converted;

        let outName = converted.filename;
        if (usedNames.has(outName)) {
          const dotIdx = outName.lastIndexOf('.');
          const stem = dotIdx > 0 ? outName.slice(0, dotIdx) : outName;
          const ext = dotIdx > 0 ? outName.slice(dotIdx) : '';
          let counter = 2;
          while (usedNames.has(`${stem}_${counter}${ext}`)) counter++;
          outName = `${stem}_${counter}${ext}`;
        }
        usedNames.add(outName);
        zip.file(outName, converted.blob);
      }

      setResultsById((prev) => ({ ...prev, ...newResults }));
      setProgressLabel('Packaging ZIP archive...');
      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      const archiveName = `converted_${selectedMeta.extension}_${Date.now()}.zip`;
      triggerBlobDownload(zipBlob, archiveName);
      onNotify?.(
        `Converted ${queue.length} image${queue.length === 1 ? '' : 's'} to ${selectedMeta.label} and downloaded ${archiveName}.`
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Batch format conversion failed.';
      setErrorMsg(message);
    } finally {
      setIsBatchZipping(false);
      setProgressLabel(null);
    }
  };

  const handleDownloadActiveConverted = () => {
    if (!activeResult) return;
    triggerBlobDownload(activeResult.blob, activeResult.filename);
    onNotify?.(`Downloaded ${activeResult.filename} (${formatBytesCompact(activeResult.sizeBytes)}).`);
  };

  const handleStageConvertedInTray = () => {
    if (!activeResult || !onStageInTray) return;
    onStageInTray([
      {
        id: `conv_tray_${Date.now()}`,
        thumbnailUrl: activeResult.previewUrl,
        fullUrl: activeResult.previewUrl,
        filename: activeResult.filename,
        format: toScrapedFormat(activeResult.format),
        width: activeResult.width,
        height: activeResult.height,
        isUnshrunk: false,
        unshrinkMethod: `Converted to ${selectedMeta.label}`,
        resolutionTier: classifyResolution(activeResult.width, activeResult.height),
        altText: activeResult.filename,
      },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    const next = queueRef.current.filter((it) => it.id !== id);
    queueRef.current = next;
    setQueue(next);
    if (activeId === id) {
      setActiveId(next[0]?.id ?? null);
    }
    setResultsById((prev) => {
      const updated = { ...prev };
      delete updated[id];
      return updated;
    });
  };

  const handleClearQueue = () => {
    queueRef.current = [];
    setQueue([]);
    setActiveId(null);
    setResultsById({});
    setErrorMsg(null);
  };

  const activeDelta = activeResult
    ? computeFormatSizeDelta(
        activeResult.originalSizeBytes || activeItem?.sizeBytes || 0,
        activeResult.sizeBytes
      )
    : null;

  const expectedOutFilename = activeItem
    ? buildConvertedFilename(activeItem.filename, targetFormat, filenameSuffix)
    : `output.${selectedMeta.extension}`;

  const previewCanRenderInImg =
    previewView === 'original' || !activeResult || activeResult.format !== 'tiff';

  return (
    <div
      aria-label="Image Format Converter Studio"
      data-testid="image-converter-studio"
      className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif,.tiff,.tif,.avif,.bmp,.ico,.webp,.svg"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) void addLocalFiles(e.target.files);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {/* Left Column: Input Source + Target Format + Format Options + Actions */}
      <div className="lg:col-span-5 xl:col-span-4 space-y-4">
        {/* Source Upload / Queue Card */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (e.dataTransfer.files?.length) {
              void addLocalFiles(e.dataTransfer.files);
            }
          }}
          className={`fv-surface rounded-2xl p-4 space-y-3 transition-colors ${
            isDragOver ? 'border-[#2F6BFF] bg-[#2F6BFF]/[0.04]' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
              Source Image{queue.length > 1 ? `s (${queue.length})` : ''}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="converter-upload-btn"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{queue.length > 0 ? 'Add Images' : 'Choose Image'}</span>
              </button>
              {queue.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearQueue}
                  aria-label="Clear converter queue"
                  className="p-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] text-[#71717A] hover:text-red-500 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {queue.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D4D4D8] dark:border-white/[0.14] bg-[#F6F6F4] dark:bg-[#09090B] p-5 text-center space-y-2.5">
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                Drop any image here, paste from clipboard (Ctrl+V), or browse PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, GIF, or SVG files.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-[#2F6BFF]/40 whitespace-nowrap cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
                  <span>Browse Files</span>
                </button>
                {onLoadSamplePhotos && (
                  <button
                    type="button"
                    onClick={onLoadSamplePhotos}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E2E2DF] dark:border-white/[0.08] bg-white dark:bg-[#18181D] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-[#2F6BFF]/40 whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
                    <span>Load Sample Photos</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="max-h-[190px] overflow-y-auto space-y-1.5 pr-0.5">
              {queue.map((item) => {
                const isSelected = activeItem?.id === item.id;
                const converted = resultsById[item.id];
                return (
                  <div
                    key={item.id}
                    className={`flex items-center gap-2.5 p-1.5 rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-[#2F6BFF] dark:border-[#3B6CFF] bg-[#2F6BFF]/[0.06]'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#18181D]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveId(item.id);
                        setPreviewView('converted');
                      }}
                      className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.sourceUrl}
                        alt={item.filename}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-lg object-cover bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
                          {item.filename}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#71717A] dark:text-[#A1A1AA] truncate">
                          {item.sourceFormat} · {item.width}×{item.height}
                          {item.sizeBytes > 0 ? ` · ${formatBytesCompact(item.sizeBytes)}` : ''}
                          {converted ? ` → ${converted.format.toUpperCase()}` : ''}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.filename}`}
                      onClick={() => handleRemoveItem(item.id)}
                      className="p-1 text-[#71717A] hover:text-red-500 shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Target Format Selection & Encoding Options */}
        <div className="fv-surface rounded-2xl p-4 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Target Format
              </span>
              <span className="font-mono text-[11px] text-[#71717A] dark:text-[#A1A1AA] truncate max-w-[180px]">
                {expectedOutFilename}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Target Image Format"
              className="grid grid-cols-4 gap-1.5"
            >
              {IMAGE_CONVERTER_FORMATS.map((fmt) => {
                const isActive = targetFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    data-testid={`convert-format-${fmt.id}`}
                    onClick={() => setTargetFormat(fmt.id)}
                    className={`h-9 px-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center justify-center gap-1 ${
                      isActive
                        ? 'border-[#2F6BFF] bg-[#2F6BFF] dark:border-[#3B6CFF] dark:bg-[#3B6CFF] text-white'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#18181D] text-[#111113] dark:text-[#E4E4E7] hover:border-[#2F6BFF]/40'
                    }`}
                  >
                    <span>{fmt.label}</span>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              {selectedMeta.summary}
            </p>
          </div>

          {/* Quality Slider (JPEG, WebP, AVIF) */}
          {selectedMeta.supportsQuality && (
            <div className="space-y-1.5 pt-2.5 border-t border-[#E2E2DF] dark:border-white/[0.08]">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="converter-quality-slider"
                  className="font-semibold text-[#111113] dark:text-[#E4E4E7]"
                >
                  Encoding Quality
                </label>
                <span className="font-mono tabular-nums font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  {lossless ? '100% (Lossless)' : `${quality}%`}
                </span>
              </div>
              <input
                id="converter-quality-slider"
                type="range"
                min={10}
                max={100}
                step={1}
                disabled={lossless}
                value={lossless ? 100 : quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full accent-[#2F6BFF] cursor-pointer disabled:opacity-50"
              />
              {(targetFormat === 'webp' || targetFormat === 'avif') && (
                <label className="flex items-center gap-2 text-xs text-[#52525B] dark:text-[#A1A1AA] cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={lossless}
                    onChange={(e) => setLossless(e.target.checked)}
                    className="rounded accent-[#2F6BFF] cursor-pointer"
                  />
                  <span>Lossless {selectedMeta.label} compression</span>
                </label>
              )}
            </div>
          )}

          {/* Transparency Matte Color for Opaque Targets (JPEG) */}
          {!selectedMeta.supportsAlpha && (
            <div className="space-y-2 pt-2.5 border-t border-[#E2E2DF] dark:border-white/[0.08]">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#111113] dark:text-[#E4E4E7]">
                  Transparency Fill Matte
                </span>
                <span className="font-mono text-[11px] uppercase text-[#71717A] dark:text-[#A1A1AA]">
                  {matteColor}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {[
                  { color: '#FFFFFF', label: 'White' },
                  { color: '#000000', label: 'Black' },
                  { color: '#F6F6F4', label: 'Stone' },
                ].map((opt) => (
                  <button
                    key={opt.color}
                    type="button"
                    onClick={() => setMatteColor(opt.color)}
                    className={`px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      matteColor.toUpperCase() === opt.color
                        ? 'border-[#2F6BFF] bg-[#2F6BFF]/10 text-[#2F6BFF] dark:text-[#93B4FF] font-semibold'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#18181D] text-[#52525B] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <label className="inline-flex items-center gap-1.5 text-xs text-[#71717A] dark:text-[#A1A1AA] cursor-pointer ml-auto">
                  <span>Custom</span>
                  <input
                    type="color"
                    aria-label="Custom matte color"
                    value={matteColor}
                    onChange={(e) => setMatteColor(e.target.value)}
                    className="w-7 h-7 rounded border border-[#E2E2DF] dark:border-white/[0.1] bg-transparent cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}

          {/* ICO Size Picker */}
          {targetFormat === 'ico' && (
            <div className="space-y-2 pt-2.5 border-t border-[#E2E2DF] dark:border-white/[0.08]">
              <span className="block text-xs font-semibold text-[#111113] dark:text-[#E4E4E7]">
                Icon Canvas Size
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {ICO_SIZE_OPTIONS.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setIcoSize(sz)}
                    className={`h-8 rounded-lg border font-mono text-xs font-semibold tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
                      icoSize === sz
                        ? 'border-[#2F6BFF] bg-[#2F6BFF]/10 text-[#2F6BFF] dark:text-[#93B4FF]'
                        : 'border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#18181D] text-[#52525B] dark:text-[#A1A1AA]'
                    }`}
                  >
                    {sz}×{sz}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Output Resolution: Original vs Custom (Pixels W×H or Scale %) */}
          <div className="space-y-2.5 pt-2.5 border-t border-[#E2E2DF] dark:border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111113] dark:text-[#E4E4E7]">
                Output Resolution
              </span>
              <span
                data-testid="converter-resolution-readout"
                className="font-mono text-[11px] tabular-nums text-[#71717A] dark:text-[#A1A1AA]"
              >
                {targetFormat === 'ico'
                  ? `${icoSize} × ${icoSize} px`
                  : activeItem
                    ? `${resolvedTargetDims.width} × ${resolvedTargetDims.height} px`
                    : resolutionMode === 'original'
                      ? 'Source exact'
                      : customMethod === 'scale'
                        ? `${scalePercent}% scale`
                        : `${customWidth} × ${customHeight} px`}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Converter Resolution Mode"
              className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]"
            >
              <button
                type="button"
                role="radio"
                aria-checked={resolutionMode === 'original'}
                data-testid="converter-res-original"
                onClick={() => setResolutionMode('original')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  resolutionMode === 'original'
                    ? 'bg-[#111113] text-white dark:bg-[#3B6CFF]'
                    : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                Original{activeItem ? ` (${activeItem.width}×${activeItem.height})` : ''}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={resolutionMode === 'custom'}
                data-testid="converter-res-custom"
                onClick={() => {
                  setResolutionMode('custom');
                  if (activeItem) {
                    setCustomWidth(activeItem.width);
                    setCustomHeight(activeItem.height);
                  }
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  resolutionMode === 'custom'
                    ? 'bg-[#111113] text-white dark:bg-[#3B6CFF]'
                    : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                Custom
              </button>
            </div>

            {resolutionMode === 'custom' && (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex rounded-md border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#18181D] p-0.5">
                    <button
                      type="button"
                      data-testid="converter-custom-pixels-tab"
                      onClick={() => setCustomMethod('pixels')}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                        customMethod === 'pixels'
                          ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                          : 'text-[#71717A] dark:text-[#A1A1AA]'
                      }`}
                    >
                      Pixels (W × H)
                    </button>
                    <button
                      type="button"
                      data-testid="converter-custom-scale-tab"
                      onClick={() => setCustomMethod('scale')}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                        customMethod === 'scale'
                          ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                          : 'text-[#71717A] dark:text-[#A1A1AA]'
                      }`}
                    >
                      Scale %
                    </button>
                  </div>
                  {customMethod === 'pixels' && activeItem && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomWidth(activeItem.width);
                        setCustomHeight(activeItem.height);
                      }}
                      className="text-[11px] font-semibold text-[#2F6BFF] dark:text-[#3B6CFF] hover:underline cursor-pointer"
                    >
                      Match Source
                    </button>
                  )}
                </div>

                {customMethod === 'pixels' ? (
                  <div className="grid grid-cols-11 gap-1.5 items-center">
                    <div className="col-span-5">
                      <label htmlFor="converter-custom-width" className="sr-only">
                        Custom Width
                      </label>
                      <input
                        id="converter-custom-width"
                        data-testid="converter-custom-width"
                        type="number"
                        min={1}
                        max={8192}
                        value={customWidth}
                        onChange={(e) => {
                          const nextW = Math.min(8192, Math.max(1, Math.round(Number(e.target.value) || 1)));
                          setCustomWidth(nextW);
                          if (lockAspectRatio && activeItem && activeItem.width > 0) {
                            setCustomHeight(
                              Math.min(
                                8192,
                                Math.max(1, Math.round((activeItem.height * nextW) / activeItem.width))
                              )
                            );
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                      />
                    </div>
                    <div className="col-span-1 flex justify-center">
                      <button
                        type="button"
                        aria-label={lockAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                        title={lockAspectRatio ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                        onClick={() => setLockAspectRatio((prev) => !prev)}
                        className={`p-1.5 rounded-md border cursor-pointer transition-colors ${
                          lockAspectRatio
                            ? 'border-[#2F6BFF]/40 bg-[#2F6BFF]/10 text-[#2F6BFF] dark:text-[#93B4FF]'
                            : 'border-[#E2E2DF] dark:border-white/[0.08] text-[#71717A]'
                        }`}
                      >
                        {lockAspectRatio ? (
                          <Lock className="w-3.5 h-3.5" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="col-span-5">
                      <label htmlFor="converter-custom-height" className="sr-only">
                        Custom Height
                      </label>
                      <input
                        id="converter-custom-height"
                        data-testid="converter-custom-height"
                        type="number"
                        min={1}
                        max={8192}
                        value={customHeight}
                        onChange={(e) => {
                          const nextH = Math.min(8192, Math.max(1, Math.round(Number(e.target.value) || 1)));
                          setCustomHeight(nextH);
                          if (lockAspectRatio && activeItem && activeItem.height > 0) {
                            setCustomWidth(
                              Math.min(
                                8192,
                                Math.max(1, Math.round((activeItem.width * nextH) / activeItem.height))
                              )
                            );
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                      />
                    </div>
                  </div>
                ) : (
                  <select
                    id="converter-scale-select"
                    value={scalePercent}
                    onChange={(e) => setScalePercent(Number(e.target.value))}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                  >
                    {CONVERTER_SCALE_OPTIONS.map((pct) => (
                      <option key={pct} value={pct}>
                        {pct === 100 ? '100% (Source)' : `${pct}% Scale`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="converter-suffix-input"
                className="block text-xs font-semibold text-[#111113] dark:text-[#E4E4E7] mb-1"
              >
                Filename Suffix
              </label>
              <input
                id="converter-suffix-input"
                type="text"
                value={filenameSuffix}
                maxLength={24}
                onChange={(e) => setFilenameSuffix(e.target.value)}
                placeholder="e.g. _web"
                className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
              />
            </div>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <button
              type="button"
              data-testid="convert-single-btn"
              disabled={!activeItem || isConverting || isBatchZipping}
              onClick={() => void handleConvertActive()}
              className="w-full h-10 px-4 rounded-xl bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-45 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              {isConverting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {isConverting ? 'Converting...' : `Convert to ${selectedMeta.label}`}
              </span>
            </button>

            {queue.length > 1 && (
              <button
                type="button"
                data-testid="convert-batch-zip-btn"
                disabled={isConverting || isBatchZipping}
                onClick={() => void handleBatchConvertAndZip()}
                className="w-full h-9 px-4 rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-[#2F6BFF]/40 disabled:opacity-45 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                {isBatchZipping ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileArchive className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
                )}
                <span>Convert All ({queue.length}) &amp; Download ZIP</span>
              </button>
            )}

            {progressLabel && (
              <p className="text-[11px] font-mono text-[#71717A] dark:text-[#A1A1AA] text-center truncate">
                {progressLabel}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Live Comparison Preview & Download Stage */}
      <div className="lg:col-span-7 xl:col-span-8 fv-surface rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
              {activeResult
                ? activeResult.filename
                : activeItem
                  ? activeItem.filename
                  : 'Conversion Preview Stage'}
            </h2>

            {activeItem ? (
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                <span>
                  Source: {activeItem.sourceFormat} · {activeItem.width}×{activeItem.height}
                  {activeItem.sizeBytes > 0 ? ` · ${formatBytesCompact(activeItem.sizeBytes)}` : ''}
                </span>
                {activeResult && (
                  <>
                    <ArrowRight className="w-3 h-3 text-[#2F6BFF] dark:text-[#3B6CFF] shrink-0" />
                    <span className="text-[#111113] dark:text-[#F4F4F6] font-semibold">
                      {activeResult.format.toUpperCase()} · {activeResult.width}×{activeResult.height} ·{' '}
                      {formatBytesCompact(activeResult.sizeBytes)}
                    </span>
                    {activeDelta && activeDelta.label !== '—' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            activeDelta.direction === 'smaller'
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-[#52525B] dark:text-[#A1A1AA]'
                          }
                        >
                          {activeDelta.label}
                        </span>
                      </>
                    )}
                  </>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Upload or pick an image from Photo Editor to inspect and convert its format.
              </p>
            )}
          </div>

          {activeResult && (
            <div
              role="tablist"
              aria-label="Preview Source vs Converted"
              className="inline-flex p-0.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={previewView === 'converted'}
                onClick={() => setPreviewView('converted')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  previewView === 'converted'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                    : 'text-[#71717A] dark:text-[#A1A1AA]'
                }`}
              >
                Converted
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewView === 'original'}
                onClick={() => setPreviewView('original')}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  previewView === 'original'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                    : 'text-[#71717A] dark:text-[#A1A1AA]'
                }`}
              >
                Original
              </button>
            </div>
          )}
        </div>

        {/* Preview Canvas Frame */}
        <div
          className="relative min-h-[340px] max-h-[480px] rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4] dark:bg-[#09090B] overflow-hidden flex items-center justify-center p-4"
          style={{
            backgroundImage:
              'linear-gradient(45deg, rgba(113,113,122,0.08) 25%, transparent 25%), linear-gradient(-45deg, rgba(113,113,122,0.08) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(113,113,122,0.08) 75%), linear-gradient(-45deg, transparent 75%, rgba(113,113,122,0.08) 75%)',
            backgroundSize: '20px 20px',
            backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
          }}
        >
          {!activeItem ? (
            <div className="text-center max-w-sm space-y-2 py-10">
              <div className="w-11 h-11 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center mx-auto text-[#71717A]">
                <RefreshCw className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                Ready for Format Conversion
              </p>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                Choose an image on the left, select your target format (PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF, or GIF), and convert cleanly in one click.
              </p>
            </div>
          ) : previewCanRenderInImg ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={
                previewView === 'converted' && activeResult
                  ? activeResult.previewUrl
                  : activeItem.sourceUrl
              }
              alt={
                previewView === 'converted' && activeResult
                  ? activeResult.filename
                  : activeItem.filename
              }
              referrerPolicy="no-referrer"
              className="max-h-[430px] max-w-full w-auto h-auto object-contain rounded-lg shadow-sm"
            />
          ) : (
            <div className="text-center space-y-2 py-10 px-4">
              <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                {activeResult?.filename} Ready
              </p>
              <p className="text-xs font-mono text-[#71717A] dark:text-[#A1A1AA]">
                {activeResult?.format.toUpperCase()} · {activeResult?.width}×{activeResult?.height} ·{' '}
                {formatBytesCompact(activeResult?.sizeBytes || 0)}
              </p>
              <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
                TIFF preview is omitted by browsers; click Download below to save your lossless file.
              </p>
            </div>
          )}
        </div>

        {/* Output Action Strip */}
        {activeResult && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              <Check className="w-4 h-4 shrink-0" />
              <span>
                Encoded via {activeResult.engine === 'server' ? 'Sharp Engine' : 'Local Canvas'} · Verified {formatBytesCompact(activeResult.sizeBytes)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onStageInTray && activeResult.format !== 'tiff' && (
                <button
                  type="button"
                  data-testid="stage-converted-tray-btn"
                  onClick={handleStageConvertedInTray}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] hover:border-[#2F6BFF]/40 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
                  <span>+ Tray</span>
                </button>
              )}

              <button
                type="button"
                data-testid="download-converted-btn"
                onClick={handleDownloadActiveConverted}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F6BFF] hover:bg-[#2558E0] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {activeResult.filename}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
