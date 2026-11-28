'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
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
  Download,
  Crop,
  Wand2,
  Film,
  Maximize,
  Minimize,
  Layers,
  Users,
  ScanFace,
  ShieldCheck,
  FolderDown,
  RotateCw,
  SlidersHorizontal,
  Loader2,
  FileArchive,
} from 'lucide-react';
import {
  FolderGalleryItem,
  GalleryLayoutMode,
  GalleryOrientationFilter,
  GallerySortDirection,
  GallerySortField,
  buildFolderFileSignature,
  buildPresetAwareFolderArchivePaths,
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
  shouldStoreArchiveEntry,
  sortFolderGalleryItems,
  summarizeSubfolders,
} from '../utils/folderGalleryLogic';
import {
  clearLocalFolderBlobs,
  extractDimensionsAndThumbnail,
  getCachedThumbnailMeta,
  registerLocalFolderBlob,
  resolveFolderItemBlob,
} from '../utils/folderThumbnailCache';
import { setCachedImageBlob } from '../utils/clientImageCache';
import { computeSha256Hex, formatSha256SumsText, type ChecksumEntry } from '../utils/checksumUtils';
import { formatBytesCompact, type ResizeConfig } from '../utils/imageTransformLogic';
import { processImageInBrowser } from '../utils/browserImageProcessor';
import {
  type ArchiveFormat,
  triggerBlobDownload,
} from '../utils/downloader';
import {
  BATCH_EXPORT_PRESETS_EVENT,
  type BatchExportPreset,
  type BatchExportPresetsEventDetail,
  exportPresetToOutputConfig,
  formatPresetSummary,
  getActiveExportPreset,
} from '../utils/batchExportPresets';
import { loadCustomLlmSettings } from '../utils/customLlmConfig';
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

import heroOpticalBenchImg from '../assets/images/hero_optical_bench_1795633734818.jpg';
import bentoPrismImg from '../assets/images/bento_prism_grading_1795633735516.jpg';
import studioDarkroomImg from '../assets/images/studio_hero_darkroom_1795110056551.jpg';
import studioLensImg from '../assets/images/studio_bento_lens_1795110057979.jpg';

const DEFAULT_ORIGINAL_RESIZE: ResizeConfig = {
  mode: 'original',
  width: 1920,
  height: 1080,
  maxEdge: 1600,
  percent: 100,
  lockAspect: true,
  fit: 'cover',
};

interface FolderGalleryStudioProps {
  onNotify?: (msg: string) => void;
  onSendToCropResize?: (images: ScrapedImage[]) => void;
  onSendToFilterStudio?: (images: ScrapedImage[]) => void;
  onSendToGifMaker?: (images: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (images: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (images: ScrapedImage[]) => void;
  onSendToImageGen?: (image: ScrapedImage) => void;
  onStageInTray?: (images: ScrapedImage[]) => void;
  onOpenChecksumVerifier?: (
    images: ScrapedImage[],
    initialEntries?: ChecksumEntry[],
    initialTab?: 'manifest' | 'verify'
  ) => void;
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
  onSendToCropResize,
  onSendToFilterStudio,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onStageInTray,
  onOpenChecksumVerifier,
}) => {
  const [items, setItems] = useState<FolderGalleryItem[]>([]);
  const [folderName, setFolderName] = useState<string>('');
  const [isReadingFolder, setIsReadingFolder] = useState<boolean>(false);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);
  const [isZipping, setIsZipping] = useState<boolean>(false);
  const [isSavingToFolder, setIsSavingToFolder] = useState<boolean>(false);
  const [exportProgressText, setExportProgressText] = useState<string | null>(null);

