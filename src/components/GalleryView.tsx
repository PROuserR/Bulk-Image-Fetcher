'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { motion } from 'motion/react';
import {
  Download,
  Maximize2,
  CheckSquare,
  Square,
  FileArchive,
  Sparkles,
  ExternalLink,
  Image as ImageIcon,
  ImageOff,
  ImagePlus,
  Check,
  Link2,
  RotateCcw,
  Layers,
  FolderDown,
  Loader2,
  PlusCircle,
  LayoutGrid,
  RectangleHorizontal,
  Search,
  SlidersHorizontal,
  Users,
  Wand2,
  Film,
  FolderTree,
  List,
  AlertCircle,
  ScanFace,
  ShieldCheck,
  ChevronDown,
  FileJson,
  X,
  Eye,
  EyeOff,
  Columns2,
  Star,
} from 'lucide-react';
import {
  ScrapedImage,
  GalleryFilterState,
  DEFAULT_GALLERY_FILTERS,
  PreviewStateInfo,
  FaceScanResult,
  OrientationFilter,
  isMasterImage,
  isBlankOrPlaceholderUrl,
  filterScrapedImages,
  countActiveFilters,
  getFilterFacetCounts,
  getEffectiveDimensions,
} from '../utils/scraperLogic';
import {
  canCompareSelection,
  computeNextWindowLimit,
  computeTriageCounts,
  estimateImageByteSizeLabel,
  filterImagesByTriage,
  GALLERY_WINDOW_INITIAL,
  GALLERY_WINDOW_STEP,
  sliceWindowedItems,
  type RatingMap,
  type TriageFilterMode,
  type TriageFlag,
  type TriageMap,
} from '../utils/galleryTriageLogic';
import type { NestedGallerySummary } from '../utils/nestedGalleryLogic';
import {
  downloadFileToDisk,
  triggerTextDownload,
  buildDownloadFileUrl,
  buildViewImageUrl,
  ArchiveFormat,
} from '../utils/downloader';
import {
  buildProxyImageUrl,
  getOrCreateCachedBlobUrl,
  getWorkingPreviewUrl,
  registerWorkingPreviewUrl,
  warmImageBlobCacheFromLoadedPreview,
} from '../utils/clientImageCache';
import type { ArchiveDownloadProgress } from '../utils/archiveDownloader';
import { FilterChipsRow, BooleanFilterKey, FaceScanStatusSummary } from './FilterStackBar';
import { useExplorerSelection } from '../hooks/useExplorerSelection';
import { MarqueeSelectionBox } from './MarqueeSelectionBox';

const FullImageLinksModal = dynamic(
  () => import('./FullImageLinksModal').then((m) => m.FullImageLinksModal),
  { ssr: false }
);
const CompareImagesModal = dynamic(
  () => import('./CompareImagesModal').then((m) => m.CompareImagesModal),
  { ssr: false }
);

interface GalleryViewProps {
  images: ScrapedImage[];
  pageTitle: string;
  sourceUrl: string;
  unshrunkCount: number;
  nestedGalleries?: NestedGallerySummary[];
  onSelectImage: (image: ScrapedImage) => void;
  onBatchDownloadZip: (selectedImages: ScrapedImage[], format?: ArchiveFormat) => void;
  onDownloadIndividually?: (
    selectedImages: ScrapedImage[],
    options?: { saveToFolder?: boolean }
  ) => void;
  isDownloadingZip: boolean;
  isDirectSaving?: boolean;
  downloadProgress?: string | null;
  archiveProgress?: ArchiveDownloadProgress | null;
  onPauseArchiveDownload?: () => void;
  onResumeArchiveDownload?: () => void;
  onCancelArchiveDownload?: () => void;
  onDismissArchiveDownload?: () => void;
  onRetryMissingArchive?: () => void;
  faceScanMap?: Record<string, FaceScanResult>;
  faceScanStatus?: FaceScanStatusSummary;
  onScanHumanFaces?: (targetImages: ScrapedImage[]) => Promise<boolean>;
  hasMorePosts?: boolean;
  isLoadingMorePosts?: boolean;
  onLoadMorePosts?: () => void;
  totalProfilePosts?: number;
  onSendToImageEditor?: (targetImages: ScrapedImage[]) => void;
  onSendToGifMaker?: (targetImages: ScrapedImage[]) => void;
  onSendToHumanClassifier?: (targetImages: ScrapedImage[]) => void;
  onSendToGemmaCaptioner?: (targetImages: ScrapedImage[]) => void;
  onSendToImageGen?: (targetImages: ScrapedImage[]) => void;
  onStageInTray?: (targetImages: ScrapedImage[]) => void;
  onOpenChecksumVerifier?: (targetImages: ScrapedImage[]) => void;
  showPreviews?: boolean;
  onToggleShowPreviews?: (show?: boolean) => void;
  triageMap?: TriageMap;
  ratingMap?: RatingMap;
  onSetTriage?: (ids: string[], flag: TriageFlag) => void;
  onSetRating?: (ids: string[], rating: number) => void;
}

interface GalleryCardProps {
  img: ScrapedImage;
  cardIndex: number;
  sourceUrl: string;
  isSelected: boolean;
  aspectMode: 'wide' | 'contact';
  isPreviewEnabled?: boolean;
  previewInfo?: PreviewStateInfo;
  faceScan?: FaceScanResult;
  triageFlag?: TriageFlag;
  starRating?: number;
  onToggleSelect: (id: string, e: React.MouseEvent) => void;
  onCardClick: (img: ScrapedImage, e: React.MouseEvent) => void;
  onSelectImage: (img: ScrapedImage) => void;
  onPreviewUpdate: (id: string, info: PreviewStateInfo) => void;
  onRevealPreview?: (id: string) => void;
  onQuickTriage?: (id: string, flag: TriageFlag) => void;
}

