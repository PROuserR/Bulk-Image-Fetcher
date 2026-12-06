'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  FolderOpen,
  ImagePlus,
  Sparkles,
  Trash2,
  Search,
  X,
  ArrowUpNarrowWide,
  ArrowDownWideNarrow,
  LayoutGrid,
  Columns3,
  List as ListIcon,
  Star,
  ZoomIn,
  ZoomOut,
  SlidersHorizontal,
  Film,
  Maximize,
  Minimize,
  Layers,
  Users,
  ScanFace,
  RotateCw,
  Loader2,
} from 'lucide-react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  buildFolderFileSignature,
  computeProgressiveRenderCount,
  extractAvailableFormats,
  extractImageFormat,
  extractSubfolderPath,
  filterFolderGalleryItems,
  formatGalleryDate,
  formatMegapixels,
  getGridColumnClasses,
  getMasonryColumnClasses,
  isSupportedGalleryImageFile,
  sortFolderGalleryItems,
  summarizeSubfolders,
} from '../utils/folderGalleryLogic';
import {
  clearLocalFolderBlobs,
  extractDimensionsAndThumbnail,
  getCachedThumbnailMeta,
  registerLocalFolderBlob,
} from '../utils/folderThumbnailCache';
import { setCachedImageBlob } from '../utils/clientImageCache';
import { formatBytesCompact } from '../utils/imageTransformLogic';
import {
  loadCustomLlmSettings,
  usesCustomEndpointLlm,
} from '../utils/customLlmConfig';
import {
  ensureImageDataUrlInBrowser,
  scanHumanFaceWithCustomLlm,
} from '../utils/customLlmClient';
import { fetchApiJson } from '../utils/safeFetchJson';
import {
  FaceScanResult,
  ScrapedImage,
  classifyResolution,
  detectFormat,
} from '../utils/scraperLogic';
import { FolderGalleryCard } from './FolderGalleryCard';
import { FolderLightboxModal } from './FolderLightboxModal';
import { useExplorerSelection } from '../hooks/useExplorerSelection';
import { MarqueeSelectionBox } from './MarqueeSelectionBox';

import heroOpticalBenchImg from '../assets/images/hero_optical_bench_1795633734818.jpg';
import bentoPrismImg from '../assets/images/bento_prism_grading_1795633735516.jpg';
import studioDarkroomImg from '../assets/images/studio_hero_darkroom_1795110056551.jpg';
import studioLensImg from '../assets/images/studio_bento_lens_1795110057979.jpg';

interface FolderGalleryStudioProps {
  onNotify?: (msg: string) => void;
  onSendToImageEditor?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (target: ScrapedImage | ScrapedImage[]) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
}

interface DropFileWithPath {
  file: File;
  relativePath: string;
}

const SAMPLE_FOLDER_BLUEPRINT: Array<{
  filename: string;
  subfolder: string;
  previewUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  lastModifiedOffsetDays: number;
  format: string;
  starred?: boolean;
}> = [
  {
    filename: 'optical_bench_01.jpg',
    subfolder: 'Studio Optics',
    previewUrl: heroOpticalBenchImg.src,
    width: 1920,
    height: 1080,
    sizeBytes: 1_842_100,
    lastModifiedOffsetDays: 1,
    format: 'JPG',
    starred: true,
  },
  {
    filename: 'prism_dispersion_02.jpg',
    subfolder: 'Studio Optics',
    previewUrl: bentoPrismImg.src,
    width: 1600,
    height: 1200,
    sizeBytes: 1_415_800,
    lastModifiedOffsetDays: 3,
    format: 'JPG',
  },
  {
    filename: 'darkroom_calibration_03.jpg',
    subfolder: 'Studio Optics',
    previewUrl: studioDarkroomImg.src,
    width: 1920,
    height: 1080,
    sizeBytes: 1_620_400,
    lastModifiedOffsetDays: 5,
    format: 'JPG',
    starred: true,
  },
  {
    filename: 'prime_lens_macro_04.jpg',
    subfolder: 'Studio Optics',
    previewUrl: studioLensImg.src,
    width: 1440,
    height: 1080,
    sizeBytes: 1_190_200,
    lastModifiedOffsetDays: 7,
    format: 'JPG',
  },
  {
    filename: 'portrait_session_01.jpg',
    subfolder: 'Portraits',
    previewUrl: '/samples/humans/random_001.jpg',
    width: 900,
    height: 1200,
    sizeBytes: 482_500,
    lastModifiedOffsetDays: 2,
    format: 'JPG',
    starred: true,
  },
  {
    filename: 'portrait_session_02.jpg',
    subfolder: 'Portraits',
    previewUrl: '/samples/humans/random_002.jpg',
    width: 900,
    height: 1200,
    sizeBytes: 518_900,
    lastModifiedOffsetDays: 4,
    format: 'JPG',
  },
  {
    filename: 'portrait_session_03.jpg',
    subfolder: 'Portraits',
    previewUrl: '/samples/humans/random_003.jpg',
    width: 1080,
    height: 1080,
    sizeBytes: 612_400,
    lastModifiedOffsetDays: 6,
    format: 'JPG',
  },
  {
    filename: 'portrait_session_04.jpg',
    subfolder: 'Portraits',
    previewUrl: '/samples/humans/random_004.jpg',
    width: 900,
    height: 1200,
    sizeBytes: 445_300,
    lastModifiedOffsetDays: 9,
    format: 'JPG',
  },
  {
    filename: 'portrait_session_05.jpg',
    subfolder: 'Portraits',
    previewUrl: '/samples/humans/random_005.jpg',
    width: 1200,
    height: 900,
    sizeBytes: 704_200,
    lastModifiedOffsetDays: 11,
    format: 'JPG',
  },
  {
    filename: 'portrait_session_06.jpg',
    subfolder: 'Portraits',
    previewUrl: '/samples/humans/random_006.jpg',
    width: 900,
    height: 1200,
    sizeBytes: 534_100,
    lastModifiedOffsetDays: 14,
    format: 'JPG',
  },
];