  // Batch Export Presets & Archive Format
  const [activePreset, setActivePreset] = useState<BatchExportPreset | null>(() =>
    getActiveExportPreset()
  );
  const [applyActivePreset, setApplyActivePreset] = useState<boolean>(() =>
    Boolean(getActiveExportPreset())
  );
  const [archiveFormat, setArchiveFormat] = useState<ArchiveFormat>(
    () => getActiveExportPreset()?.archiveFormat || '7z'
  );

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
  const objectUrlsRef = useRef<string[]>([]);
  const ingestGenerationRef = useRef<number>(0);
  const faceScanAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const onPresetsChanged = (event: Event) => {
      const detail = (event as CustomEvent<BatchExportPresetsEventDetail>).detail;
      const nextActive = detail?.activePreset ?? null;
      setActivePreset(nextActive);
      if (nextActive) {
        setApplyActivePreset(true);
        setArchiveFormat(nextActive.archiveFormat);
      } else {
        setApplyActivePreset(false);
      }
    };
    window.addEventListener(BATCH_EXPORT_PRESETS_EVENT, onPresetsChanged);
    return () => {
      window.removeEventListener(BATCH_EXPORT_PRESETS_EVENT, onPresetsChanged);
    };
  }, []);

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

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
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

        if (customLlm.provider !== 'builtin') {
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

  const prepareTargetBlobs = useCallback(
    async (
      targets: FolderGalleryItem[],
      onStep?: (done: number, total: number) => void
    ): Promise<Array<{ item: FolderGalleryItem; targetPath: string; blob: Blob; sha256: string }>> => {
      const activeToApply = applyActivePreset && activePreset ? activePreset : null;
      const outputConfig = activeToApply ? exportPresetToOutputConfig(activeToApply) : null;
      const resizeConfig = activeToApply ? activeToApply.resize : null;
      const targetPaths = buildPresetAwareFolderArchivePaths(targets, {
        outputConfig,
        resize: resizeConfig,
      });

      const results: Array<{
        item: FolderGalleryItem;
        targetPath: string;
        blob: Blob;
        sha256: string;
      } | null> = new Array(targets.length).fill(null);

      let cursor = 0;
      let done = 0;
      const workerCount = Math.min(4, targets.length);

      await Promise.all(
        Array.from({ length: workerCount }, async () => {
          while (true) {
            const idx = cursor++;
            if (idx >= targets.length) break;
            const it = targets[idx];
            const targetPath = targetPaths[idx];
            try {
              const needsTransform =
                Boolean(
                  activeToApply &&
                    (activeToApply.outputFormat !== 'keep' ||
                      activeToApply.resize.mode !== 'original')
                ) || it.rotationDeg % 360 !== 0;

              let finalBlob: Blob | null = null;
              if (needsTransform) {
                const processed = await processImageInBrowser(it.previewUrl, it.filename, {
                  cropEnabled: false,
                  resize: resizeConfig || DEFAULT_ORIGINAL_RESIZE,
                  output: outputConfig || {
                    format: 'keep',
                    quality: 92,
                    suffix: '',
                    preserveSubfolders: true,
                  },
                  rotationDeg: it.rotationDeg,
                });
                finalBlob = processed.blob;
              } else {
                finalBlob = await resolveFolderItemBlob(it.id, it.previewUrl);
                if (finalBlob && finalBlob.size > 0) {
                  setCachedImageBlob(it.previewUrl, finalBlob);
                }
              }

              if (finalBlob && finalBlob.size > 0) {
                const sha256 = await computeSha256Hex(finalBlob).catch(() => '');
                results[idx] = { item: it, targetPath, blob: finalBlob, sha256 };
              }
            } catch {
              // skip unreadable item
            } finally {
              done++;
              onStep?.(done, targets.length);
            }
          }
        })
      );

      return results.filter(
        (r): r is { item: FolderGalleryItem; targetPath: string; blob: Blob; sha256: string } =>
          r !== null
      );
    },
    [activePreset, applyActivePreset]
  );

  const handleDownloadArchive = async () => {
    if (actionTargets.length === 0 || isZipping) return;
    setIsZipping(true);
    setExportProgressText(`Preparing 0/${actionTargets.length} images...`);

    try {
      const prepared = await prepareTargetBlobs(actionTargets, (done, total) => {
        setExportProgressText(`Preparing ${done}/${total} images...`);
      });

      if (prepared.length === 0) {
        onNotify?.('No readable images found to package.');
        return;
      }

      const safeFolder = (folderName || 'folder_gallery').replace(/[^a-zA-Z0-9_-]+/g, '_');

      if (archiveFormat === '7z') {
        setExportProgressText(`Compressing ${prepared.length} files into .7Z (LZMA2)...`);
        try {
          const formData = new FormData();
          const metadataPayload = {
            archiveName: `${safeFolder}_${prepared.length}img`,
            format: '7z',
            onlyFullRes: false,
            streamProgress: false,
            images: prepared.map((entry) => {
              const slashIdx = entry.targetPath.lastIndexOf('/');
              const dirPart = slashIdx !== -1 ? entry.targetPath.slice(0, slashIdx) : '';
              const basePart =
                slashIdx !== -1 ? entry.targetPath.slice(slashIdx + 1) : entry.targetPath;
              return {
                url: entry.item.previewUrl,
                filename: basePart,
                galleryTitle: dirPart || undefined,
              };
            }),
          };
          formData.append('metadata', JSON.stringify(metadataPayload));
          prepared.forEach((entry, idx) => {
            const slashIdx = entry.targetPath.lastIndexOf('/');
            const basePart =
              slashIdx !== -1 ? entry.targetPath.slice(slashIdx + 1) : entry.targetPath;
            formData.append(`cached_${idx}`, entry.blob, basePart);
          });

          const resp = await fetch('/api/download-zip', {
            method: 'POST',
            body: formData,
          });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const archiveBlob = await resp.blob();
          if (!archiveBlob || archiveBlob.size === 0) {
            throw new Error('Empty .7Z archive returned');
          }
          const archiveFilename = `${safeFolder}_${prepared.length}img.7z`;
          triggerBlobDownload(archiveBlob, archiveFilename);
          onNotify?.(
            `Downloaded ${prepared.length} images + SHA256SUMS.txt as .7Z LZMA2 archive${
              applyActivePreset && activePreset ? ` (${activePreset.name})` : ''
            }.`
          );
          return;
        } catch {
          onNotify?.('Server .7Z packager unavailable; falling back to browser .ZIP archive.');
        }
      }

      setExportProgressText(`Packaging ${prepared.length} files into .ZIP...`);
      const zip = new JSZip();
      const checksumEntries: ChecksumEntry[] = [];
      for (const entry of prepared) {
        zip.file(entry.targetPath, entry.blob, {
          compression: shouldStoreArchiveEntry(entry.targetPath) ? 'STORE' : 'DEFLATE',
        });
        if (entry.sha256) {
          const baseName = entry.targetPath.includes('/')
            ? entry.targetPath.slice(entry.targetPath.lastIndexOf('/') + 1)
            : entry.targetPath;
          checksumEntries.push({
            id: entry.item.id,
            filename: baseName,
            relativePath: entry.targetPath,
            sha256: entry.sha256,
            bytes: entry.blob.size,
          });
        }
      }

      const zipFilename = `${safeFolder}_${prepared.length}img.zip`;
      if (checksumEntries.length > 0) {
        const manifestText = formatSha256SumsText(checksumEntries, [
          `FrameVault Folder Gallery Archive (${zipFilename})`,
          `Images included: ${checksumEntries.length} of ${actionTargets.length}`,
          `Verify after extraction with: sha256sum -c SHA256SUMS.txt`,
        ]);
        zip.file('SHA256SUMS.txt', manifestText, { compression: 'DEFLATE' });
      }

      const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      triggerBlobDownload(zipBlob, zipFilename);
      onNotify?.(
        `Downloaded ${prepared.length} images + SHA256SUMS.txt as .ZIP archive${
          applyActivePreset && activePreset ? ` (${activePreset.name})` : ''
        }.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not build archive.';
      onNotify?.(msg);
    } finally {
      setIsZipping(false);
      setExportProgressText(null);
    }
  };

  const handleSaveToFolder = async () => {
    if (actionTargets.length === 0 || isSavingToFolder || isZipping) return;

    let directoryHandle: any = null;
    if (typeof (window as any).showDirectoryPicker === 'function') {
      try {
        directoryHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }

    setIsSavingToFolder(true);
    setExportProgressText(`Exporting 0/${actionTargets.length} images...`);

    try {
      const prepared = await prepareTargetBlobs(actionTargets, (done, total) => {
        setExportProgressText(`Processing ${done}/${total} images...`);
      });

      if (prepared.length === 0) {
        onNotify?.('No readable images found to export.');
        return;
      }

      const checksumEntries: ChecksumEntry[] = [];
      for (let i = 0; i < prepared.length; i++) {
        const entry = prepared[i];
        setExportProgressText(`Writing ${i + 1}/${prepared.length}...`);

        if (directoryHandle) {
          const segments = entry.targetPath.split('/').filter(Boolean);
          const fileName = segments.pop() || entry.item.filename;
          let targetDir = directoryHandle;
          for (const seg of segments) {
            targetDir = await targetDir.getDirectoryHandle(seg, { create: true });
          }
          const fileHandle = await targetDir.getFileHandle(fileName, { create: true });
          const writable = await fileHandle.createWritable();
          await writable.write(entry.blob);
          await writable.close();
        } else {
          const baseName = entry.targetPath.includes('/')
            ? entry.targetPath.slice(entry.targetPath.lastIndexOf('/') + 1)
            : entry.targetPath;
          triggerBlobDownload(entry.blob, baseName);
        }

        if (entry.sha256) {
          const baseName = entry.targetPath.includes('/')
            ? entry.targetPath.slice(entry.targetPath.lastIndexOf('/') + 1)
            : entry.targetPath;
          checksumEntries.push({
            id: entry.item.id,
            filename: baseName,
            relativePath: entry.targetPath,
            sha256: entry.sha256,
            bytes: entry.blob.size,
          });
        }
      }

      if (directoryHandle && checksumEntries.length > 0) {
        try {
          const sumsText = formatSha256SumsText(checksumEntries, [
            `FrameVault Folder Export Checksums (${folderName || 'Folder Gallery'})`,
            `Exported: ${checksumEntries.length} images`,
            `Verify locally with: sha256sum -c SHA256SUMS.txt`,
          ]);
          const sumsHandle = await directoryHandle.getFileHandle('SHA256SUMS.txt', {
            create: true,
          });
          const writable = await sumsHandle.createWritable();
          await writable.write(new Blob([sumsText], { type: 'text/plain;charset=utf-8' }));
          await writable.close();
        } catch {
          // ignore if sidecar cannot be written
        }
      }

      onNotify?.(
        directoryHandle
          ? `Saved ${prepared.length} image(s) + SHA256SUMS.txt directly to folder.`
          : `Downloaded ${prepared.length} image(s) directly to your device.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Folder export failed.';
      onNotify?.(msg);
    } finally {
      setIsSavingToFolder(false);
      setExportProgressText(null);
    }
  };

  const handleOpenChecksums = async () => {
    if (!onOpenChecksumVerifier || actionTargets.length === 0) return;
    // Warm local blobs in memory cache so ChecksumVerifierModal resolves blob:/sample URLs at 0ms
    await Promise.all(
      actionTargets.slice(0, 60).map(async (it) => {
        const blob = await resolveFolderItemBlob(it.id, it.previewUrl).catch(() => null);
        if (blob && blob.size > 0) {
          setCachedImageBlob(it.previewUrl, blob);
        }
      })
    );
    onOpenChecksumVerifier(toScrapedImages(actionTargets), undefined, 'manifest');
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
      <div className="bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0F141F] dark:text-[#F3F6FA] tracking-tight">
              Folder Gallery
            </h1>
            {items.length > 0 ? (
              <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                {folderName} · {visibleItems.length}
                {visibleItems.length !== items.length ? ` of ${items.length}` : ''} images ·{' '}
                {subfolders.length} folder{subfolders.length === 1 ? '' : 's'}
                {totalBytes > 0 ? ` · ${formatBytesCompact(totalBytes)}` : ''}
                {cachedThumbsCount > 0 ? ` · ${cachedThumbsCount} cached` : ''}
                {starredCount > 0 ? ` · ${starredCount} starred` : ''}
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-100 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Pick Files</span>
            </button>

            <button
              type="button"
              onClick={handleLoadSampleFolder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-100 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Try Sample Folder</span>
            </button>

            {items.length > 0 && (
              <button
                type="button"
                onClick={handleClearGallery}
                aria-label="Clear loaded folder"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
        <div
          className={`bg-white dark:bg-[#0E121B] border-2 border-dashed rounded-2xl p-10 sm:p-14 text-center transition-colors ${
            isDragActive
              ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/20'
              : 'border-[#DCE1EB] dark:border-white/[0.12]'
          }`}
        >
          <div className="max-w-lg mx-auto space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EEF1F6] dark:bg-white/[0.06] flex items-center justify-center text-blue-600 dark:text-blue-400">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-[#0F141F] dark:text-[#F3F6FA]">
                Drop a folder here or pick a directory
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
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
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-100 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Load Sample Shoot (10 Photos)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gallery Controls Bar & Views */}
      {items.length > 0 && (
        <>
          <div className="bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl p-4 space-y-3">
            {/* Row 1: Search, Filters, Sort, Zoom & View Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Search & Filter Group */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-40">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search filename..."
                    aria-label="Search gallery images"
                    className="w-full h-9 pl-8 pr-7 rounded-xl bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1] text-xs text-[#0F141F] dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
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
                    className="h-9 px-2.5 rounded-xl bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1] text-xs text-[#0F141F] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                    className="h-9 px-2.5 rounded-xl bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1] text-xs text-[#0F141F] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                  className="h-9 px-2.5 rounded-xl bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1] text-xs text-[#0F141F] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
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
                      : 'bg-[#F4F6F9] dark:bg-[#090C12] border-[#DCE1EB] dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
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
                        : 'bg-[#F4F6F9] dark:bg-[#090C12] border-[#DCE1EB] dark:border-white/[0.1] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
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
                <div className="inline-flex items-center gap-1 bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1] rounded-xl p-1">
                  <select
                    aria-label="Sort gallery by"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as GallerySortField)}
                    className="h-7 px-1.5 bg-transparent text-xs font-medium text-[#0F141F] dark:text-slate-100 focus:outline-none cursor-pointer"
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
                    className="h-7 px-2 rounded-lg bg-white dark:bg-[#151C28] border border-[#DCE1EB] dark:border-white/[0.08] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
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
                  <div className="inline-flex items-center gap-1.5 h-9 px-2 rounded-xl bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1]">
                    <button
                      type="button"
                      onClick={() => setGridZoom((z) => Math.min(5, z + 1))}
                      aria-label="Smaller thumbnails"
                      title="Smaller thumbnails (more columns)"
                      className="text-slate-500 hover:text-[#0F141F] dark:hover:text-white cursor-pointer"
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
                      className="text-slate-500 hover:text-[#0F141F] dark:hover:text-white cursor-pointer"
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
                    className="h-9 px-2.5 rounded-xl bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {gridFitMode === 'cover' ? (
                      <>
                        <Maximize className="w-3.5 h-3.5 text-slate-500" />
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
                  className="inline-flex items-center p-1 bg-[#F4F6F9] dark:bg-[#090C12] border border-[#DCE1EB] dark:border-white/[0.1] rounded-xl"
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
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#182030] text-[#0F141F] dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-[#0F141F] dark:hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Row 2: Batch Selection, Quick Edits & Export Presets */}
            <div className="pt-2.5 border-t border-[#DCE1EB]/80 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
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
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    · {selectedIds.size} selected
                  </span>
                )}

                {actionTargets.length > 0 && (
                  <div className="inline-flex items-center gap-1 pl-1 border-l border-[#DCE1EB] dark:border-white/[0.1]">
                    <button
                      type="button"
                      onClick={handleBatchStarSelected}
                      title="Toggle star on selected or visible images"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.05] hover:bg-slate-200/70 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-300 font-medium cursor-pointer whitespace-nowrap"
                    >
                      <Star className="w-3 h-3 text-amber-500" />
                      <span className="hidden sm:inline">Star</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleBatchRotateSelected}
                      title="Rotate selected or visible images 90° clockwise"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.05] hover:bg-slate-200/70 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-300 font-medium cursor-pointer whitespace-nowrap"
                    >
                      <RotateCw className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                      <span className="hidden sm:inline">Rotate 90°</span>
                    </button>
                  </div>
                )}

                {activePreset && (
                  <button
                    type="button"
                    onClick={() => setApplyActivePreset((v) => !v)}
                    aria-pressed={applyActivePreset}
                    title={`Toggle applying active Batch Export Preset (${formatPresetSummary(activePreset)})`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      applyActivePreset
                        ? 'bg-blue-600/12 border-blue-600/40 text-blue-700 dark:text-blue-300'
                        : 'bg-[#F4F6F9] dark:bg-white/[0.04] border-[#DCE1EB] dark:border-white/[0.08] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span className="truncate max-w-[180px]">
                      Preset: {activePreset.name}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {/* Archive format (.7Z / .ZIP) + Export Actions */}
                <div className="inline-flex items-center rounded-lg border border-[#DCE1EB] dark:border-white/[0.1] bg-[#F4F6F9] dark:bg-[#090C12] p-0.5">
                  {(['7z', 'zip'] as const).map((fmt) => {
                    const active = archiveFormat === fmt;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setArchiveFormat(fmt)}
                        aria-pressed={active}
                        className={`px-2 py-1 rounded-md text-[11px] font-mono font-semibold uppercase transition-colors cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#182030] text-[#0F141F] dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-[#0F141F] dark:hover:text-slate-200'
                        }`}
                      >
                        .{fmt}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={handleDownloadArchive}
                  disabled={actionTargets.length === 0 || isZipping || isSavingToFolder}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F141F] hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isZipping ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isZipping
                      ? exportProgressText || 'Packaging...'
                      : `Download .${archiveFormat.toUpperCase()} (${actionTargets.length})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveToFolder}
                  disabled={actionTargets.length === 0 || isSavingToFolder || isZipping}
                  title="Save images and SHA256SUMS.txt directly to a chosen output folder"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  {isSavingToFolder ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                  ) : (
                    <FolderDown className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  )}
                  <span>Save Folder</span>
                </button>

                {onOpenChecksumVerifier && (
                  <button
                    type="button"
                    onClick={handleOpenChecksums}
                    disabled={actionTargets.length === 0}
                    title="Verify file integrity and export SHA256SUMS.txt manifest"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Checksums</span>
                  </button>
                )}
              </div>
            </div>

            {/* Row 3: Cross-Studio Pipeline Routing */}
            <div className="pt-2 border-t border-[#DCE1EB]/70 dark:border-white/[0.05] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Send {selectedIds.size > 0 ? `${actionTargets.length} selected` : `all ${actionTargets.length} visible`} to studio:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {onStageInTray && (
                  <button
                    type="button"
                    onClick={() => onStageInTray(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                    title="Stage images into cross-studio Working Tray"
                  >
                    <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>+ Tray</span>
                  </button>
                )}

                {onSendToCropResize && (
                  <button
                    type="button"
                    onClick={() => onSendToCropResize(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Crop className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Crop &amp; Resize</span>
                  </button>
                )}

                {onSendToFilterStudio && (
                  <button
                    type="button"
                    onClick={() => onSendToFilterStudio(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Filters</span>
                  </button>
                )}

                {onSendToGifMaker && (
                  <button
                    type="button"
                    onClick={() => onSendToGifMaker(toScrapedImages(actionTargets))}
                    disabled={actionTargets.length === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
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
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Vision LLM</span>
                  </button>
                )}

                {onSendToImageGen && (
                  <button
                    type="button"
                    onClick={() => {
                      if (actionTargets[0]) {
                        onSendToImageGen(toScrapedImages([actionTargets[0]])[0]);
                      }
                    }}
                    disabled={actionTargets.length === 0}
                    title="Send first selected/visible photo as Img2Img reference"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>Img2Img</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Empty Filter State */}
          {visibleItems.length === 0 ? (
            <div className="bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#0F141F] dark:text-slate-100">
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
          ) : layoutMode === 'grid' ? (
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
              className="bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl overflow-x-auto"
            >
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#DCE1EB] dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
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
                <tbody className="divide-y divide-[#DCE1EB]/70 dark:divide-white/[0.06]">
                  {renderedItems.map((item) => {
                    const isSelected = selectedIds.has(item.id);
                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-[#F4F6F9]/75 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(item.id)}
                            aria-label={`Select ${item.filename}`}
                            className="rounded border-slate-300 accent-blue-600 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <button
                            type="button"
                            onClick={() => setLightboxItemId(item.id)}
                            className="flex items-center gap-2.5 text-left group cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.thumbnailUrl || item.previewUrl}
                              alt={item.filename}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              decoding="async"
                              className="w-9 h-9 rounded-lg object-cover shrink-0 bg-[#EEF1F6] dark:bg-[#090C12]"
                            />
                            <span className="font-semibold text-[#0F141F] dark:text-[#F3F6FA] group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate max-w-[220px]">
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
                              className="px-2.5 py-1 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] text-xs font-semibold text-[#0F141F] dark:text-slate-200 hover:bg-blue-600 hover:text-white transition-colors cursor-pointer"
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

          {/* Progressive batch loader sentinel for large directories */}
          {hasMoreToRender && (
            <div
              ref={loadMoreSentinelRef}
              className="flex items-center justify-center gap-3 py-4 text-xs text-slate-500 dark:text-slate-400"
            >
              <span className="font-mono tabular-nums">
                Showing {renderedCount} of {visibleItems.length}
              </span>
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 120)}
                className="px-3.5 py-1.5 rounded-lg bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.1] font-semibold text-[#0F141F] dark:text-slate-100 hover:border-blue-500 transition-colors cursor-pointer"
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
        onSendToCropResize={
          onSendToCropResize ? (it) => onSendToCropResize(toScrapedImages([it])) : undefined
        }
        onSendToFilterStudio={
          onSendToFilterStudio ? (it) => onSendToFilterStudio(toScrapedImages([it])) : undefined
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
