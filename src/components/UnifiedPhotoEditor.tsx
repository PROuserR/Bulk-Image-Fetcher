'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Brush,
  Crop,
  ImagePlus,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Sticker,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import {
  UNIFIED_EDITOR_TOOLS,
  UnifiedEditorTool,
  isMarkupEditorTool,
  mapEditorModeToUnifiedTool,
  mapUnifiedToolToEditorMode,
} from '../utils/unifiedEditorLogic';
import type { EditorToolMode } from '../utils/imageEditorLogic';
import { ScrapedImage, classifyResolution } from '../utils/scraperLogic';
import { ARTISTIC_SAMPLE_COLLECTION } from '../utils/artisticGalleryAssets';

const StudioChunkPlaceholder: React.FC = () => (
  <div className="fv-surface rounded-2xl p-6 min-h-[320px] flex items-center justify-center">
    <div className="flex items-center gap-2.5 text-xs font-mono text-[#71717A] dark:text-[#A1A1AA]">
      <span className="w-2 h-2 rounded-full bg-[#2F6BFF] animate-pulse" />
      <span>Initializing studio engine...</span>
    </div>
  </div>
);

const ImageEditorStudio = dynamic(
  () => import('./ImageEditorStudio').then((m) => m.ImageEditorStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const CropResizeStudio = dynamic(
  () => import('./CropResizeStudio').then((m) => m.CropResizeStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const FilterStudio = dynamic(
  () => import('./FilterStudio').then((m) => m.FilterStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const ImageConverterStudio = dynamic(
  () => import('./ImageConverterStudio').then((m) => m.ImageConverterStudio),
  { ssr: false, loading: () => <StudioChunkPlaceholder /> }
);

const TOOL_ICONS: Record<UnifiedEditorTool, React.FC<{ className?: string }>> = {
  rotate: RotateCw,
  paint: Brush,
  text: Type,
  stickers: Sticker,
  crop: Crop,
  filters: Wand2,
  convert: RefreshCw,
};

const UNIFIED_SAMPLE_PORTRAITS: ScrapedImage[] = ARTISTIC_SAMPLE_COLLECTION.map((art, idx) => ({
  id: `unified_sample_${idx + 1}`,
  thumbnailUrl: art.previewUrl,
  fullUrl: art.previewUrl,
  filename: art.filename,
  format: 'jpg',
  width: art.width,
  height: art.height,
  isUnshrunk: false,
  unshrinkMethod: 'Studio Sample',
  resolutionTier: 'hd',
  altText: art.alt,
}));

function probeImageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: Math.max(1, img.naturalWidth || img.width || 1200),
        height: Math.max(1, img.naturalHeight || img.height || 900),
      });
    img.onerror = () => resolve({ width: 1200, height: 900 });
    img.src = url;
  });
}

interface UnifiedPhotoEditorProps {
  seededScrapedImages?: ScrapedImage[];
  seededSourceUrl?: string;
  requestedTool?: UnifiedEditorTool | null;
  onClearRequestedTool?: () => void;
  onClearSeeded?: () => void;
  onNotify?: (message: string) => void;
  onStageInTray?: (targets: ScrapedImage[]) => void;
}

export const UnifiedPhotoEditor: React.FC<UnifiedPhotoEditorProps> = ({
  seededScrapedImages = [],
  seededSourceUrl = '',
  requestedTool = null,
  onClearRequestedTool,
  onClearSeeded,
  onNotify,
  onStageInTray,
}) => {
  const [activeTool, setActiveTool] = useState<UnifiedEditorTool>(requestedTool ?? 'rotate');
  const [visitedEngines, setVisitedEngines] = useState<{
    markup: boolean;
    crop: boolean;
    filters: boolean;
    convert: boolean;
  }>(() => ({
    markup:
      (requestedTool ?? 'rotate') !== 'crop' &&
      (requestedTool ?? 'rotate') !== 'filters' &&
      (requestedTool ?? 'rotate') !== 'convert',
    crop: requestedTool === 'crop',
    filters: requestedTool === 'filters',
    convert: requestedTool === 'convert',
  }));

  const [sharedImages, setSharedImages] = useState<ScrapedImage[]>([]);
  const [markupSeed, setMarkupSeed] = useState<ScrapedImage[]>([]);
  const [cropSeed, setCropSeed] = useState<ScrapedImage[]>([]);
  const [filterSeed, setFilterSeed] = useState<ScrapedImage[]>([]);
  const [convertSeed, setConvertSeed] = useState<ScrapedImage[]>([]);
  const [hasLoadedEngines, setHasLoadedEngines] = useState<{
    markup: boolean;
    crop: boolean;
    filters: boolean;
    convert: boolean;
  }>({
    markup: false,
    crop: false,
    filters: false,
    convert: false,
  });
  const [markupSubMode, setMarkupSubMode] = useState<EditorToolMode>('select');
  const [resetEpoch, setResetEpoch] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const revokableUrlsRef = useRef<string[]>([]);
  const onClearSeededRef = useRef(onClearSeeded);
  const onClearRequestedToolRef = useRef(onClearRequestedTool);

  useEffect(() => {
    onClearSeededRef.current = onClearSeeded;
  }, [onClearSeeded]);

  useEffect(() => {
    onClearRequestedToolRef.current = onClearRequestedTool;
  }, [onClearRequestedTool]);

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

  // Respond to external tool focus requests (e.g., ?tab=crop or ?tab=filters legacy links)
  useEffect(() => {
    if (!requestedTool) return;
    setActiveTool(requestedTool);
    if (isMarkupEditorTool(requestedTool)) {
      setMarkupSubMode(mapUnifiedToolToEditorMode(requestedTool));
      setVisitedEngines((prev) => ({ ...prev, markup: true }));
    } else if (requestedTool === 'crop') {
      setVisitedEngines((prev) => ({ ...prev, crop: true }));
    } else if (requestedTool === 'filters') {
      setVisitedEngines((prev) => ({ ...prev, filters: true }));
    } else if (requestedTool === 'convert') {
      setVisitedEngines((prev) => ({ ...prev, convert: true }));
    }
    onClearRequestedToolRef.current?.();
  }, [requestedTool]);

  // Seed all tools when images arrive from Gallery, Lightbox, Capture, Working Tray, or AI Gen
  useEffect(() => {
    if (!seededScrapedImages || seededScrapedImages.length === 0) return;
    setSharedImages(seededScrapedImages);
    setMarkupSeed(seededScrapedImages);
    setCropSeed(seededScrapedImages);
    setFilterSeed(seededScrapedImages);
    setConvertSeed(seededScrapedImages);
    setHasLoadedEngines({ markup: true, crop: true, filters: true, convert: true });
    onClearSeededRef.current?.();
  }, [seededScrapedImages]);

  const handleSelectTool = (tool: UnifiedEditorTool) => {
    setActiveTool(tool);
    if (isMarkupEditorTool(tool)) {
      setMarkupSubMode(mapUnifiedToolToEditorMode(tool));
      setVisitedEngines((prev) => ({ ...prev, markup: true }));
      if (!hasLoadedEngines.markup && sharedImages.length > 0) {
        setMarkupSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, markup: true }));
      }
    } else if (tool === 'crop') {
      setVisitedEngines((prev) => ({ ...prev, crop: true }));
      if (!hasLoadedEngines.crop && sharedImages.length > 0) {
        setCropSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, crop: true }));
      }
    } else if (tool === 'filters') {
      setVisitedEngines((prev) => ({ ...prev, filters: true }));
      if (!hasLoadedEngines.filters && sharedImages.length > 0) {
        setFilterSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, filters: true }));
      }
    } else if (tool === 'convert') {
      setVisitedEngines((prev) => ({ ...prev, convert: true }));
      if (!hasLoadedEngines.convert && sharedImages.length > 0) {
        setConvertSeed(sharedImages);
        setHasLoadedEngines((prev) => ({ ...prev, convert: true }));
      }
    }
  };

  const applyQueueToAllTools = useCallback((loaded: ScrapedImage[], notice: string) => {
    setSharedImages(loaded);
    setMarkupSeed(loaded);
    setCropSeed(loaded);
    setFilterSeed(loaded);
    setConvertSeed(loaded);
    setHasLoadedEngines({ markup: true, crop: true, filters: true, convert: true });
    onNotify?.(notice);
  }, [onNotify]);

  const handleOpenLocalPhotos = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => {
      if (f.type && f.type.startsWith('image/')) return true;
      return /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i.test(f.name);
    });
    if (files.length === 0) {
      onNotify?.('Select PNG, JPEG, WebP, or SVG image files.');
      return;
    }

    const stamp = Date.now();
    const loaded: ScrapedImage[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const objUrl = URL.createObjectURL(file);
      revokableUrlsRef.current.push(objUrl);
      const dims = await probeImageSize(objUrl);
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      loaded.push({
        id: `ue_${stamp}_${i}`,
        thumbnailUrl: objUrl,
        fullUrl: objUrl,
        filename: file.name,
        format: ext === 'jpeg' ? 'jpg' : (ext as ScrapedImage['format']),
        width: dims.width,
        height: dims.height,
        isUnshrunk: false,
        unshrinkMethod: 'Photo Editor',
        resolutionTier: classifyResolution(dims.width, dims.height),
        altText: file.name,
      });
    }

    applyQueueToAllTools(
      loaded,
      `Loaded ${loaded.length} photo${loaded.length === 1 ? '' : 's'} into Photo Editor.`
    );
  };

  const handleLoadSamplePhotos = () => {
    const stamp = Date.now();
    const fresh = UNIFIED_SAMPLE_PORTRAITS.map((item, idx) => ({
      ...item,
      id: `unified_sample_${stamp}_${idx}`,
    }));
    applyQueueToAllTools(fresh, 'Loaded 6 studio portraits across all editing tools.');
  };

  const handleClearAll = () => {
    setSharedImages([]);
    setMarkupSeed([]);
    setCropSeed([]);
    setFilterSeed([]);
    setConvertSeed([]);
    setHasLoadedEngines({ markup: false, crop: false, filters: false, convert: false });
    setResetEpoch((n) => n + 1);
    onNotify?.('Cleared Photo Editor queue.');
  };

  const handleEngineItemsReady = useCallback(
    (engine: 'markup' | 'crop' | 'filters' | 'convert', items: ScrapedImage[]) => {
      if (items.length === 0) return;
      setSharedImages(items);
      setHasLoadedEngines((prev) => ({ ...prev, [engine]: true }));
    },
    []
  );

  const activeEngine = isMarkupEditorTool(activeTool)
    ? 'markup'
    : activeTool === 'crop'
      ? 'crop'
      : activeTool === 'convert'
        ? 'convert'
        : 'filters';

  const activeToolMeta =
    UNIFIED_EDITOR_TOOLS.find((t) => t.id === activeTool) ?? UNIFIED_EDITOR_TOOLS[0];

  return (
    <section aria-label="Unified Photo Editor Studio" className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) void handleOpenLocalPhotos(e.target.files);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {/* Unified Top Studio Header + Gallery-Style Editing Tool Bar */}
      <div className="fv-surface rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#2F6BFF] dark:text-[#3B6CFF] shrink-0" />
                <h1 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                  Photo Editor
                </h1>
              </div>
              {sharedImages.length > 0 && (
                <span className="font-mono text-xs tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                  · {sharedImages.length} photo{sharedImages.length === 1 ? '' : 's'} loaded
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA]">
              {activeToolMeta.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>{sharedImages.length > 0 ? 'Open New Photos' : 'Open Photos'}</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSamplePhotos}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-[#2F6BFF]/40 text-xs font-semibold text-[#111113] dark:text-[#E4E4E7] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
              <span>Load Sample Photos</span>
            </button>

            {sharedImages.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                aria-label="Clear Photo Editor Queue"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-[#71717A] hover:text-red-500 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {/* Tactile Single-Line Tool Selector Bar */}
        <div
          role="tablist"
          aria-label="Photo Editing Tools"
          className="pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center gap-1.5"
        >
          {UNIFIED_EDITOR_TOOLS.map((tool) => {
            const Icon = TOOL_ICONS[tool.id];
            const isSelected = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                role="tab"
                data-testid={`editor-tool-${tool.id}`}
                aria-selected={isSelected}
                onClick={() => handleSelectTool(tool.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer border ${
                  isSelected
                    ? 'bg-[#111113] border-[#111113] dark:bg-[#3B6CFF] dark:border-[#3B6CFF] text-white shadow-xs'
                    : 'bg-[#F6F6F4] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-[#52525B] dark:text-[#A1A1AA] hover:border-[#2F6BFF]/40 hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mounted Tool Workbenches — keep per-tool edits preserved while switching tools */}
      <div className={activeEngine === 'markup' ? 'block' : 'hidden'} hidden={activeEngine !== 'markup'}>
        {visitedEngines.markup && (
          <ImageEditorStudio
            key={`markup-${resetEpoch}`}
            embedded
            unifiedToolHint={
              activeTool === 'rotate' ||
              activeTool === 'paint' ||
              activeTool === 'text' ||
              activeTool === 'stickers'
                ? activeTool
                : 'rotate'
            }
            seededScrapedImages={markupSeed}
            seededSourceUrl={seededSourceUrl}
            onClearSeeded={() => setMarkupSeed([])}
            onNotify={onNotify}
            externalToolMode={markupSubMode}
            onExternalToolModeChange={(mode) => {
              setMarkupSubMode(mode);
              setActiveTool((curr) =>
                isMarkupEditorTool(curr) ? mapEditorModeToUnifiedTool(mode, curr) : curr
              );
            }}
            onItemsReady={(items) => handleEngineItemsReady('markup', items)}
            onSendToCropResize={(targets) => {
              setCropSeed(targets);
              setHasLoadedEngines((prev) => ({ ...prev, crop: true }));
              setVisitedEngines((prev) => ({ ...prev, crop: true }));
              setActiveTool('crop');
            }}
            onSendToFilterStudio={(targets) => {
              setFilterSeed(targets);
              setHasLoadedEngines((prev) => ({ ...prev, filters: true }));
              setVisitedEngines((prev) => ({ ...prev, filters: true }));
              setActiveTool('filters');
            }}
            onStageInTray={onStageInTray}
          />
        )}
      </div>

      <div className={activeEngine === 'crop' ? 'block' : 'hidden'} hidden={activeEngine !== 'crop'}>
        {visitedEngines.crop && (
          <CropResizeStudio
            key={`crop-${resetEpoch}`}
            embedded
            seededScrapedImages={cropSeed}
            seededSourceUrl={seededSourceUrl}
            onClearSeeded={() => setCropSeed([])}
            onNotify={onNotify}
            onItemsReady={(items) => handleEngineItemsReady('crop', items)}
          />
        )}
      </div>

      <div className={activeEngine === 'filters' ? 'block' : 'hidden'} hidden={activeEngine !== 'filters'}>
        {visitedEngines.filters && (
          <FilterStudio
            key={`filters-${resetEpoch}`}
            embedded
            seededScrapedImages={filterSeed}
            seededSourceUrl={seededSourceUrl}
            onClearSeeded={() => setFilterSeed([])}
            onNotify={onNotify}
            onItemsReady={(items) => handleEngineItemsReady('filters', items)}
          />
        )}
      </div>

      <div className={activeEngine === 'convert' ? 'block' : 'hidden'} hidden={activeEngine !== 'convert'}>
        {visitedEngines.convert && (
          <ImageConverterStudio
            key={`convert-${resetEpoch}`}
            seededScrapedImages={convertSeed}
            onClearSeeded={() => setConvertSeed([])}
            onNotify={onNotify}
            onItemsReady={(items) => handleEngineItemsReady('convert', items)}
            onStageInTray={onStageInTray}
            onLoadSamplePhotos={handleLoadSamplePhotos}
          />
        )}
      </div>
    </section>
  );
};