async function readAllDirectoryEntries(
  reader: FileSystemDirectoryReader
): Promise<FileSystemEntry[]> {
  const entries: FileSystemEntry[] = [];
  while (true) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (!batch || batch.length === 0) break;
    entries.push(...batch);
  }
  return entries;
}

async function collectDroppedEntryFiles(
  entry: FileSystemEntry,
  parentPath: string
): Promise<DropFileWithPath[]> {
  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    const rel = parentPath ? `${parentPath}/${file.name}` : file.name;
    return [{ file, relativePath: rel }];
  }
  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const nextPath = parentPath ? `${parentPath}/${entry.name}` : entry.name;
    const results: DropFileWithPath[] = [];
    for (const child of children) {
      const nested = await collectDroppedEntryFiles(child, nextPath);
      results.push(...nested);
    }
    return results;
  }
  return [];
}

function toScrapedImages(items: FolderGalleryItem[]): ScrapedImage[] {
  return items.map((item) => ({
    id: item.id,
    thumbnailUrl: item.previewUrl,
    fullUrl: item.previewUrl,
    altText: item.filename,
    filename: item.filename,
    format: detectFormat(item.filename),
    isUnshrunk: true,
    unshrinkMethod: 'Local Folder Master',
    resolutionTier: classifyResolution(item.width, item.height),
    width: item.width,
    height: item.height,
  }));
}