const GalleryCard: React.FC<GalleryCardProps> = React.memo(({
  img,
  cardIndex,
  sourceUrl,
  isSelected,
  aspectMode,
  isPreviewEnabled = true,
  previewInfo,
  faceScan,
  triageFlag = null,
  starRating = 0,
  onToggleSelect,
  onCardClick,
  onSelectImage,
  onPreviewUpdate,
  onRevealPreview,
  onQuickTriage,
}) => {
  const candidateUrls = useMemo(() => {
    if (!isPreviewEnabled) return [];
    const urls: string[] = [];
    const addCandidate = (u?: string) => {
      if (u && !isBlankOrPlaceholderUrl(u) && !urls.includes(u)) {
        urls.push(u);
      }
    };
    const cachedBlobUrl = img.fullUrl ? getOrCreateCachedBlobUrl(img.fullUrl) : undefined;
    if (cachedBlobUrl) {
      addCandidate(cachedBlobUrl);
    }
    const knownWorking = img.fullUrl || img.thumbnailUrl
      ? getWorkingPreviewUrl(img.fullUrl || img.thumbnailUrl)
      : undefined;
    if (knownWorking) {
      addCandidate(knownWorking);
    }
    if (img.isUnshrunk) {
      addCandidate(img.fullUrl);
      addCandidate(img.thumbnailUrl);
    } else {
      addCandidate(img.thumbnailUrl);
      addCandidate(img.fullUrl);
    }
    addCandidate(img.fallbackUrl);
    const proxyTarget = img.fullUrl || img.thumbnailUrl;
    if (proxyTarget && !isBlankOrPlaceholderUrl(proxyTarget)) {
      const proxyUrl = buildProxyImageUrl(proxyTarget, sourceUrl || '');
      if (!urls.includes(proxyUrl)) urls.push(proxyUrl);
    }
    return urls;
  }, [isPreviewEnabled, img.thumbnailUrl, img.fullUrl, img.fallbackUrl, img.isUnshrunk, sourceUrl]);

  const [candidateIdx, setCandidateIdx] = useState<number>(0);

  useEffect(() => {
    setCandidateIdx(0);
    if (!isPreviewEnabled) return;
    if (candidateUrls.length === 0) {
      onPreviewUpdate(img.id, { status: 'broken' });
    }
  }, [img.id, isPreviewEnabled, candidateUrls.length, onPreviewUpdate]);

  const activeSrc = candidateUrls[candidateIdx];
  const isBroken = candidateIdx >= candidateUrls.length || previewInfo?.status === 'broken';
  const isLoaded = previewInfo?.status === 'loaded';
  const dims = getEffectiveDimensions(img, previewInfo);
  const isMaster = isMasterImage(img, previewInfo);
  const sizeEstimate = estimateImageByteSizeLabel(img, previewInfo);

  const advanceFallback = () => {
    if (candidateIdx + 1 < candidateUrls.length) {
      setCandidateIdx((prev) => prev + 1);
    } else {
      setCandidateIdx(candidateUrls.length);
      onPreviewUpdate(img.id, { status: 'broken' });
    }
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: 0.22,
        delay: Math.min(cardIndex, 11) * 0.022,
        ease: [0.16, 1, 0.3, 1],
      }}
      whileHover={{ y: -2 }}
      data-selectable-id={img.id}
      data-selected={isSelected ? 'true' : 'false'}
      data-triage={triageFlag || 'none'}
      onClick={(e) => onCardClick(img, e)}
      className={`fv-card-contain group fv-surface border rounded-xl overflow-hidden transition-colors duration-150 flex flex-col cursor-pointer select-none ${
        isSelected
          ? 'border-blue-600 ring-2 ring-blue-600/20 shadow-sm'
          : triageFlag === 'reject'
            ? 'border-rose-500/40 opacity-75 hover:opacity-100'
            : triageFlag === 'keep'
              ? 'border-emerald-500/50 hover:border-emerald-500'
              : 'border-[#E2E2DF] dark:border-white/[0.08] hover:border-zinc-400 dark:hover:border-white/20'
      }`}
    >
      {/* Thumbnail Viewport */}
      <div
        className={`relative ${
          aspectMode === 'wide' ? 'aspect-video' : 'aspect-[4/3]'
        } bg-[#EEEEEC] dark:bg-[#09090B] overflow-hidden flex items-center justify-center`}
      >
        {!isPreviewEnabled ? (
          <div className="flex flex-col items-center justify-center p-4 text-center gap-2">
            <div className="w-9 h-9 rounded-full bg-zinc-200/80 dark:bg-zinc-800/80 flex items-center justify-center text-zinc-500 dark:text-zinc-400">
              <EyeOff className="w-4 h-4" />
            </div>
            <div className="space-y-0.5">
              <span className="block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                Preview Hidden · Data Saver
              </span>
              <span className="block text-[10px] font-mono uppercase text-zinc-500 dark:text-zinc-400">
                {img.format} · {dims.width && dims.height ? `${dims.width}×${dims.height}` : dims.tier.toUpperCase()}
                {sizeEstimate ? ` · ${sizeEstimate}` : ''}
              </span>
            </div>
            {onRevealPreview && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRevealPreview(img.id);
                }}
                className="relative z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200 transition-colors cursor-pointer"
              >
                <Eye className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                <span>Load Preview</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {!isBroken && !isLoaded && (
              <div className="absolute inset-0 animate-pulse bg-zinc-200/80 dark:bg-zinc-800/60" />
            )}

            {!isBroken && activeSrc ? (
              <img
                data-face-img-id={img.id}
                data-full-url={img.fullUrl}
                src={activeSrc}
                alt={img.altText}
                draggable={false}
                loading={cardIndex < 12 ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={cardIndex < 8 ? 'high' : 'auto'}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const target = e.currentTarget;
                  if (target.naturalWidth <= 1 || target.naturalHeight <= 1) {
                    advanceFallback();
                    return;
                  }
                  if (activeSrc && (img.fullUrl || img.thumbnailUrl)) {
                    registerWorkingPreviewUrl(img.fullUrl || img.thumbnailUrl, activeSrc);
                    if (img.fullUrl) {
                      void warmImageBlobCacheFromLoadedPreview(img.fullUrl, activeSrc);
                    }
                  }
                  onPreviewUpdate(img.id, {
                    status: 'loaded',
                    naturalWidth: target.naturalWidth,
                    naturalHeight: target.naturalHeight,
                  });
                }}
                onError={advanceFallback}
                className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out ${
                  isLoaded ? 'opacity-100' : 'opacity-0'
                }`}
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-4 text-center text-zinc-400 dark:text-zinc-500">
                <ImageOff className="w-6 h-6 mb-1.5 opacity-70" />
                <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Preview unavailable
                </span>
              </div>
            )}
          </>
        )}

        {/* Top-left Select Checkbox */}
        <button
          type="button"
          onClick={(e) => onToggleSelect(img.id, e)}
          className={`absolute top-2.5 left-2.5 z-10 w-7 h-7 rounded-md backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
            isSelected
              ? 'bg-blue-600 text-white'
              : 'bg-zinc-950/60 text-white hover:bg-zinc-950/85'
          }`}
          aria-label={`Select ${img.filename}`}
          aria-pressed={isSelected}
        >
          {isSelected ? (
            <Check className="w-4 h-4 stroke-[2.75]" />
          ) : (
            <div className="w-3.5 h-3.5 rounded-[3px] border border-white/75" />
          )}
        </button>

        {/* Top-right Quick Triage Micro-Buttons (visible on hover or when tagged) */}
        {onQuickTriage && (
          <div
            className={`absolute top-2.5 right-2.5 z-10 flex items-center gap-1 transition-opacity duration-150 ${
              triageFlag ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickTriage(img.id, triageFlag === 'keep' ? null : 'keep');
              }}
              aria-label={`Mark ${img.filename} as Keeper (K)`}
              aria-pressed={triageFlag === 'keep'}
              title="Mark Keeper (K)"
              className={`w-6 h-6 rounded-md backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
                triageFlag === 'keep'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-950/65 text-zinc-100 hover:bg-emerald-600'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuickTriage(img.id, triageFlag === 'reject' ? null : 'reject');
              }}
              aria-label={`Mark ${img.filename} as Rejected (X)`}
              aria-pressed={triageFlag === 'reject'}
              title="Mark Rejected (X)"
              className={`w-6 h-6 rounded-md backdrop-blur-sm flex items-center justify-center transition-colors cursor-pointer ${
                triageFlag === 'reject'
                  ? 'bg-rose-600 text-white'
                  : 'bg-zinc-950/65 text-zinc-100 hover:bg-rose-600'
              }`}
            >
              <X className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        )}

        {/* Measured Hover Scrim */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex items-end justify-between p-2.5">
          <span className="text-[10px] font-mono tabular-nums text-white/90 truncate">
            {dims.width && dims.height ? `${dims.width}×${dims.height}` : dims.tier.toUpperCase()}
            {sizeEstimate ? ` · ${sizeEstimate}` : ''}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectImage(img);
            }}
            className="pointer-events-auto cursor-pointer px-2.5 py-1 bg-white/95 text-zinc-950 rounded-md text-[11px] font-semibold shadow-sm flex items-center gap-1.5 hover:bg-white transition-colors"
          >
            <Maximize2 className="w-3 h-3" />
            <span>Inspect</span>
          </button>
        </div>
      </div>

      {/* Card Body — Unboxed Editorial Metadata */}
      <div className="p-3.5 flex flex-col flex-1 justify-between gap-2.5">
        <div>
          <h4
            className="text-[13px] font-semibold text-zinc-950 dark:text-zinc-100 truncate"
            title={img.filename}
          >
            {img.filename}
          </h4>

          {/* Clean unboxed typographic metadata with · separators */}
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 font-mono tabular-nums truncate">
            <span className="uppercase font-semibold text-zinc-700 dark:text-zinc-300">
              {img.format}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {dims.width && dims.height
                ? `${dims.width}×${dims.height}`
                : dims.tier.toUpperCase()}
            </span>
            {sizeEstimate && !isPreviewEnabled && (
              <>
                <span aria-hidden="true">·</span>
                <span>{sizeEstimate}</span>
              </>
            )}
            {!isPreviewEnabled ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400 font-sans font-medium">
                  Preview Off
                </span>
              </>
            ) : isBroken ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-rose-600 dark:text-rose-400 font-sans font-medium">
                  Blocked
                </span>
              </>
            ) : isMaster ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-600 dark:text-blue-400 font-sans font-semibold">
                  Master
                </span>
              </>
            ) : null}
            {triageFlag && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={`font-sans font-semibold ${
                    triageFlag === 'keep'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {triageFlag === 'keep' ? 'Keep' : 'Reject'}
                </span>
              </>
            )}
            {starRating > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 text-amber-500 dark:text-amber-400 font-semibold">
                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                  <span>{starRating}</span>
                </span>
              </>
            )}
            {faceScan && !faceScan.error && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  title={faceScan.subjectSummary}
                  className={`font-sans font-semibold ${
                    faceScan.hasHumanFace
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {faceScan.hasHumanFace
                    ? faceScan.faceCount > 1
                      ? `${faceScan.faceCount} Faces`
                      : 'Face'
                    : 'No Face'}
                </span>
              </>
            )}
          </div>

          {img.galleryTitle && (
            <div
              className="mt-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate"
              title={`Child gallery: ${img.galleryTitle}`}
            >
              {img.galleryTitle}
            </div>
          )}

          {img.linkedPageUrl && (
            <div
              className="mt-0.5 text-[11px] text-zinc-400 dark:text-zinc-500 flex items-center gap-1 truncate"
              title={`Linked subpage: ${img.linkedPageUrl}`}
            >
              <a
                href={img.linkedPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="hover:text-blue-600 dark:hover:text-blue-400 underline truncate"
              >
                {img.linkedPageUrl}
              </a>
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectImage(img);
            }}
            className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
          >
            Inspect
          </button>

          <div className="flex items-center gap-2">
            <a
              href={buildViewImageUrl({
                fullUrl: img.fullUrl,
                title: img.filename,
                sourcePage: sourceUrl,
                linkedPage: img.linkedPageUrl,
                method: img.unshrinkMethod,
              })}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline px-2 py-1 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
              title="Open full-sized master in a dedicated new webpage"
            >
              <span>Full Page</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <a
              href={buildDownloadFileUrl(img.fullUrl, img.filename, sourceUrl, {
                fallbackUrl: img.fallbackUrl,
                linkedPageUrl: img.linkedPageUrl,
              })}
              download={img.filename}
              onClick={(e) => {
                e.stopPropagation();
                e.preventDefault();
                downloadFileToDisk(img.fullUrl, img.filename, sourceUrl, {
                  fallbackUrl: img.fallbackUrl,
                  linkedPageUrl: img.linkedPageUrl,
                });
              }}
              className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              title="Direct download image file to device"
              aria-label={`Download ${img.filename}`}
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    </motion.article>
  );
});

GalleryCard.displayName = 'GalleryCard';

export const GalleryView: React.FC<GalleryViewProps> = React.memo(({
  images,
  pageTitle,
  sourceUrl,
  unshrunkCount,
  nestedGalleries = [],
  onSelectImage,
  onBatchDownloadZip,
  onDownloadIndividually,
  isDownloadingZip,
  isDirectSaving = false,
  downloadProgress,
  archiveProgress = null,
  onPauseArchiveDownload,
  onResumeArchiveDownload,
  onCancelArchiveDownload,
  onDismissArchiveDownload,
  onRetryMissingArchive,
  faceScanMap,
  faceScanStatus,
  onScanHumanFaces,
  hasMorePosts = false,
  isLoadingMorePosts = false,
  onLoadMorePosts,
  totalProfilePosts,
  onSendToImageEditor,
  onSendToGifMaker,
  onSendToHumanClassifier,
  onSendToGemmaCaptioner,
  onSendToImageGen,
  onStageInTray,
  onOpenChecksumVerifier,
  showPreviews = true,
  onToggleShowPreviews,
  triageMap: externalTriageMap,
  ratingMap: externalRatingMap,
  onSetTriage: externalSetTriage,
  onSetRating: externalSetRating,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<GalleryFilterState>(DEFAULT_GALLERY_FILTERS);
  const [triageFilter, setTriageFilter] = useState<TriageFilterMode>('all');
  const [localTriageMap, setLocalTriageMap] = useState<TriageMap>({});
  const [localRatingMap, setLocalRatingMap] = useState<RatingMap>({});
  const [previewMap, setPreviewMap] = useState<Record<string, PreviewStateInfo>>({});
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [isLinksModalOpen, setIsLinksModalOpen] = useState<boolean>(false);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState<boolean>(false);
  const [visibleLimit, setVisibleLimit] = useState<number>(GALLERY_WINDOW_INITIAL);
  const [isToolbarVisible, setIsToolbarVisible] = useState<boolean>(true);
  const [aspectMode, setAspectMode] = useState<'wide' | 'contact'>('contact');
  const [groupByGallery, setGroupByGallery] = useState<boolean>(true);
  const [canPickFolder, setCanPickFolder] = useState<boolean>(false);
  const [openMenu, setOpenMenu] = useState<'select' | 'studio' | null>(null);
  const selectMenuRef = useRef<HTMLDivElement>(null);
  const studioMenuRef = useRef<HTMLDivElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const batchToolbarRef = useRef<HTMLElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const triageMap = externalTriageMap ?? localTriageMap;
  const ratingMap = externalRatingMap ?? localRatingMap;

  const applyTriageFlag = useCallback(
    (ids: string[], flag: TriageFlag) => {
      if (ids.length === 0) return;
      if (externalSetTriage) {
        externalSetTriage(ids, flag);
        return;
      }
      setLocalTriageMap((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          if (!flag) delete next[id];
          else next[id] = flag;
        }
        return next;
      });
    },
    [externalSetTriage]
  );

  const applyStarRating = useCallback(
    (ids: string[], rating: number) => {
      if (ids.length === 0) return;
      if (externalSetRating) {
        externalSetRating(ids, rating);
        return;
      }
      setLocalRatingMap((prev) => {
        const next = { ...prev };
        for (const id of ids) {
          if (rating <= 0) delete next[id];
          else next[id] = rating;
        }
        return next;
      });
    },
    [externalSetRating]
  );

  const handleQuickCardTriage = useCallback(
    (id: string, flag: TriageFlag) => {
      applyTriageFlag([id], flag);
    },
    [applyTriageFlag]
  );

  const handleRevealSinglePreview = useCallback((id: string) => {
    setRevealedIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  useEffect(() => {
    setCanPickFolder('showDirectoryPicker' in window && window.self === window.top);
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        selectMenuRef.current?.contains(target) ||
        studioMenuRef.current?.contains(target)
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  useEffect(() => {
    setPreviewMap({});
    setRevealedIds(new Set());
    setSelectedIds(new Set());
    setTriageFilter('all');
    setVisibleLimit(GALLERY_WINDOW_INITIAL);
    if (!externalSetTriage) setLocalTriageMap({});
    if (!externalSetRating) setLocalRatingMap({});
    setFilters((prev) => ({ ...prev, galleryId: 'all', onlyHumanFaces: false }));
  }, [sourceUrl, externalSetTriage, externalSetRating]);

  useEffect(() => {
    if (showPreviews) {
      setRevealedIds((prev) => (prev.size > 0 ? new Set() : prev));
    }
  }, [showPreviews]);

  useEffect(() => {
    const validIds = new Set(images.map((img) => img.id));
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [images]);

  useEffect(() => {
    if (
      filters.onlyHumanFaces &&
      !faceScanStatus?.isScanning &&
      images.length > 0 &&
      Object.keys(faceScanMap || {}).length === 0
    ) {
      setFilters((prev) => (prev.onlyHumanFaces ? { ...prev, onlyHumanFaces: false } : prev));
    }
  }, [filters.onlyHumanFaces, faceScanStatus?.isScanning, images.length, faceScanMap]);

  useEffect(() => {
    if (!filters.onlyHumanFaces || !faceScanMap) return;
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        const scan = faceScanMap[id];
        if (scan && !scan.hasHumanFace) {
          changed = true;
        } else {
          next.add(id);
        }
      }
      return changed ? next : prev;
    });
  }, [filters.onlyHumanFaces, faceScanMap]);

  const unscannedPendingCount = useMemo(() => {
    if (!filters.onlyHumanFaces) return 0;
    return images.filter(
      (img) =>
        !isBlankOrPlaceholderUrl(img.thumbnailUrl || img.fullUrl) && !faceScanMap?.[img.id]
    ).length;
  }, [filters.onlyHumanFaces, images, faceScanMap]);

  const pendingPreviewUpdatesRef = useRef<Record<string, PreviewStateInfo>>({});
  const previewFlushRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (previewFlushRafRef.current !== null) {
        cancelAnimationFrame(previewFlushRafRef.current);
      }
    };
  }, []);

  const handlePreviewUpdate = useCallback((id: string, info: PreviewStateInfo) => {
    pendingPreviewUpdatesRef.current[id] = info;
    if (previewFlushRafRef.current !== null) return;
    previewFlushRafRef.current = requestAnimationFrame(() => {
      previewFlushRafRef.current = null;
      const queued = pendingPreviewUpdatesRef.current;
      pendingPreviewUpdatesRef.current = {};
      const entries = Object.entries(queued);
      if (entries.length === 0) return;
      setPreviewMap((prev) => {
        let changed = false;
        let next: Record<string, PreviewStateInfo> | null = null;
        for (const [entryId, entryInfo] of entries) {
          const existing = prev[entryId];
          if (
            existing &&
            existing.status === entryInfo.status &&
            existing.naturalWidth === entryInfo.naturalWidth &&
            existing.naturalHeight === entryInfo.naturalHeight
          ) {
            continue;
          }
          if (!next) next = { ...prev };
          next[entryId] = entryInfo;
          changed = true;
        }
        return changed && next ? next : prev;
      });
    });
  }, []);

  const updateFilter = <K extends keyof GalleryFilterState>(
    key: K,
    value: GalleryFilterState[K]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const toggleFilterBool = (key: BooleanFilterKey) => {
    if (key === 'onlyHumanFaces') {
      if (filters.onlyHumanFaces) {
        setFilters((prev) => ({ ...prev, onlyHumanFaces: false }));
        return;
      }
      const unscanned = images.filter(
        (img) =>
          !isBlankOrPlaceholderUrl(img.thumbnailUrl || img.fullUrl) &&
          (!faceScanMap?.[img.id] || Boolean(faceScanMap?.[img.id]?.error))
      );
      if (unscanned.length > 0 && onScanHumanFaces) {
        void onScanHumanFaces(images).then((ok) => {
          if (ok) {
            setFilters((prev) => ({ ...prev, onlyHumanFaces: true }));
          }
        });
        return;
      }
      setFilters((prev) => ({ ...prev, onlyHumanFaces: true }));
      return;
    }
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyCleanMastersStack = () => {
    const isAlreadyActive =
      filters.onlyMasters && filters.onlyPreviewable && filters.excludeIconsAndSmall;
    setFilters((prev) => ({
      ...prev,
      onlyMasters: !isAlreadyActive,
      onlyPreviewable: !isAlreadyActive,
      excludeIconsAndSmall: !isAlreadyActive,
    }));
  };

  const resetFilters = () => {
    setFilters(DEFAULT_GALLERY_FILTERS);
    setTriageFilter('all');
  };

  const facets = useMemo(
    () => getFilterFacetCounts(images, previewMap, faceScanMap),
    [images, previewMap, faceScanMap]
  );

  const baseFilteredImages = useMemo(
    () => filterScrapedImages(images, filters, previewMap, faceScanMap),
    [images, filters, previewMap, faceScanMap]
  );

  const triageCounts = useMemo(
    () => computeTriageCounts(baseFilteredImages, triageMap, ratingMap),
    [baseFilteredImages, triageMap, ratingMap]
  );

  const filteredImages = useMemo(
    () => filterImagesByTriage(baseFilteredImages, triageFilter, triageMap, ratingMap),
    [baseFilteredImages, triageFilter, triageMap, ratingMap]
  );

  const {
    visibleItems: windowedImages,
    hasMore: hasMoreWindowedImages,
    remainingCount: remainingWindowedCount,
  } = useMemo(() => sliceWindowedItems(filteredImages, visibleLimit), [filteredImages, visibleLimit]);

  useEffect(() => {
    setVisibleLimit(GALLERY_WINDOW_INITIAL);
  }, [filters, triageFilter]);

  useEffect(() => {
    const target = batchToolbarRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsToolbarVisible(entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [images.length]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !hasMoreWindowedImages || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisibleLimit((prev) =>
            computeNextWindowLimit(prev, filteredImages.length, GALLERY_WINDOW_STEP)
          );
        }
      },
      { rootMargin: '320px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreWindowedImages, filteredImages.length]);

  const activeFilterCount = useMemo(
    () => countActiveFilters(filters) + (triageFilter !== 'all' ? 1 : 0),
    [filters, triageFilter]
  );

  const filteredMasters = useMemo(
    () => filteredImages.filter((img) => isMasterImage(img, previewMap[img.id])),
    [filteredImages, previewMap]
  );

  const selectedImagesList = useMemo(
    () => images.filter((img) => selectedIds.has(img.id)),
    [images, selectedIds]
  );
  const canCompare = canCompareSelection(selectedImagesList.length);

  const selectedInViewCount = useMemo(
    () => filteredImages.filter((img) => selectedIds.has(img.id)).length,
    [filteredImages, selectedIds]
  );

  const selectedMastersCount = useMemo(() => {
    return images.filter((img) => selectedIds.has(img.id) && isMasterImage(img, previewMap[img.id]))
      .length;
  }, [images, selectedIds, previewMap]);

  const isAllMastersSelected =
    filteredMasters.length > 0 && filteredMasters.every((img) => selectedIds.has(img.id));

  const handleBatchDownload = () => {
    const selected = images.filter((img) => selectedIds.has(img.id));
    if (selected.length > 0) {
      onBatchDownloadZip(selected, 'zip');
    }
  };

  const handleExportJson = () => {
    const selected = images.filter((img) => selectedIds.has(img.id));
    const targetList = selected.length > 0 ? selected : filteredImages;
    triggerTextDownload(
      JSON.stringify(targetList, null, 2),
      `scraped_manifest_${Date.now()}.json`,
      'application/json'
    );
  };

  const isAllSelected =
    filteredImages.length > 0 && selectedInViewCount === filteredImages.length;
  const isCleanStackActive =
    filters.onlyMasters && filters.onlyPreviewable && filters.excludeIconsAndSmall;
  const hasMultipleNestedGalleries = nestedGalleries.length > 1;

  const groupedGallerySections = useMemo(() => {
    if (!groupByGallery || !hasMultipleNestedGalleries || (filters.galleryId && filters.galleryId !== 'all')) {
      return null;
    }
    const bucket = new Map<string, ScrapedImage[]>();
    for (const img of windowedImages) {
      const key = img.galleryId || 'other';
      const arr = bucket.get(key) || [];
      arr.push(img);
      bucket.set(key, arr);
    }
    const sections: { id: string; title: string; url: string; items: ScrapedImage[] }[] = [];
    for (const g of nestedGalleries) {
      const items = bucket.get(g.id);
      if (items && items.length > 0) {
        sections.push({ id: g.id, title: g.title, url: g.url, items });
        bucket.delete(g.id);
      }
    }
    for (const [id, items] of bucket.entries()) {
      sections.push({
        id,
        title: items[0]?.galleryTitle || 'Other Images',
        url: items[0]?.galleryUrl || sourceUrl,
        items,
      });
    }
    return sections;
  }, [groupByGallery, hasMultipleNestedGalleries, filters.galleryId, windowedImages, nestedGalleries, sourceUrl]);

  // Keyboard shortcuts for selected gallery items (K keep, X reject, U clear, 1-5 stars, C compare)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isCompareModalOpen || isLinksModalOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (selectedIds.size === 0) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Skip if any modal dialog is currently open on screen
      if (document.querySelector('[role="dialog"]')) return;

      const key = e.key.toLowerCase();
      const targetIds = Array.from(selectedIds);
      if (key === 'k') {
        e.preventDefault();
        applyTriageFlag(targetIds, 'keep');
      } else if (key === 'x') {
        e.preventDefault();
        applyTriageFlag(targetIds, 'reject');
      } else if (key === 'u') {
        e.preventDefault();
        applyTriageFlag(targetIds, null);
      } else if (/^[1-5]$/.test(key)) {
        e.preventDefault();
        applyStarRating(targetIds, Number(key));
      } else if (key === '0') {
        e.preventDefault();
        applyStarRating(targetIds, 0);
      } else if (key === 'c' && canCompare) {
        e.preventDefault();
        setIsCompareModalOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedIds,
    canCompare,
    isCompareModalOpen,
    isLinksModalOpen,
    applyTriageFlag,
    applyStarRating,
  ]);

  const handleToggleSelectGalleryGroup = (items: ScrapedImage[]) => {
    const allChecked = items.length > 0 && items.every((i) => selectedIds.has(i.id));
    const next = new Set(selectedIds);
    for (const item of items) {
      if (allChecked) next.delete(item.id);
      else next.add(item.id);
    }
    setSelectedIds(next);
  };

  const orderedVisibleIds = useMemo(() => {
    if (groupedGallerySections) {
      return groupedGallerySections.flatMap((section) => section.items.map((it) => it.id));
    }
    return filteredImages.map((img) => img.id);
  }, [groupedGallerySections, filteredImages]);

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
    containerRef: gridContainerRef,
  });

  const toggleSelect = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      handleExplorerItemClick(id, e);
    },
    [handleExplorerItemClick]
  );

  const handleCardClick = useCallback(
    (img: ScrapedImage, e: React.MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        e.preventDefault();
        handleExplorerItemClick(img.id, e);
        return;
      }
      onSelectImage(img);
    },
    [handleExplorerItemClick, onSelectImage]
  );

  const handleSelectFullMasters = () => {
    const next = new Set(selectedIds);
    if (isAllMastersSelected) {
      filteredMasters.forEach((img) => next.delete(img.id));
    } else {
      filteredMasters.forEach((img) => next.add(img.id));
    }
    setSelectedIds(next);
  };

  const handleSelectAll = () => {
    if (selectedInViewCount === filteredImages.length && filteredImages.length > 0) {
      const next = new Set(selectedIds);
      filteredImages.forEach((img) => next.delete(img.id));
      setSelectedIds(next);
    } else {
      const next = new Set(selectedIds);
      filteredImages.forEach((img) => next.add(img.id));
      setSelectedIds(next);
    }
  };

  const handleInvertSelection = () => {
    const next = new Set(selectedIds);
    filteredImages.forEach((img) => {
      if (next.has(img.id)) next.delete(img.id);
      else next.add(img.id);
    });
    setSelectedIds(next);
  };

  return (
    <div className="space-y-5">
      {/* Gallery Header & Filter Workbench */}
      <section className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 transition-colors">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] truncate max-w-2xl">
              {pageTitle || 'Extracted Asset Contact Sheet'}
            </h2>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-1 flex-wrap tabular-nums">
              {nestedGalleries.length > 0 && (
                <>
                  <span className="font-semibold text-[#111113] dark:text-[#F4F4F6]">
                    {nestedGalleries.length} nested {nestedGalleries.length === 1 ? 'gallery' : 'galleries'}
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                {images.length} images extracted
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-blue-600 dark:text-blue-400 font-semibold">
                {unshrunkCount} upgraded to master full-res
              </span>
              <span aria-hidden="true">·</span>
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-xs inline-flex items-center gap-1"
              >
                <span className="truncate">{sourceUrl}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
          </div>

          {/* Search & Aspect Mode Switch */}
          <div className="flex items-center gap-2.5 w-full lg:w-auto shrink-0">
            <div className="relative flex-1 lg:w-64">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={filters.searchQuery}
                onChange={(e) => updateFilter('searchQuery', e.target.value)}
                placeholder="Search filename, gallery, or URL..."
                className="w-full pl-8.5 pr-3 py-2 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {hasMultipleNestedGalleries && (
              <div
                role="group"
                aria-label="Gallery grouping mode"
                className="inline-flex items-center p-0.5 bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setGroupByGallery(true)}
                  title="Group photos by child gallery"
                  aria-label="Group photos by child gallery"
                  aria-pressed={groupByGallery}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    groupByGallery
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <FolderTree className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setGroupByGallery(false)}
                  title="Flat contact sheet across all galleries"
                  aria-label="Flat contact sheet across all galleries"
                  aria-pressed={!groupByGallery}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    !groupByGallery
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div
              role="group"
              aria-label="Card framing aspect"
              className="inline-flex items-center p-0.5 bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg shrink-0"
            >
              <button
                type="button"
                onClick={() => setAspectMode('contact')}
                title="4:3 Contact Sheet Grid"
                aria-label="4:3 Contact Sheet Grid"
                aria-pressed={aspectMode === 'contact'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  aspectMode === 'contact'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAspectMode('wide')}
                title="16:9 Wide Frame Grid"
                aria-label="16:9 Wide Frame Grid"
                aria-pressed={aspectMode === 'wide'}
                className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                  aspectMode === 'wide'
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <RectangleHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>

            {onToggleShowPreviews && (
              <button
                type="button"
                data-testid="toggle-gallery-previews-btn"
                onClick={() => onToggleShowPreviews(!showPreviews)}
                aria-pressed={!showPreviews}
                title={
                  showPreviews
                    ? 'Hide scraped image previews to save bandwidth and data'
                    : 'Load and view scraped image previews in the grid'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  !showPreviews
                    ? 'bg-blue-600 text-white border-blue-600 hover:bg-blue-700'
                    : 'bg-[#EEEEEC] dark:bg-[#09090B] border-[#E2E2DF] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-zinc-400 dark:hover:border-white/20'
                }`}
              >
                {showPreviews ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                    <span>Hide Previews</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Show Previews</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* High-Level Filter Bar */}
        <div className="mt-5 pt-4 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <FilterChipsRow
              filters={filters}
              facets={facets}
              onToggle={toggleFilterBool}
              faceScanStatus={faceScanStatus}
            />

            <span aria-hidden="true" className="hidden sm:inline-block h-4 w-px bg-zinc-200 dark:bg-white/[0.08] mx-0.5" />

            <button
              type="button"
              onClick={applyCleanMastersStack}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border whitespace-nowrap cursor-pointer ${
                isCleanStackActive
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500'
              }`}
              title="Stack Full Masters + Previewable + Hide Icons/GIFs in one click"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Clean Masters Preset</span>
              {isCleanStackActive && <Check className="w-3.5 h-3.5" />}
            </button>

            <span aria-hidden="true" className="hidden sm:inline-block h-4 w-px bg-zinc-200 dark:bg-white/[0.08] mx-0.5" />

            {/* Triage Filter Switch */}
            <div
              role="group"
              aria-label="Filter by triage status"
              data-testid="gallery-triage-filter"
              className="inline-flex items-center p-0.5 rounded-lg bg-[#EEEEEC] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08]"
            >
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'keep', label: `Keepers (${triageCounts.keep})` },
                  { id: 'reject', label: `Rejected (${triageCounts.reject})` },
                  { id: 'rated', label: `Rated (${triageCounts.rated})` },
                ] as Array<{ id: TriageFilterMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={triageFilter === opt.id}
                  onClick={() => setTriageFilter(opt.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    triageFilter === opt.id
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset ({activeFilterCount})</span>
              </button>
            )}
          </div>

          {faceScanStatus?.error && (
            <div
              role="alert"
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 text-xs"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{faceScanStatus.error}</span>
            </div>
          )}

          {unscannedPendingCount > 0 && onScanHumanFaces && !faceScanStatus?.isScanning && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-950/35 border border-blue-200 dark:border-blue-800/70 text-blue-800 dark:text-blue-200 text-xs">
              <span>
                {unscannedPendingCount} newly added scraped image
                {unscannedPendingCount === 1 ? ' is' : 's are'} hidden until inspected by AI face detection.
              </span>
              <button
                type="button"
                onClick={() => void onScanHumanFaces(images)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors cursor-pointer"
              >
                <ScanFace className="w-3.5 h-3.5" />
                <span>Scan New (+{unscannedPendingCount})</span>
              </button>
            </div>
          )}

          <div className="pt-2.5 border-t border-[#E2E2DF]/70 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span className="font-medium">Format</span>
                <select
                  aria-label="Filter by format"
                  value={filters.format}
                  onChange={(e) => updateFilter('format', e.target.value)}
                  className="bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-md px-2 py-1 text-[#111113] dark:text-[#F4F4F6] font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="all">All Formats</option>
                  <option value="jpg">JPG / JPEG</option>
                  <option value="png">PNG</option>
                  <option value="webp">WEBP</option>
                  <option value="avif">AVIF</option>
                  <option value="svg">SVG</option>
                  <option value="gif">GIF</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span className="font-medium">Resolution</span>
                <select
                  aria-label="Filter by resolution tier"
                  value={filters.resolution}
                  onChange={(e) => updateFilter('resolution', e.target.value)}
                  className="bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-md px-2 py-1 text-[#111113] dark:text-[#F4F4F6] font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="all">All Tiers</option>
                  <option value="4k">4K Ultra HD (≥3840px)</option>
                  <option value="hd">Full HD (≥1920px)</option>
                  <option value="medium">Standard (≥800px)</option>
                  <option value="small">Small / Thumb</option>
                </select>
              </label>

              <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                <span className="font-medium">Orientation</span>
                <select
                  aria-label="Filter by orientation"
                  value={filters.orientation}
                  onChange={(e) => updateFilter('orientation', e.target.value as OrientationFilter)}
                  className="bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-md px-2 py-1 text-[#111113] dark:text-[#F4F4F6] font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="all">All Orientations</option>
                  <option value="landscape">Landscape ({facets.landscape})</option>
                  <option value="portrait">Portrait ({facets.portrait})</option>
                  <option value="square">Square ({facets.square})</option>
                </select>
              </label>

              {nestedGalleries.length > 0 && (
                <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
                  <span className="font-medium">Gallery</span>
                  <select
                    aria-label="Filter by child gallery"
                    value={filters.galleryId || 'all'}
                    onChange={(e) => updateFilter('galleryId', e.target.value)}
                    className="bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-md px-2 py-1 text-[#111113] dark:text-[#F4F4F6] font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 max-w-[200px]"
                  >
                    <option value="all">All Galleries ({images.length})</option>
                    {nestedGalleries.map((gal) => (
                      <option key={gal.id} value={gal.id}>
                        {gal.title} ({gal.imageCount})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="text-zinc-500 dark:text-zinc-400 font-mono tabular-nums text-xs">
              Showing {filteredImages.length} of {images.length} images
            </div>
          </div>
        </div>
      </section>

      {/* Batch Action Toolbar */}
      <section
        ref={batchToolbarRef}
        className="fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors"
      >
        {/* Left Group: Selection */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleSelectAll}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] hover:bg-zinc-200/70 dark:hover:bg-[#27272F] transition-colors whitespace-nowrap cursor-pointer"
          >
            {isAllSelected ? (
              <CheckSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            ) : (
              <Square className="w-3.5 h-3.5 text-zinc-400" />
            )}
            <span className="tabular-nums">
              {isAllSelected
                ? `Deselect Matching (${filteredImages.length})`
                : activeFilterCount > 0
                  ? `Select Matching (${filteredImages.length})`
                  : `Select All (${filteredImages.length})`}
            </span>
          </button>

          <div ref={selectMenuRef} className="relative">
            <button
              type="button"
              data-testid="gallery-select-menu-btn"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'select'}
              onClick={() => setOpenMenu((prev) => (prev === 'select' ? null : 'select'))}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] rounded-lg text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-[#27272F] transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Select</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>

            {openMenu === 'select' && (
              <div
                role="menu"
                aria-label="Selection options"
                className="absolute left-0 mt-1.5 w-56 rounded-xl fv-glass border border-[#E2E2DF] dark:border-white/[0.1] shadow-xl py-1.5 z-30 text-xs"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleSelectFullMasters();
                    setOpenMenu(null);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center justify-between gap-2 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isAllMastersSelected ? 'Deselect Verified Masters' : 'Pick Verified Masters'}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                    {filteredMasters.length}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleInvertSelection();
                    setOpenMenu(null);
                  }}
                  className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Invert Selection</span>
                </button>

                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSelectedIds(new Set());
                      setOpenMenu(null);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Selection</span>
                  </button>
                )}

                <div className="mt-1 pt-1.5 px-3 pb-1 border-t border-zinc-100 dark:border-white/[0.06] text-[10px] font-mono text-zinc-500 dark:text-zinc-400 space-y-0.5">
                  <div>Drag box · Marquee select</div>
                  <div>Shift+Click · Range · Ctrl+Click · Toggle</div>
                  <div>Ctrl+A · Select matching · Esc · Clear</div>
                </div>
              </div>
            )}
          </div>

          <span
            title="Shortcuts: K Keep · X Reject · 1-5 Rate · C Compare (2-4) · Drag box to select · Shift+Click range · Ctrl+A matching"
            className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 pl-2 border-l border-zinc-200 dark:border-zinc-800 flex items-center gap-1"
          >
            <span className="font-semibold text-zinc-900 dark:text-white">{selectedIds.size}</span>
            <span>selected</span>
            {selectedMastersCount > 0 && (
              <span className="ml-1 text-blue-600 dark:text-blue-400 font-semibold">
                · {selectedMastersCount} master{selectedMastersCount !== 1 ? 's' : ''}
              </span>
            )}
            <span className="hidden 2xl:inline text-[11px] text-zinc-400 dark:text-zinc-500 ml-1.5">
              · K Keep · X Reject · C Compare
            </span>
          </span>
        </div>

        {/* Right Group: Compare, Primary Downloads & Send to Studio Menu */}
        <div className="flex items-center gap-2 flex-wrap">
          {selectedIds.size >= 2 && (
            <button
              type="button"
              data-testid="gallery-compare-btn"
              onClick={() => setIsCompareModalOpen(true)}
              disabled={!canCompare}
              title={
                canCompare
                  ? 'Compare 2–4 selected images side-by-side (Shortcut: C)'
                  : 'Select between 2 and 4 images to compare side-by-side'
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span className="tabular-nums">Compare ({selectedIds.size})</span>
            </button>
          )}
          {onDownloadIndividually && (() => {
            const directSaveTargets =
              selectedIds.size > 0
                ? images.filter((img) => selectedIds.has(img.id))
                : filteredImages;

            return (
              <>
                <button
                  type="button"
                  onClick={() => onDownloadIndividually(directSaveTargets)}
                  disabled={directSaveTargets.length === 0 || isDownloadingZip || isDirectSaving}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer ${
                      selectedIds.size === 0
                        ? 'bg-blue-600 hover:bg-blue-700 text-white'
                        : 'bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:bg-zinc-200/70 dark:hover:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6]'
                  }`}
                  title="Progressively download images directly in parallel without creating a ZIP"
                >
                  <Download className={`w-3.5 h-3.5 ${selectedIds.size === 0 ? 'text-white' : 'text-blue-600 dark:text-blue-400'}`} />
                  <span className="tabular-nums">
                    {isDirectSaving
                      ? 'Saving...'
                      : selectedIds.size > 0
                        ? `Direct Save (${selectedIds.size})`
                        : `Direct Save All (${filteredImages.length})`}
                  </span>
                </button>

                {canPickFolder && (
                  <button
                    type="button"
                    onClick={() => onDownloadIndividually(directSaveTargets, { saveToFolder: true })}
                    disabled={directSaveTargets.length === 0 || isDownloadingZip || isDirectSaving}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:bg-zinc-200/70 dark:hover:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] rounded-lg text-xs font-medium transition-colors disabled:opacity-40 whitespace-nowrap cursor-pointer"
                    title="Choose a local folder and write all images directly to disk"
                  >
                    <FolderDown className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-400" />
                    <span>Save to Folder</span>
                  </button>
                )}
              </>
            );
          })()}

          <button
            type="button"
            onClick={handleBatchDownload}
            disabled={selectedIds.size === 0 || isDownloadingZip}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 ${
              selectedIds.size > 0
                ? 'bg-blue-600 hover:bg-blue-700 text-white'
                : 'bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] text-zinc-600 dark:text-zinc-400'
            }`}
            title="Download selected images as a .ZIP archive named after page title"
          >
            <FileArchive className={`w-3.5 h-3.5 ${isDownloadingZip ? 'animate-bounce' : ''}`} />
            <span className="tabular-nums">
              {isDownloadingZip
                ? archiveProgress?.isRunning
                  ? `${archiveProgress.percent}% · Packaging .ZIP`
                  : downloadProgress || 'Packaging .ZIP...'
                : `Download .ZIP (${selectedIds.size})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsLinksModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:bg-zinc-200/70 dark:hover:bg-[#27272F] text-[#111113] dark:text-[#F4F4F6] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            title="View, copy, and export full-res master links & subpage links"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span className="tabular-nums">
              Links &amp; Export ({activeFilterCount > 0 ? `${filteredImages.length}/${images.length}` : images.length})
            </span>
          </button>

          <div ref={studioMenuRef} className="relative">
            <button
              type="button"
              data-testid="gallery-studio-menu-btn"
              aria-haspopup="menu"
              aria-expanded={openMenu === 'studio'}
              disabled={filteredImages.length === 0 && selectedIds.size === 0}
              onClick={() => setOpenMenu((prev) => (prev === 'studio' ? null : 'studio'))}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#111113] hover:bg-zinc-800 dark:bg-[#F4F4F6] dark:hover:bg-white text-white dark:text-[#111113] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              <Wand2 className="w-3.5 h-3.5 text-blue-500" />
              <span className="tabular-nums">
                Send to Studio ({selectedIds.size > 0 ? selectedIds.size : filteredImages.length})
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60" />
            </button>

            {openMenu === 'studio' && (() => {
              const studioTargets =
                selectedIds.size > 0
                  ? images.filter((img) => selectedIds.has(img.id))
                  : filteredImages;

              return (
                <div
                  role="menu"
                  aria-label="Send images to studio or export tools"
                  className="absolute right-0 mt-1.5 w-60 rounded-xl fv-glass border border-[#E2E2DF] dark:border-white/[0.1] shadow-xl py-1.5 z-30 text-xs"
                >
                  {onStageInTray && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (studioTargets.length > 0) onStageInTray(studioTargets);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>+ Add to Working Tray</span>
                    </button>
                  )}

                  {onSendToImageEditor && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (studioTargets.length > 0) onSendToImageEditor(studioTargets);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Photo Editor</span>
                    </button>
                  )}

                  {onSendToGifMaker && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (studioTargets.length > 0) onSendToGifMaker(studioTargets);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Animated GIF89a Motion</span>
                    </button>
                  )}

                  {onSendToHumanClassifier && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (studioTargets.length > 0) onSendToHumanClassifier(studioTargets);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Face &amp; ID Classifier</span>
                    </button>
                  )}

                  {onSendToGemmaCaptioner && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (studioTargets.length > 0) onSendToGemmaCaptioner(studioTargets);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>AI Assistant</span>
                    </button>
                  )}

                  {onSendToImageGen && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        if (studioTargets.length > 0) onSendToImageGen(studioTargets);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>
                        {studioTargets.length > 1 ? 'Batch AI Edit' : 'AI Edit'}
                      </span>
                    </button>
                  )}

                  <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />

                  {onOpenChecksumVerifier && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="gallery-checksum-btn"
                      onClick={() => {
                        if (studioTargets.length > 0) onOpenChecksumVerifier(studioTargets);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Verify SHA-256 Checksum</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleExportJson();
                      setOpenMenu(null);
                    }}
                    className="w-full px-3 py-2 text-left flex items-center gap-2 font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                  >
                    <FileJson className="w-3.5 h-3.5 text-zinc-500" />
                    <span>Export JSON Manifest</span>
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      </section>

      {/* Data Saver Notice Banner */}
      {!showPreviews && filteredImages.length > 0 && (
        <div
          data-testid="gallery-data-saver-banner"
          className="fv-surface border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/25 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200">
            <EyeOff className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              <strong>Data Saver active:</strong> {filteredImages.length} image preview
              {filteredImages.length === 1 ? ' is' : 's are'} hidden to save bandwidth. Selection, links export, and direct/ZIP downloads still work normally.
            </span>
          </div>
          {onToggleShowPreviews && (
            <button
              type="button"
              onClick={() => onToggleShowPreviews(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Load All Previews</span>
            </button>
          )}
        </div>
      )}

      {/* Contact-Sheet Grid (Grouped by Child Gallery or Flat) */}
      <div
        ref={gridContainerRef}
        data-testid="gallery-marquee-zone"
        onMouseDown={handleContainerMouseDown}
        onClickCapture={handleContainerClickCapture}
        className={`p-2 -m-2 rounded-2xl ${isDraggingMarquee ? 'select-none' : ''}`}
      >
        {filteredImages.length === 0 ? (
          <div className="text-center py-16 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] rounded-2xl p-8">
            <ImageIcon className="w-10 h-10 mx-auto text-zinc-400 mb-3" />
            <h3 className="text-base font-semibold text-[#111113] dark:text-[#F4F4F6]">
              No images match your stacked filters
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              {activeFilterCount} filter{activeFilterCount !== 1 ? 's' : ''} active. Remove one or reset the filter stack.
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Filter Stack</span>
              </button>
            )}
          </div>
        ) : groupedGallerySections ? (
          <div className="space-y-8">
            {groupedGallerySections.map((section, sIdx) => {
              const allGroupSelected = section.items.every((i) => selectedIds.has(i.id));
              return (
                <section key={section.id} className="space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-[#E2E2DF] dark:border-white/[0.08]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs tabular-nums text-zinc-400 shrink-0">
                          {String(sIdx + 1).padStart(2, '0')}.
                        </span>
                        <h3 className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                          {section.title}
                        </h3>
                        <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                          · {section.items.length} photos
                        </span>
                      </div>
                      <a
                        href={section.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-md mt-0.5"
                      >
                        <span className="truncate">{section.url}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleSelectGalleryGroup(section.items)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 fv-surface border border-[#E2E2DF] dark:border-white/[0.08] hover:border-blue-500 rounded-lg text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer tabular-nums"
                    >
                      {allGroupSelected ? (
                        <CheckSquare className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      <span>
                        {allGroupSelected
                          ? `Deselect Gallery (${section.items.length})`
                          : `Select Gallery (${section.items.length})`}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                    {section.items.map((img, itemIdx) => (
                      <GalleryCard
                        key={img.id}
                        img={img}
                        cardIndex={sIdx === 0 ? itemIdx : 12 + itemIdx}
                        sourceUrl={img.galleryUrl || sourceUrl}
                        aspectMode={aspectMode}
                        isPreviewEnabled={showPreviews || revealedIds.has(img.id)}
                        isSelected={selectedIds.has(img.id)}
                        previewInfo={previewMap[img.id]}
                        faceScan={faceScanMap?.[img.id]}
                        triageFlag={triageMap[img.id] || null}
                        starRating={ratingMap[img.id] || 0}
                        onToggleSelect={toggleSelect}
                        onCardClick={handleCardClick}
                        onSelectImage={onSelectImage}
                        onPreviewUpdate={handlePreviewUpdate}
                        onRevealPreview={handleRevealSinglePreview}
                        onQuickTriage={handleQuickCardTriage}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {windowedImages.map((img, idx) => (
              <GalleryCard
                key={img.id}
                img={img}
                cardIndex={idx}
                sourceUrl={img.galleryUrl || sourceUrl}
                aspectMode={aspectMode}
                isPreviewEnabled={showPreviews || revealedIds.has(img.id)}
                isSelected={selectedIds.has(img.id)}
                previewInfo={previewMap[img.id]}
                faceScan={faceScanMap?.[img.id]}
                triageFlag={triageMap[img.id] || null}
                starRating={ratingMap[img.id] || 0}
                onToggleSelect={toggleSelect}
                onCardClick={handleCardClick}
                onSelectImage={onSelectImage}
                onPreviewUpdate={handlePreviewUpdate}
                onRevealPreview={handleRevealSinglePreview}
                onQuickTriage={handleQuickCardTriage}
              />
            ))}
          </div>
        )}

        {/* Incremental Virtual Windowing Sentinel & Explicit Expand Controls */}
        {hasMoreWindowedImages && (
          <div
            ref={loadMoreSentinelRef}
            data-testid="gallery-window-footer"
            className="pt-5 flex flex-wrap items-center justify-center gap-2.5 text-xs"
          >
            <button
              type="button"
              onClick={() =>
                setVisibleLimit((prev) =>
                  computeNextWindowLimit(prev, filteredImages.length, GALLERY_WINDOW_STEP)
                )
              }
              className="px-4 py-2 rounded-lg fv-surface border border-[#E2E2DF] dark:border-white/[0.1] font-semibold text-[#111113] dark:text-[#F4F4F6] hover:border-blue-500 transition-colors cursor-pointer"
            >
              Load +{Math.min(GALLERY_WINDOW_STEP, remainingWindowedCount)} More ({remainingWindowedCount} remaining)
            </button>
            <button
              type="button"
              onClick={() => setVisibleLimit(filteredImages.length)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
            >
              Show All ({filteredImages.length})
            </button>
          </div>
        )}
      </div>

      <MarqueeSelectionBox
        box={dragBox}
        selectedCount={selectedIds.size}
        modifier={activeModifier}
      />

      {hasMorePosts && onLoadMorePosts && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onLoadMorePosts}
            disabled={isLoadingMorePosts}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#111113] hover:bg-zinc-800 dark:bg-blue-600 dark:hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            {isLoadingMorePosts ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading next Instagram posts...</span>
              </>
            ) : (
              <>
                <PlusCircle className="w-4 h-4" />
                <span className="tabular-nums">
                  Load More Posts ({images.length}
                  {totalProfilePosts ? ` / ~${totalProfilePosts.toLocaleString()}` : ''})
                </span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Sticky Bottom Selection Dock (appears cleanly when scrolled away from main toolbar) */}
      {selectedIds.size > 0 && !isToolbarVisible && (
        <aside
          aria-label="Active selection quick actions"
          data-testid="gallery-sticky-dock"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 bg-white/95 dark:bg-[#141418]/95 backdrop-blur-md border border-[#E2E2DF] dark:border-white/[0.14] rounded-xl px-3.5 py-2 shadow-2xl flex items-center gap-2 max-w-[95vw] overflow-x-auto"
        >
          <span className="font-mono text-xs tabular-nums font-bold text-[#111113] dark:text-white whitespace-nowrap pr-1.5 border-r border-[#E2E2DF] dark:border-white/[0.1]">
            {selectedIds.size} selected
          </span>

          {canCompare && (
            <button
              type="button"
              onClick={() => setIsCompareModalOpen(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Compare</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => applyTriageFlag(Array.from(selectedIds), 'keep')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-emerald-500 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Keep</span>
          </button>

          {onDownloadIndividually && (
            <button
              type="button"
              onClick={() => onDownloadIndividually(selectedImagesList)}
              disabled={isDownloadingZip || isDirectSaving}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] hover:border-blue-500 text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Direct Save</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleBatchDownload}
            disabled={isDownloadingZip}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-45"
          >
            <FileArchive className="w-3.5 h-3.5" />
            <span>.ZIP</span>
          </button>

          {onSendToImageEditor && (
            <button
              type="button"
              onClick={() => onSendToImageEditor(selectedImagesList)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.1] text-xs font-semibold text-[#111113] dark:text-zinc-200 whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Editor</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            aria-label="Clear selection"
            className="p-1 rounded-lg text-zinc-500 hover:text-rose-500 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </aside>
      )}

      {/* Side-by-Side Image Compare Modal (2–4 selected) */}
      {isCompareModalOpen && canCompare && (
        <CompareImagesModal
          isOpen={isCompareModalOpen}
          images={selectedImagesList}
          sourceUrl={sourceUrl}
          triageMap={triageMap}
          ratingMap={ratingMap}
          onSetTriage={(id, flag) => applyTriageFlag([id], flag)}
          onSetRating={(id, stars) => applyStarRating([id], stars)}
          onClose={() => setIsCompareModalOpen(false)}
        />
      )}

      {/* Full Links Modal & Exporter */}
      {isLinksModalOpen && (
        <FullImageLinksModal
          isOpen={isLinksModalOpen}
          onClose={() => setIsLinksModalOpen(false)}
          images={images}
          pageTitle={pageTitle}
          sourceUrl={sourceUrl}
          onBatchDownloadZip={onBatchDownloadZip}
          onDirectSaveAll={onDownloadIndividually}
          isDownloadingZip={isDownloadingZip}
          isDirectSaving={isDirectSaving}
          downloadProgress={downloadProgress}
          archiveProgress={archiveProgress}
          onPauseArchiveDownload={onPauseArchiveDownload}
          onResumeArchiveDownload={onResumeArchiveDownload}
          onCancelArchiveDownload={onCancelArchiveDownload}
          onDismissArchiveDownload={onDismissArchiveDownload}
          onRetryMissingArchive={onRetryMissingArchive}
          initialFilters={filters}
          previewMap={previewMap}
          faceScanMap={faceScanMap}
          faceScanStatus={faceScanStatus}
          onScanHumanFaces={onScanHumanFaces}
        />
      )}
    </div>
  );
});

GalleryView.displayName = 'GalleryView';
