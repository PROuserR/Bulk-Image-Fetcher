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
  RotateCcw,
  Loader2,
  Download,
  FolderX,
  ArrowUp,
  ArrowDown,
  Network,
} from 'lucide-react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  buildFolderFileSignature,
  buildUniqueFolderArchivePaths,
  computeProgressiveRenderCount,
  extractAvailableFormats,
  extractImageFormat,
  extractSubfolderPath,
  filterFolderGalleryItems,
  formatGalleryDate,
  formatMegapixels,
  getGridColumnClasses,
  getMasonryColumnClasses,
  hasActiveGalleryFilters,
  isSupportedGalleryImageFile,
  shouldStoreArchiveEntry,
  sortFolderGalleryItems,
  summarizeSelectionStats,
  summarizeSubfolders,
  toggleListSortColumn,
} from '../utils/folderGalleryLogic';
import {
  clearLocalFolderBlobs,
  extractDimensionsAndThumbnail,
  getCachedThumbnailMeta,
  registerLocalFolderBlob,
  resolveFolderItemBlob,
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

import {
  ARTISTIC_SAMPLE_COLLECTION,
  type ArtisticSampleAsset,
} from '../utils/artisticGalleryAssets';

interface FolderGalleryStudioProps {
  onNotify?: (msg: string) => void;
  onOpenSmbGallery?: () => void;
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

const SAMPLE_FOLDER_BLUEPRINT: ArtisticSampleAsset[] = ARTISTIC_SAMPLE_COLLECTION;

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
  onOpenSmbGallery,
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
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);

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
      const rel = `Curated_Atelier/${bp.subfolder}/${bp.filename}`;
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

    setFolderName('Curated_Atelier');
    setItems(sampleItems);
    onNotify?.(`Loaded ${sampleItems.length} artistic works across 4 collections.`);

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

  const activeFiltersApplied = useMemo(
    () =>
      hasActiveGalleryFilters({
        query: searchQuery,
        subfolder: subfolderFilter,
        formatFilter,
        orientation: orientationFilter,
        favoritesOnly,
        onlyHumanFaces,
      }),
    [searchQuery, subfolderFilter, formatFilter, orientationFilter, favoritesOnly, onlyHumanFaces]
  );

  const selectionStats = useMemo(
    () => summarizeSelectionStats(items, selectedIds),
    [items, selectedIds]
  );

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setSubfolderFilter('all');
    setFormatFilter('all');
    setOrientationFilter('all');
    setFavoritesOnly(false);
    setOnlyHumanFaces(false);
  }, []);

  const handleListColumnSort = useCallback(
    (clickedField: GallerySortField) => {
      const next = toggleListSortColumn(sortField, sortDirection, clickedField);
      setSortField(next.field);
      setSortDirection(next.direction);
    },
    [sortField, sortDirection]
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

  const handleExportSelectionZip = async () => {
    if (actionTargets.length === 0 || isExportingZip) return;
    setIsExportingZip(true);
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const archivePaths = buildUniqueFolderArchivePaths(actionTargets);
      let added = 0;

      for (let i = 0; i < actionTargets.length; i++) {
        const target = actionTargets[i];
        const blob = await resolveFolderItemBlob(target.id, target.previewUrl);
        if (!blob || blob.size === 0) continue;
        const entryPath = archivePaths[i] || target.filename;
        zip.file(entryPath, blob, {
          compression: shouldStoreArchiveEntry(entryPath) ? 'STORE' : 'DEFLATE',
        });
        added++;
      }

      if (added === 0) {
        onNotify?.('No readable image bytes found to package into a .ZIP archive.');
        return;
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      const safeName = (folderName || 'folder_gallery').replace(/[^a-zA-Z0-9._-]+/g, '_');
      a.href = url;
      a.download = `${safeName}_${added}_images.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onNotify?.(`Exported ${added} image(s) to ${safeName}_${added}_images.zip.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ZIP export failed.';
      onNotify?.(msg);
    } finally {
      setIsExportingZip(false);
    }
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

      {/* Empty State: Single Unified Studio Intake Stage */}
      {items.length === 0 ? (
        <motion.div
          animate={{ scale: isDragActive ? 1.008 : 1 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className={`fv-surface border rounded-2xl p-6 sm:p-8 lg:p-10 transition-colors ${
            isDragActive
              ? 'border-blue-600 ring-2 ring-blue-600/20 bg-blue-50/30 dark:bg-blue-950/20'
              : 'border-[#E2E2DF] dark:border-white/[0.08]'
          }`}
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
            {/* Left: Editorial Heading, Metadata & Folder/File Actions */}
            <div className="lg:col-span-7 space-y-5">
              <div className="space-y-2.5">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight leading-[1.15]">
                  Folder Gallery
                </h1>
                <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-xl">
                  Open any local directory or drop folders anywhere here to inspect photos with live grid zooming, multi-field sorting, AI face isolation, and a fullscreen lightbox viewer.
                </p>
              </div>

              <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                Subfolders · JPG · PNG · WebP · GIF · AVIF · SVG · 100% browser-private
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  disabled={isReadingFolder}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Pick Folder</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isReadingFolder}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Pick Files</span>
                </button>

                {onOpenSmbGallery && (
                  <button
                    type="button"
                    onClick={onOpenSmbGallery}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Network className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Online SMB Gallery</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right: Integrated Drop Target & Sample Contact Sheet */}
            <div
              className={`lg:col-span-5 rounded-xl border border-dashed p-5 space-y-4 transition-colors ${
                isDragActive
                  ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/25'
                  : 'border-[#D5D5D0] dark:border-white/[0.14] bg-[#F6F6F4]/70 dark:bg-[#09090B]/60'
              }`}
            >
              <div className="flex items-center gap-3">
                <motion.div
                  animate={{
                    y: isDragActive ? -3 : 0,
                    scale: isDragActive ? 1.06 : 1,
                  }}
                  transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                  className="w-10 h-10 rounded-xl bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0"
                >
                  <FolderOpen className="w-5 h-5" />
                </motion.div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    Drop a folder or images here
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Or explore the gallery with a curated fine-art collection
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2" aria-hidden="true">
                {SAMPLE_FOLDER_BLUEPRINT.slice(0, 4).map((sample) => (
                  <div
                    key={sample.filename}
                    className="aspect-[4/3] rounded-lg overflow-hidden bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF]/70 dark:border-white/[0.06]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sample.previewUrl}
                      alt=""
                      className="w-full h-full object-cover"
                      loading="eager"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={handleLoadSampleFolder}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 dark:hover:border-blue-500/50 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Try Sample Exhibition (6 Works)</span>
              </button>
            </div>
          </div>
        </motion.div>
      ) : (
        /* Loaded State: Unboxed Studio Header + Single Streamlined Toolbar */
        <>
          <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-0.5">
            <div className="space-y-1 min-w-0">
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                Folder Gallery
              </h1>
              <p className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 leading-relaxed break-words">
                {folderName} · {visibleItems.length}
                {visibleItems.length !== items.length ? ` of ${items.length}` : ''} images ·{' '}
                {subfolders.length} folder{subfolders.length === 1 ? '' : 's'}
                {totalBytes > 0 ? ` · ${formatBytesCompact(totalBytes)}` : ''}
                {cachedThumbsCount > 0 ? ` · ${cachedThumbsCount} cached` : ''}
                {starredCount > 0 ? ` · ${starredCount} starred` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                disabled={isReadingFolder}
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Change Folder</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isReadingFolder}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-300 dark:hover:border-white/20 text-[#111113] dark:text-[#F4F4F6] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Pick Files</span>
              </button>

              <button
                type="button"
                onClick={handleClearGallery}
                aria-label="Close loaded folder"
                className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderX className="w-3.5 h-3.5" />
                <span>Close Folder</span>
              </button>
            </div>
          </header>

          <div className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl divide-y divide-[#E2E2DF]/70 dark:divide-white/[0.06] overflow-hidden">
            {/* Subfolder Album Navigation Bar (1-click segmented tabs for <=12 folders, dropdown otherwise) */}
            {subfolders.length > 1 && subfolders.length <= 12 && (
              <div
                role="tablist"
                aria-label="Filter by collection subfolder"
                className="px-3.5 py-2 flex items-center gap-1.5 overflow-x-auto bg-[#F6F6F4]/50 dark:bg-white/[0.01]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={subfolderFilter === 'all'}
                  onClick={() => setSubfolderFilter('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subfolderFilter === 'all'
                      ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113]'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06]'
                  }`}
                >
                  All <span className="font-mono tabular-nums opacity-75">({items.length})</span>
                </button>
                {subfolders.map((sf) => {
                  const active = subfolderFilter === sf.name;
                  return (
                    <button
                      key={sf.name}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSubfolderFilter(sf.name)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#111113] dark:bg-white text-white dark:text-[#111113]'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {sf.name}{' '}
                      <span className="font-mono tabular-nums opacity-75">({sf.count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Row 1: Search, Filters, Sort, Zoom & View Switch */}
            <div className="p-3 sm:px-3.5 flex flex-wrap items-center justify-between gap-2">
              {/* Search & Filter Group */}
              <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0 basis-full xl:basis-auto">
                <div className="relative w-full sm:w-44 lg:w-52">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search filename or folder..."
                    aria-label="Search gallery images"
                    className="w-full h-8.5 pl-8 pr-7 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {subfolders.length > 12 && (
                  <select
                    aria-label="Filter by subfolder"
                    value={subfolderFilter}
                    onChange={(e) => setSubfolderFilter(e.target.value)}
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                  className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                  className={`h-8.5 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    favoritesOnly
                      ? 'bg-amber-500/15 border-amber-400/60 text-amber-700 dark:text-amber-300'
                      : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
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
                  className={`h-8.5 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    onlyHumanFaces
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : faceScanStatus.isScanning
                        ? 'bg-blue-600/10 border-blue-500/40 text-blue-700 dark:text-blue-300'
                        : 'bg-[#F6F6F4] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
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

                {activeFiltersApplied && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    aria-label="Reset all gallery filters"
                    className="h-8.5 px-2.5 rounded-xl text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Sort, Thumbnail Zoom & Layout Group */}
              <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
                <div className="inline-flex items-center gap-1 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl p-0.5">
                  <select
                    aria-label="Sort gallery by"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as GallerySortField)}
                    className="h-7 px-2 bg-transparent text-xs font-medium text-[#111113] dark:text-[#F4F4F6] focus:outline-none cursor-pointer"
                  >
                    <option value="name">Name</option>
                    <option value="date">Date</option>
                    <option value="size">Size</option>
                    <option value="resolution">Resolution</option>
                    <option value="aspect">Aspect</option>
                    <option value="folder">Folder</option>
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

                {/* Grid Zoom Density Slider (Left = Compact, Right = Large) */}
                {layoutMode !== 'list' && (
                  <div className="inline-flex items-center gap-1.5 h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]">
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
                    className="h-8.5 px-2.5 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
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
                  className="inline-flex items-center p-0.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl"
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
                        className={`relative inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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

            {/* Row 2: Selection & Studio Handoff Dock */}
            <div className="px-3.5 sm:px-4 py-2 bg-[#F6F6F4]/60 dark:bg-white/[0.015] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                {selectionStats.count > 0 && (
                  <>
                    <span
                      data-testid="folder-selection-summary"
                      className="font-mono tabular-nums text-slate-700 dark:text-slate-200 font-medium"
                    >
                      · {selectionStats.count} selected
                      {selectionStats.totalBytes > 0
                        ? ` (${formatBytesCompact(selectionStats.totalBytes)})`
                        : ''}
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

                {actionTargets.length > 0 && (
                  <div className="inline-flex items-center gap-0.5 sm:pl-2 sm:border-l border-[#E2E2DF] dark:border-white/[0.1]">
                    <button
                      type="button"
                      onClick={handleBatchStarSelected}
                      title="Toggle star on selected or visible images"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Star className="w-3 h-3 text-amber-500" />
                      <span className="hidden sm:inline">Star</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBatchRotateSelected}
                      title="Rotate selected or visible images 90° clockwise"
                      className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <RotateCw className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Rotate 90°</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 min-w-0">
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mr-1">
                  Send {selectedIds.size > 0 ? `${actionTargets.length}` : `visible (${actionTargets.length})`} to:
                </span>
                {onStageInTray && (
                  <button
                    type="button"
                    onClick={() => onStageInTray(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500/60 text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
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
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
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
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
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
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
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
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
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
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] text-[#111113] dark:text-[#F4F4F6] font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{actionTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleExportSelectionZip()}
                  disabled={actionTargets.length === 0 || isExportingZip}
                  title="Download selected or visible images as a clean .ZIP archive preserving subfolder structure"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111113] dark:bg-white text-white dark:text-[#111113] hover:opacity-90 font-semibold transition-opacity whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  {isExportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Export .ZIP</span>
                </button>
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
                onClick={handleResetFilters}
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
                      onRotateItem={handleRotateItem}
                    />
                  ))}
                </div>
              ) : layoutMode === 'masonry' ? (
                /* MASONRY WATERFALL VIEW */
                <div
                  data-testid="folder-gallery-masonry"
                  className={`gap-4 ${getMasonryColumnClasses(gridZoom)}`}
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
                      onRotateItem={handleRotateItem}
                    />
                  ))}
                </div>
              ) : (
                /* LIST DETAILS VIEW (Sortable Column Headers + Row Actions) */
                <div
                  data-testid="folder-gallery-list"
                  className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl overflow-x-auto"
                >
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E2DF] dark:border-white/[0.08] text-zinc-500 dark:text-zinc-400">
                        <th className="py-2.5 px-3 font-semibold w-10">Sel</th>
                        {(
                          [
                            { label: 'Image', field: 'name' },
                            { label: 'Folder', field: 'folder' },
                            { label: 'Dimensions', field: 'resolution' },
                          ] as const
                        ).map(({ label, field }) => {
                          const isColActive = sortField === field;
                          return (
                            <th key={field} className="py-2.5 px-3 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleListColumnSort(field)}
                                className="inline-flex items-center gap-1 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                              >
                                <span>{label}</span>
                                {isColActive &&
                                  (sortDirection === 'asc' ? (
                                    <ArrowUp className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                  ) : (
                                    <ArrowDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                  ))}
                              </button>
                            </th>
                          );
                        })}
                        <th className="py-2.5 px-3 font-semibold">MP</th>
                        {(
                          [
                            { label: 'Size', field: 'size' },
                            { label: 'Modified', field: 'date' },
                          ] as const
                        ).map(({ label, field }) => {
                          const isColActive = sortField === field;
                          return (
                            <th key={field} className="py-2.5 px-3 font-semibold">
                              <button
                                type="button"
                                onClick={() => handleListColumnSort(field)}
                                className="inline-flex items-center gap-1 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                              >
                                <span>{label}</span>
                                {isColActive &&
                                  (sortDirection === 'asc' ? (
                                    <ArrowUp className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                  ) : (
                                    <ArrowDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                  ))}
                              </button>
                            </th>
                          );
                        })}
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
                                  style={
                                    item.rotationDeg
                                      ? { transform: `rotate(${item.rotationDeg}deg)` }
                                      : undefined
                                  }
                                  className="w-9 h-9 rounded-lg object-cover shrink-0 bg-[#EEEEEC] dark:bg-[#09090B] transition-transform"
                                />
                                <span className="font-semibold text-[#111113] dark:text-[#F4F4F6] group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate max-w-[220px]">
                                  {item.filename}
                                </span>
                              </button>
                            </td>
                            <td className="py-2 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {item.subfolder}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {item.width > 0 ? `${item.width}×${item.height}` : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {formatMegapixels(item.width, item.height)}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {item.sizeBytes > 0 ? formatBytesCompact(item.sizeBytes) : '—'}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatGalleryDate(item.lastModified)}
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleRotateItem(item.id)}
                                  aria-label={`Rotate ${item.filename} 90 degrees`}
                                  title="Rotate 90°"
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                >
                                  <RotateCw className="w-3.5 h-3.5" />
                                </button>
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
                                {onSendToImageEditor && (
                                  <button
                                    type="button"
                                    onClick={() => onSendToImageEditor(toScrapedImages([item]))}
                                    aria-label={`Edit ${item.filename} in Photo Editor`}
                                    title="Open in Photo Editor"
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                                  >
                                    <SlidersHorizontal className="w-3.5 h-3.5" />
                                  </button>
                                )}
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

      {/* Fullscreen Lightbox Modal with Zoom, Pan, Rotate, Matte, Slideshow & Studio Handoff */}
      <FolderLightboxModal
        item={activeLightboxItem}
        items={visibleItems}
        selectedIds={selectedIds}
        faceScan={activeLightboxItem ? faceScanMap[activeLightboxItem.id] : undefined}
        onClose={() => setLightboxItemId(null)}
        onSelectItem={(next) => setLightboxItemId(next.id)}
        onToggleSelect={(id) => handleToggleSelect(id)}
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