export const FolderGalleryStudio: React.FC<FolderGalleryStudioProps> = ({
  onNotify,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onStageInTray,
}) => {
  const [items, setItems] = useState<FolderGalleryItem[]>([]);
  const [folderName, setFolderName] = useState<string>('');
  const [isReadingFolder, setIsReadingFolder] = useState<boolean>(false);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);

  // Gallery View, Zoom & Sort State
  const [layoutMode, setLayoutMode] = useState<GalleryLayoutMode>('grid');
  const [gridZoom, setGridZoom] = useState<number>(3);
  const [gridFitMode, setGridFitMode] = useState<'cover' | 'contain'>('cover');
  const [sortField, setSortField] = useState<GallerySortField>('name');
  const [sortDirection, setSortDirection] = useState<GallerySortDirection>('asc');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [subfolderFilter, setSubfolderFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [orientationFilter, setOrientationFilter] =
    useState<GalleryOrientationFilter>('all');
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [onlyHumanFaces, setOnlyHumanFaces] = useState<boolean>(false);
  const [faceScanMap, setFaceScanMap] = useState<Record<string, FaceScanResult>>({});
  const [faceScanStatus, setFaceScanStatus] = useState<{
    isScanning: boolean;
    scanned: number;
    total: number;
    error: string | null;
  }>({ isScanning: false, scanned: 0, total: 0, error: null });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lightboxItemId, setLightboxItemId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(60);

  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const galleryContainerRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const ingestGenerationRef = useRef<number>(0);
  const faceScanAbortRef = useRef<AbortController | null>(null);

  const revokeStoredObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore
      }
    }
    objectUrlsRef.current = [];
    clearLocalFolderBlobs();
  }, []);

  useEffect(() => {
    return () => {
      ingestGenerationRef.current += 1;
      faceScanAbortRef.current?.abort();
      revokeStoredObjectUrls();
    };
  }, [revokeStoredObjectUrls]);

  const runThumbnailHydration = useCallback(
    async (
      targets: Array<{ item: FolderGalleryItem; file?: Blob }>,
      genId: number
    ) => {
      const batchSize = 8;
      for (let i = 0; i < targets.length; i += batchSize) {
        if (ingestGenerationRef.current !== genId) return;
        const slice = targets.slice(i, i + batchSize);
        const resolved = await Promise.all(
          slice.map(async ({ item, file }) => {
            const signature = item.fileSignature || item.relativePath || item.id;
            const meta = await extractDimensionsAndThumbnail({
              file,
              previewUrl: item.previewUrl,
              filename: item.filename,
              signature,
            });
            return { id: item.id, meta };
          })
        );
        if (ingestGenerationRef.current !== genId) return;
        setItems((prev) => {
          const map = new Map(resolved.map((r) => [r.id, r.meta]));
          let changed = false;
          const next = prev.map((it) => {
            const match = map.get(it.id);
            if (!match) return it;
            const hasDims = match.width > 0 && match.height > 0;
            const hasThumb = Boolean(match.thumbnailUrl);
            if (!hasDims && !hasThumb) return it;
            changed = true;
            return {
              ...it,
              width: hasDims ? match.width : it.width,
              height: hasDims ? match.height : it.height,
              thumbnailUrl: match.thumbnailUrl || it.thumbnailUrl,
            };
          });
          return changed ? next : prev;
        });
      }
    },
    []
  );

  const ingestFileList = useCallback(
    async (fileEntries: DropFileWithPath[], labelHint?: string) => {
      const imageEntries = fileEntries.filter(({ file }) =>
        isSupportedGalleryImageFile(file)
      );
      if (imageEntries.length === 0) {
        onNotify?.('No supported image files found in that folder.');
        return;
      }

      const genId = ++ingestGenerationRef.current;
      faceScanAbortRef.current?.abort();
      setIsReadingFolder(true);
      revokeStoredObjectUrls();
      setSelectedIds(new Set());
      setLightboxItemId(null);
      setSubfolderFilter('all');
      setFormatFilter('all');
      setOnlyHumanFaces(false);
      setFaceScanMap({});
      setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
      setVisibleLimit(60);

      const firstPath = imageEntries[0].relativePath || '';
      const rootSegment = firstPath.includes('/') ? firstPath.split('/')[0] : '';
      const resolvedLabel = labelHint || rootSegment || 'Local Folder';

      const stamp = Date.now();
      const createdUrls: string[] = [];
      const pendingDecode: Array<{ item: FolderGalleryItem; file: Blob }> = [];
      let cacheHits = 0;

      const initialItems: FolderGalleryItem[] = imageEntries.map(({ file, relativePath }, idx) => {
        const objUrl = URL.createObjectURL(file);
        createdUrls.push(objUrl);
        const rel = relativePath || file.name;
        const sizeBytes = file.size || 0;
        const lastModified = file.lastModified || stamp;
        const signature = buildFolderFileSignature(rel, sizeBytes, lastModified);
        const cachedMeta = getCachedThumbnailMeta(signature);
        if (cachedMeta && cachedMeta.width > 0 && cachedMeta.height > 0) {
          cacheHits++;
        }

        const item: FolderGalleryItem = {
          id: `fg_${stamp}_${idx}`,
          filename: file.name,
          relativePath: rel,
          subfolder: extractSubfolderPath(rel),
          previewUrl: objUrl,
          thumbnailUrl: cachedMeta?.thumbnailUrl,
          fileSignature: signature,
          objectUrlToRevoke: objUrl,
          width: cachedMeta?.width || 0,
          height: cachedMeta?.height || 0,
          sizeBytes,
          lastModified,
          format: extractImageFormat(file.name, file.type),
          starred: false,
          rotationDeg: 0,
        };

        registerLocalFolderBlob(item.id, file);
        setCachedImageBlob(objUrl, file);
        if (!cachedMeta || cachedMeta.width <= 0 || cachedMeta.height <= 0) {
          pendingDecode.push({ item, file });
        }
        return item;
      });

      objectUrlsRef.current = createdUrls;
      setFolderName(resolvedLabel);
      setItems(initialItems);
      setIsReadingFolder(false);
      onNotify?.(
        `Loaded ${initialItems.length} image${initialItems.length === 1 ? '' : 's'} from "${resolvedLabel}"${
          cacheHits > 0 ? ` (${cacheHits} restored from thumbnail cache)` : ''
        }.`
      );

      if (pendingDecode.length > 0) {
        await runThumbnailHydration(pendingDecode, genId);
      }
    },
    [onNotify, revokeStoredObjectUrls, runThumbnailHydration]
  );

  const handleFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const entries: DropFileWithPath[] = Array.from(fileList).map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
    await ingestFileList(entries);
    e.target.value = '';
  };

  const handleFilesInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const entries: DropFileWithPath[] = Array.from(fileList).map((file) => ({
      file,
      relativePath: file.name,
    }));
    await ingestFileList(entries, 'Selected Images');
    e.target.value = '';
  };

  const handleLoadSampleFolder = async () => {
    const genId = ++ingestGenerationRef.current;
    faceScanAbortRef.current?.abort();
    revokeStoredObjectUrls();
    setSelectedIds(new Set());
    setLightboxItemId(null);
    setSubfolderFilter('all');
    setFormatFilter('all');
    setSearchQuery('');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setOnlyHumanFaces(false);
    setFaceScanMap({});
    setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
    setVisibleLimit(60);

    const now = Date.now();
    const dayMs = 86_400_000;
    const sampleItems: FolderGalleryItem[] = SAMPLE_FOLDER_BLUEPRINT.map((bp, idx) => {
      const rel = `Sample_Shoot/${bp.subfolder}/${bp.filename}`;
      const lastModified = now - bp.lastModifiedOffsetDays * dayMs;
      const signature = buildFolderFileSignature(rel, bp.sizeBytes, 1);
      const cachedMeta = getCachedThumbnailMeta(signature);
      return {
        id: `sample_fg_${idx + 1}`,
        filename: bp.filename,
        relativePath: rel,
        subfolder: bp.subfolder,
        previewUrl: bp.previewUrl,
        thumbnailUrl: cachedMeta?.thumbnailUrl,
        fileSignature: signature,
        width: cachedMeta?.width || bp.width,
        height: cachedMeta?.height || bp.height,
        sizeBytes: bp.sizeBytes,
        lastModified,
        format: bp.format,
        starred: Boolean(bp.starred),
        rotationDeg: 0,
      };
    });

    setFolderName('Sample_Shoot');
    setItems(sampleItems);
    onNotify?.(`Loaded ${sampleItems.length} sample images across 2 subfolders.`);

    const uncached = sampleItems
      .filter((it) => !it.thumbnailUrl)
      .map((item) => ({ item }));
    if (uncached.length > 0) {
      await runThumbnailHydration(uncached, genId);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    const dataItems = e.dataTransfer?.items;
    if (dataItems && dataItems.length > 0) {
      const collected: DropFileWithPath[] = [];
      let usedEntries = false;
      for (const dtItem of Array.from(dataItems)) {
        const getEntry = (dtItem as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null })
          .webkitGetAsEntry;
        if (typeof getEntry === 'function') {
          const entry = getEntry.call(dtItem);
          if (entry) {
            usedEntries = true;
            const nested = await collectDroppedEntryFiles(entry, '');
            collected.push(...nested);
          }
        }
      }
      if (usedEntries && collected.length > 0) {
        await ingestFileList(collected);
        return;
      }
    }

    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      await ingestFileList(
        Array.from(files).map((file) => ({
          file,
          relativePath: file.name,
        })),
        'Dropped Images'
      );
    }
  };

  const handleClearGallery = () => {
    ingestGenerationRef.current += 1;
    faceScanAbortRef.current?.abort();
    revokeStoredObjectUrls();
    setItems([]);
    setFolderName('');
    setSelectedIds(new Set());
    setLightboxItemId(null);
    setSearchQuery('');
    setSubfolderFilter('all');
    setFormatFilter('all');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setOnlyHumanFaces(false);
    setFaceScanMap({});
    setFaceScanStatus({ isScanning: false, scanned: 0, total: 0, error: null });
    setVisibleLimit(60);
  };

  const handleToggleStar = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, starred: !item.starred } : item))
    );
  }, []);

  const handleRotateItem = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, rotationDeg: (item.rotationDeg + 90) % 360 } : item
      )
    );
  }, []);

  const subfolders = useMemo(() => summarizeSubfolders(items), [items]);
  const availableFormats = useMemo(() => extractAvailableFormats(items), [items]);
  const starredCount = useMemo(() => items.filter((i) => i.starred).length, [items]);
  const cachedThumbsCount = useMemo(
    () => items.filter((i) => Boolean(i.thumbnailUrl)).length,
    [items]
  );
  const totalBytes = useMemo(
    () => items.reduce((acc, it) => acc + (it.sizeBytes || 0), 0),
    [items]
  );
  const humanFaceCount = useMemo(
    () =>
      items.filter((it) => {
        const scan = faceScanMap[it.id];
        return Boolean(scan && !scan.error && scan.hasHumanFace);
      }).length,
    [items, faceScanMap]
  );
  const scannedFaceCount = useMemo(
    () => items.filter((it) => Boolean(faceScanMap[it.id])).length,
    [items, faceScanMap]
  );

  const visibleItems = useMemo(() => {
    const filtered = filterFolderGalleryItems(items, {
      query: searchQuery,
      subfolder: subfolderFilter,
      formatFilter,
      orientation: orientationFilter,
      favoritesOnly,
      onlyHumanFaces,
      faceScanMap,
    });
    return sortFolderGalleryItems(filtered, sortField, sortDirection);
  }, [
    items,
    searchQuery,
    subfolderFilter,
    formatFilter,
    orientationFilter,
    favoritesOnly,
    onlyHumanFaces,
    faceScanMap,
    sortField,
    sortDirection,
  ]);

  const orderedVisibleIds = useMemo(
    () => visibleItems.map((it) => it.id),
    [visibleItems]
  );

  const {
    dragBox,
    activeModifier,
    isDraggingMarquee,
    handleContainerMouseDown,
    handleContainerClickCapture,
    handleExplorerItemClick,
  } = useExplorerSelection({
    orderedVisibleIds,
    selectedIds,
    setSelectedIds,
    containerRef: galleryContainerRef,
  });

  const handleToggleSelect = useCallback(
    (id: string, e?: React.MouseEvent) => {
      handleExplorerItemClick(id, e || { shiftKey: false, ctrlKey: false, metaKey: false });
    },
    [handleExplorerItemClick]
  );

  const renderedCount = useMemo(
    () => computeProgressiveRenderCount(visibleItems.length, visibleLimit, 60),
    [visibleItems.length, visibleLimit]
  );
  const renderedItems = useMemo(
    () => visibleItems.slice(0, renderedCount),
    [visibleItems, renderedCount]
  );
  const hasMoreToRender = renderedCount < visibleItems.length;

  useEffect(() => {
    if (!hasMoreToRender || typeof IntersectionObserver === 'undefined') return;
    const node = loadMoreSentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleLimit((prev) => prev + 60);
        }
      },
      { rootMargin: '400px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreToRender, layoutMode]);

  const activeLightboxItem = useMemo(
    () => (lightboxItemId ? visibleItems.find((it) => it.id === lightboxItemId) || null : null),
    [lightboxItemId, visibleItems]
  );

  const actionTargets = useMemo(() => {
    if (selectedIds.size > 0) {
      return visibleItems.filter((it) => selectedIds.has(it.id));
    }
    return visibleItems;
  }, [selectedIds, visibleItems]);

  const handleBatchRotateSelected = () => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    setItems((prev) =>
      prev.map((it) =>
        targetSet.has(it.id) ? { ...it, rotationDeg: (it.rotationDeg + 90) % 360 } : it
      )
    );
    onNotify?.(`Rotated ${actionTargets.length} image(s) by 90°.`);
  };

  const handleBatchStarSelected = () => {
    if (actionTargets.length === 0) return;
    const targetSet = new Set(actionTargets.map((it) => it.id));
    const allStarred = actionTargets.every((it) => it.starred);
    setItems((prev) =>
      prev.map((it) => (targetSet.has(it.id) ? { ...it, starred: !allStarred } : it))
    );
    onNotify?.(
      allStarred
        ? `Removed star from ${actionTargets.length} image(s).`
        : `Starred ${actionTargets.length} image(s).`
    );
  };

  const handleScanHumanFaces = async () => {
    if (faceScanStatus.isScanning) {
      faceScanAbortRef.current?.abort();
      faceScanAbortRef.current = null;
      setFaceScanStatus((prev) => ({ ...prev, isScanning: false }));
      return;
    }

    const targets = items.filter((it) => !faceScanMap[it.id] || Boolean(faceScanMap[it.id].error));
    if (targets.length === 0) {
      setOnlyHumanFaces((prev) => !prev);
      return;
    }

    faceScanAbortRef.current?.abort();
    const controller = new AbortController();
    faceScanAbortRef.current = controller;

    const customLlm = loadCustomLlmSettings();
    const accumulated: Record<string, FaceScanResult> = { ...faceScanMap };
    setFaceScanStatus({ isScanning: true, scanned: 0, total: targets.length, error: null });

    let scannedSoFar = 0;
    const BATCH_SIZE = 6;

    try {
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        if (controller.signal.aborted) break;
        const chunk = targets.slice(i, i + BATCH_SIZE);

        if (usesCustomEndpointLlm(customLlm.provider)) {
          for (const item of chunk) {
            if (controller.signal.aborted) break;
            try {
              const dataUrl = await ensureImageDataUrlInBrowser(
                item.thumbnailUrl || item.previewUrl,
                512
              );
              const verdict = await scanHumanFaceWithCustomLlm(customLlm, {
                id: item.id,
                imageDataUrl: dataUrl,
                signal: controller.signal,
              });
              accumulated[item.id] = {
                hasHumanFace: verdict.hasHumanFace,
                faceCount: verdict.faceCount,
                confidence: verdict.confidence,
                subjectSummary: verdict.subjectSummary,
                error: verdict.error,
              };
            } catch (err: any) {
              accumulated[item.id] = {
                hasHumanFace: false,
                faceCount: 0,
                confidence: 0,
                subjectSummary: '',
                error: err?.message || 'LLM face scan failed',
              };
            }
          }
          setFaceScanMap({ ...accumulated });
        } else {
          const payloadImages = await Promise.all(
            chunk.map(async (item) => {
              let previewDataUrl: string | undefined;
              try {
                previewDataUrl = await ensureImageDataUrlInBrowser(
                  item.thumbnailUrl || item.previewUrl,
                  512
                );
              } catch {
                previewDataUrl = undefined;
              }
              return {
                id: item.id,
                url: item.previewUrl,
                thumbnailUrl: item.thumbnailUrl,
                filename: item.filename,
                previewDataUrl,
              };
            })
          );

          const { ok, data, error } = await fetchApiJson('/api/ai/human-face-filter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ images: payloadImages }),
            signal: controller.signal,
          });

          if (controller.signal.aborted) break;
          if (!ok || !data || !Array.isArray(data.results)) {
            throw new Error(data?.error || error || 'AI face detection failed.');
          }
          for (const row of data.results as Array<FaceScanResult & { id: string }>) {
            if (row && typeof row.id === 'string') {
              accumulated[row.id] = {
                hasHumanFace: Boolean(row.hasHumanFace),
                faceCount: Number(row.faceCount || 0),
                confidence: Number(row.confidence || 0),
                subjectSummary: String(row.subjectSummary || ''),
                error: row.error,
              };
            }
          }
          setFaceScanMap({ ...accumulated });
        }

        scannedSoFar += chunk.length;
        setFaceScanStatus({
          isScanning: true,
          scanned: Math.min(scannedSoFar, targets.length),
          total: targets.length,
          error: null,
        });
      }

      if (controller.signal.aborted) return;

      const matched = items.filter((it) => {
        const scan = accumulated[it.id];
        return Boolean(scan && !scan.error && scan.hasHumanFace);
      }).length;
      setFaceScanStatus({
        isScanning: false,
        scanned: targets.length,
        total: targets.length,
        error: null,
      });
      if (matched > 0) {
        setOnlyHumanFaces(true);
      }
      onNotify?.(`AI person scan complete: ${matched} photo(s) with human faces.`);
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      const msg = err?.message || 'AI person scan failed.';
      setFaceScanStatus({
        isScanning: false,
        scanned: scannedSoFar,
        total: targets.length,
        error: msg,
      });
      onNotify?.(msg);
    } finally {
      if (faceScanAbortRef.current === controller) {
        faceScanAbortRef.current = null;
      }
    }
  };

  return (
    <section
      aria-label="Local Folder Gallery Studio"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragActive(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragActive(false);
        }
      }}
      onDrop={handleDrop}
      className="space-y-5"
    >
      {/* Hidden native inputs for reliable iframe & desktop folder/file picking */}
      <input
        ref={folderInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFolderInputChange}
        className="hidden"
        aria-hidden="true"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilesInputChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Studio Header Card */}
      <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
              Folder Gallery
            </h1>
            {items.length > 0 ? (
              <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {folderName} · {visibleItems.length}
                {visibleItems.length !== items.length ? ` of ${items.length}` : ''} images ·{' '}
                {subfolders.length} folder{subfolders.length === 1 ? '' : 's'}
                {totalBytes > 0 ? ` · ${formatBytesCompact(totalBytes)}` : ''}
                {cachedThumbsCount > 0 ? ` · ${cachedThumbsCount} cached` : ''}
                {starredCount > 0 ? ` · ${starredCount} starred` : ''}
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                Pick any local folder or drop directories to browse photos with live grid zooming, multi-field sorting, and a fullscreen lightbox viewer.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              disabled={isReadingFolder}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span>{items.length > 0 ? 'Change Folder' : 'Pick Folder'}</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isReadingFolder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Pick Files</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSampleFolder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Try Sample Folder</span>
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={handleClearGallery}
                aria-label="Clear loaded folder"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Empty Folder Intake Dropzone */}
      {items.length === 0 && (
        <motion.div
          animate={{ scale: isDragActive ? 1.012 : 1 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className={`fv-surface border-2 border-dashed rounded-2xl p-10 sm:p-14 text-center transition-colors ${
            isDragActive
              ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
              : 'border-[#E2E2DF] dark:border-white/[0.12]'
          }`}
        >
          <div className="max-w-lg mx-auto space-y-4">
            <motion.div
              animate={{
                y: isDragActive ? -4 : 0,
                scale: isDragActive ? 1.08 : 1,
              }}
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              className="w-12 h-12 mx-auto rounded-2xl bg-[#EEEEEC] dark:bg-[#18181D] flex items-center justify-center text-blue-600 dark:text-blue-400"
            >
              <FolderOpen className="w-6 h-6" />
            </motion.div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-[#111113] dark:text-[#F4F4F6]">
                Drop a folder here or pick a directory
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Supports nested subfolders, JPG, PNG, WebP, GIF, AVIF, and SVG. All thumbnails, sorting, and zooming stay 100% private in your browser.
              </p>
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Choose Local Folder</span>
              </button>
              <button
                type="button"
                onClick={handleLoadSampleFolder}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Load Sample Shoot (10 Photos)</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* Gallery Controls Bar & Views */}
      {items.length > 0 && (
        <>
          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
            {/* Row 1: Search, Filters, Sort, Zoom & View Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Search & Filter Group */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-40">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search filename..."
                    aria-label="Search gallery images"
                    className="w-full h-9 pl-8 pr-7 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {subfolders.length > 1 && (
                  <select
                    aria-label="Filter by subfolder"
                    value={subfolderFilter}
                    onChange={(e) => setSubfolderFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value="all">Folders ({items.length})</option>
                    {subfolders.map((sf) => (
                      <option key={sf.name} value={sf.name}>
                        {sf.name} ({sf.count})
                      </option>
                    ))}
                  </select>
                )}

                {availableFormats.length > 1 && (
                  <select
                    aria-label="Filter by image format"
                    value={formatFilter}
                    onChange={(e) => setFormatFilter(e.target.value)}
                    className="h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                  >
                    <option value="all">All Formats</option>
                    {availableFormats.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Filter by orientation"
                  value={orientationFilter}
                  onChange={(e) =>
                    setOrientationFilter(e.target.value as GalleryOrientationFilter)
                  }
                  className="h-9 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  <option value="all">All Ratios</option>
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                  <option value="square">Square</option>
                </select>

                <button
                  type="button"
                  onClick={() => setFavoritesOnly((f) => !f)}
                  aria-pressed={favoritesOnly}
                  aria-label="Filter starred favorites"
                  className={`h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    favoritesOnly
                      ? 'bg-amber-500/15 border-amber-400/60 text-amber-700 dark:text-amber-300'
                      : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${favoritesOnly ? 'fill-amber-400' : ''}`} />
                  <span className="font-mono tabular-nums">{starredCount}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (scannedFaceCount >= items.length && !faceScanStatus.isScanning) {
                      setOnlyHumanFaces((prev) => !prev);
                    } else {
                      void handleScanHumanFaces();
                    }
                  }}
                  aria-pressed={onlyHumanFaces}
                  title="Scan images with AI to isolate photos with human faces"
                  className={`h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    onlyHumanFaces
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : faceScanStatus.isScanning
                        ? 'bg-blue-600/10 border-blue-500/40 text-blue-700 dark:text-blue-300'
                        : 'bg-[#EEEEEC] dark:bg-[#18181D] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                  }`}
                >
                  {faceScanStatus.isScanning ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                      <span className="font-mono tabular-nums">
                        {faceScanStatus.scanned}/{faceScanStatus.total}
                      </span>
                    </>
                  ) : (
                    <>
                      <ScanFace
                        className={`w-3.5 h-3.5 ${
                          onlyHumanFaces
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-blue-600 dark:text-blue-400'
                        }`}
                      />
                      <span>
                        {scannedFaceCount > 0 ? `Person (${humanFaceCount})` : 'AI Person'}
                      </span>
                    </>
                  )}
                </button>
              </div>

              {/* Sort, Thumbnail Zoom & Layout Group */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-1">
                  <select
                    aria-label="Sort gallery by"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as GallerySortField)}
                    className="h-7 px-1.5 bg-transparent text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none cursor-pointer"
                  >
                    <option value="name">Sort: Name</option>
                    <option value="date">Sort: Date Modified</option>
                    <option value="size">Sort: File Size</option>
                    <option value="resolution">Sort: Resolution</option>
                    <option value="aspect">Sort: Aspect Ratio</option>
                    <option value="folder">Sort: Folder</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))
                    }
                    aria-label={`Sort direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
                    title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
                    className="h-7 px-2 rounded-lg bg-white dark:bg-[#27272F] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    {sortDirection === 'asc' ? (
                      <>
                        <ArrowUpNarrowWide className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Asc</span>
                      </>
                    ) : (
                      <>
                        <ArrowDownWideNarrow className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Desc</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Grid Zoom Density Slider (Left = Smaller/Compact, Right = Larger Thumbnails) */}
                {layoutMode !== 'list' && (
                  <div className="inline-flex items-center gap-1.5 h-9 px-2 rounded-xl bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.min(5, z + 1))}
                      aria-label="Smaller thumbnails"
                      title="Smaller thumbnails (more columns)"
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      step={1}
                      value={6 - gridZoom}
                      onChange={(e) => setGridZoom(6 - Number(e.target.value))}
                      aria-label="Thumbnail zoom size"
                      className="w-14 accent-blue-600 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.max(1, z - 1))}
                      aria-label="Larger thumbnails"
                      title="Larger thumbnails"
                      className="text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {layoutMode === 'grid' && (
                  <button
                    type="button"
                    onClick={() =>
                      setGridFitMode((m) => (m === 'cover' ? 'contain' : 'cover'))
                    }
                    aria-label={`Thumbnail framing: ${gridFitMode}`}
                    className="h-9 px-2.5 rounded-xl bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {gridFitMode === 'cover' ? (
                      <>
                        <Maximize className="w-3.5 h-3.5 text-zinc-500" />
                        <span>Fill</span>
                      </>
                    ) : (
                      <>
                        <Minimize className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        <span>Fit</span>
                      </>
                    )}
                  </button>
                )}

                {/* Layout Mode Segmented Control */}
                <div
                  role="group"
                  aria-label="Gallery layout mode"
                  className="inline-flex items-center p-1 bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl"
                >
                  {(
                    [
                      { id: 'grid', label: 'Grid', icon: LayoutGrid },
                      { id: 'masonry', label: 'Masonry', icon: Columns3 },
                      { id: 'list', label: 'List', icon: ListIcon },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const active = layoutMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setLayoutMode(id)}
                        aria-pressed={active}
                        className={`relative inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'text-[#111113] dark:text-[#F4F4F6]'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-zinc-200'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="folder-layout-mode"
                            transition={{ type: 'spring', stiffness: 480, damping: 36 }}
                            className="absolute inset-0 rounded-lg bg-white dark:bg-[#27272F] shadow-xs"
                          />
                        )}
                        <Icon className="relative z-10 w-3.5 h-3.5" />
                        <span className="relative z-10 hidden sm:inline">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Row 2: Batch Selection, Quick Preview Actions & Studio Handoff */}
            <div className="pt-2.5 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (
                      visibleItems.length > 0 &&
                      visibleItems.every((it) => selectedIds.has(it.id))
                    ) {
                      setSelectedIds(new Set());
                    } else {
                      setSelectedIds(new Set(visibleItems.map((it) => it.id)));
                    }
                  }}
                  className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  {visibleItems.length > 0 &&
                  visibleItems.every((it) => selectedIds.has(it.id))
                    ? 'Deselect All'
                    : `Select Visible (${visibleItems.length})`}
                </button>
                {selectedIds.size > 0 && (
                  <>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      · {selectedIds.size} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-rose-600 dark:text-rose-400 hover:underline font-medium cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
                <span
                  title="File Explorer shortcuts: Drag box to select · Shift+Click for range · Ctrl+Click to toggle · Ctrl+A to select matching · Esc to clear"
                  className="hidden 2xl:inline text-[11px] font-mono text-zinc-400 dark:text-zinc-500 pl-1"
                >
                  · Drag box · Shift/Ctrl · Ctrl+A
                </span>

                {actionTargets.length > 0 && (
                  <div className="inline-flex items-center gap-1 pl-2 border-l border-[#E2E2DF] dark:border-white/[0.1]">
                    <button
                      type="button"
                      onClick={handleBatchStarSelected}
                      title="Toggle star on selected or visible images"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] hover:bg-[#E2E2DF] dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Star className="w-3 h-3 text-amber-500" />
                      <span className="hidden sm:inline">Star</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBatchRotateSelected}
                      title="Rotate selected or visible images 90° clockwise"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] hover:bg-[#E2E2DF] dark:hover:bg-white/[0.1] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap"
                    >
                      <RotateCw className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Rotate 90°</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                  Send {selectedIds.size > 0 ? `${actionTargets.length} selected` : `all ${actionTargets.length} visible`} to studio:
                </span>
                {onStageInTray && (
                  <button
                    type="button"
                    onClick={() => onStageInTray(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                    title="Stage images into cross-studio Working Tray"
                  >
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>+ Tray</span>
                  </button>
                )}

                {onSendToImageEditor && (
                  <button
                    type="button"
                    onClick={() => onSendToImageEditor(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Edit Photo</span>
                  </button>
                )}

                {onSendToGifMaker && (
                  <button
                    type="button"
                    onClick={() => onSendToGifMaker(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>GIF89a</span>
                  </button>
                )}

                {onSendToHumanClassifier && (
                  <button
                    type="button"
                    onClick={() => onSendToHumanClassifier(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Face Sort</span>
                  </button>
                )}

                {onSendToGemmaCaptioner && (
                  <button
                    type="button"
                    onClick={() => onSendToGemmaCaptioner(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>AI Assistant</span>
                  </button>
                )}

                {onSendToImageGen && (
                  <button
                    type="button"
                    onClick={() => {
                      const mapped = toScrapedImages(actionTargets);
                      if (mapped.length > 1) {
                        onSendToImageGen(mapped);
                      } else if (mapped[0]) {
                        onSendToImageGen(mapped[0]);
                      }
                    }}
                    disabled={actionTargets.length === 0}
                    title="Send selected or visible photos to AI Edit (single or Batch Queue)"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{actionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Empty Filter State / Gallery Marquee Container */}
          {visibleItems.length === 0 ? (
            <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                No images match the current filter criteria.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSubfolderFilter('all');
                  setFormatFilter('all');
                  setOrientationFilter('all');
                  setFavoritesOnly(false);
                  setOnlyHumanFaces(false);
                }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div
              ref={galleryContainerRef}
              data-testid="folder-marquee-zone"
              onMouseDown={handleContainerMouseDown}
              onClickCapture={handleContainerClickCapture}
              className={`p-2 -m-2 rounded-2xl ${isDraggingMarquee ? 'select-none' : ''}`}
            >
              {layoutMode === 'grid' ? (
                /* GRID VIEW */
                <div
                  data-testid="folder-gallery-grid"
                  className={`grid gap-4 ${getGridColumnClasses(gridZoom)}`}
                >
                  {renderedItems.map((item, cardIndex) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={cardIndex}
                      variant="grid"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      faceScan={faceScanMap[item.id]}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                    />
                  ))}
                </div>
              ) : layoutMode === 'masonry' ? (
                /* MASONRY WATERFALL VIEW */
                <div
                  data-testid="folder-gallery-masonry"
                  className={`gap-4 space-y-4 ${getMasonryColumnClasses(gridZoom)}`}
                >
                  {renderedItems.map((item, cardIndex) => (
                    <FolderGalleryCard
                      key={item.id}
                      item={item}
                      cardIndex={cardIndex}
                      variant="masonry"
                      gridFitMode={gridFitMode}
                      isSelected={selectedIds.has(item.id)}
                      faceScan={faceScanMap[item.id]}
                      onOpenLightbox={setLightboxItemId}
                      onToggleSelect={handleToggleSelect}
                      onToggleStar={handleToggleStar}
                    />
                  ))}
                </div>
              ) : (
                /* LIST DETAILS VIEW */
                <div
                  data-testid="folder-gallery-list"
                  className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-x-auto"
                >
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400">
                        <th className="py-2.5 px-3 font-semibold w-10">Sel</th>
                        <th className="py-2.5 px-3 font-semibold">Image</th>
                        <th className="py-2.5 px-3 font-semibold">Folder</th>
                        <th className="py-2.5 px-3 font-semibold">Dimensions</th>
                        <th className="py-2.5 px-3 font-semibold">MP</th>
                        <th className="py-2.5 px-3 font-semibold">Size</th>
                        <th className="py-2.5 px-3 font-semibold">Modified</th>
                        <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06]">
                      {renderedItems.map((item) => {
                        const isSelected = selectedIds.has(item.id);
                        return (
                          <tr
                            key={item.id}
                            data-selectable-id={item.id}
                            data-selected={isSelected ? 'true' : 'false'}
                            onClick={(e) => {
                              if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                e.preventDefault();
                                handleToggleSelect(item.id, e);
                              }
                            }}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-blue-50/70 dark:bg-blue-950/25'
                                : 'hover:bg-[#EEEEEC]/75 dark:hover:bg-white/[0.03]'
                            }`}
                          >
                            <td className="py-2 px-3">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleSelect(item.id, e);
                                }}
                                aria-label={`Select ${item.filename}`}
                                className="rounded border-zinc-300 accent-blue-600 cursor-pointer"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <button
                                type="button"
                                data-marquee-surface="true"
                                onClick={(e) => {
                                  if (e.ctrlKey || e.metaKey || e.shiftKey) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleToggleSelect(item.id, e);
                                    return;
                                  }
                                  setLightboxItemId(item.id);
                                }}
                                className="flex items-center gap-2.5 text-left group cursor-pointer"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={item.thumbnailUrl || item.previewUrl}
                                  alt={item.filename}
                                  draggable={false}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  decoding="async"
                                  className="w-9 h-9 rounded-lg object-cover shrink-0 bg-[#EEEEEC] dark:bg-[#09090B]"
                                />
                                <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate max-w-[220px]">
                                  {item.filename}
                                </span>
                              </button>
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                              {item.subfolder}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {item.width > 0 ? `${item.width}×${item.height}` : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {formatMegapixels(item.width, item.height)}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                              {item.sizeBytes > 0 ? formatBytesCompact(item.sizeBytes) : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {formatGalleryDate(item.lastModified)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleToggleStar(item.id)}
                                  aria-label={`Star ${item.filename}`}
                                  className={`p-1.5 rounded-lg cursor-pointer ${
                                    item.starred
                                      ? 'text-amber-500'
                                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                                  }`}
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${item.starred ? 'fill-amber-400' : ''}`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setLightboxItemId(item.id)}
                                  aria-label={`View ${item.filename}`}
                                  className="px-2.5 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:bg-blue-600 hover:text-white transition-colors cursor-pointer"
                                >
                                  Open
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <MarqueeSelectionBox
            box={dragBox}
            selectedCount={selectedIds.size}
            modifier={activeModifier}
          />

          {/* Progressive batch loader sentinel for large directories */}
          {hasMoreToRender && (
            <div
              ref={loadMoreSentinelRef}
              className="flex items-center justify-center gap-3 py-4 text-xs text-zinc-500 dark:text-zinc-400"
            >
              <span className="font-mono tabular-nums">
                Showing {renderedCount} of {visibleItems.length}
              </span>
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 120)}
                className="px-3.5 py-1.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 transition-colors cursor-pointer"
              >
                Load More
              </button>
              <button
                type="button"
                onClick={() => setVisibleLimit(visibleItems.length)}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
              >
                Show All ({visibleItems.length})
              </button>
            </div>
          )}
        </>
      )}

      {/* Fullscreen Lightbox Modal with Zoom, Pan, Rotate, Slideshow & Studio Handoff */}
      <FolderLightboxModal
        item={activeLightboxItem}
        items={visibleItems}
        faceScan={activeLightboxItem ? faceScanMap[activeLightboxItem.id] : undefined}
        onClose={() => setLightboxItemId(null)}
        onSelectItem={(next) => setLightboxItemId(next.id)}
        onToggleStar={handleToggleStar}
        onRotateItem={handleRotateItem}
        onSendToImageEditor={
          onSendToImageEditor ? (it) => onSendToImageEditor(toScrapedImages([it])) : undefined
        }
        onSendToGifMaker={
          onSendToGifMaker ? (it) => onSendToGifMaker(toScrapedImages([it])) : undefined
        }
        onSendToHumanClassifier={
          onSendToHumanClassifier
            ? (it) => onSendToHumanClassifier(toScrapedImages([it]))
            : undefined
        }
        onSendToGemmaCaptioner={
          onSendToGemmaCaptioner ? (it) => onSendToGemmaCaptioner(toScrapedImages([it])) : undefined
        }
        onSendToImageGen={
          onSendToImageGen ? (it) => onSendToImageGen(toScrapedImages([it])[0]) : undefined
        }
        onStageInTray={
          onStageInTray ? (it) => onStageInTray(toScrapedImages([it])) : undefined
        }
      />
    </section>
  );
};
