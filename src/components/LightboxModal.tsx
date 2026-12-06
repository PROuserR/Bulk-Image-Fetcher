'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  X,
  Download,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize,
  Sparkles,
  ExternalLink,
  Star,
} from 'lucide-react';
import { ScrapedImage, classifyResolution } from '../utils/scraperLogic';
import type { TriageFlag } from '../utils/galleryTriageLogic';
import {
  downloadFileToDisk,
  buildViewImageUrl,
  buildDownloadFileUrl,
} from '../utils/downloader';
import {
  buildProxyImageUrl,
  getOrCreateCachedBlobUrl,
  getWorkingPreviewUrl,
  registerWorkingPreviewUrl,
  warmImageBlobCacheFromLoadedPreview,
} from '../utils/clientImageCache';

interface LightboxModalProps {
  image: ScrapedImage | null;
  images: ScrapedImage[];
  sourcePageUrl?: string;
  triageFlag?: TriageFlag;
  starRating?: number;
  onSetTriage?: (id: string, flag: TriageFlag) => void;
  onSetRating?: (id: string, rating: number) => void;
  onClose: () => void;
  onNavigate: (direction: number) => void;
  onDeepResolve?: (image: ScrapedImage) => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  image,
  images,
  sourcePageUrl,
  triageFlag = null,
  starRating = 0,
  onSetTriage,
  onSetRating,
  onClose,
  onNavigate,
  onDeepResolve,
}) => {
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [naturalDimensions, setNaturalDimensions] = useState<{ width: number; height: number } | null>(null);
  const [showComparison, setShowComparison] = useState<boolean>(false);
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [isImageLoading, setIsImageLoading] = useState<boolean>(true);
  const [candidateIdx, setCandidateIdx] = useState<number>(0);

  const candidateUrls = useMemo(() => {
    if (!image) return [];
    const urls: string[] = [];
    const pushUnique = (u?: string) => {
      if (u && !urls.includes(u)) urls.push(u);
    };
    const cachedBlobUrl = getOrCreateCachedBlobUrl(image.fullUrl);
    if (cachedBlobUrl) {
      pushUnique(cachedBlobUrl);
    }
    const knownWorking = getWorkingPreviewUrl(image.fullUrl);
    if (knownWorking) {
      pushUnique(knownWorking);
    }
    pushUnique(image.fullUrl);
    pushUnique(image.fallbackUrl);
    if (image.fullUrl) {
      pushUnique(buildProxyImageUrl(image.fullUrl, sourcePageUrl || ''));
    }
    return urls;
  }, [image, sourcePageUrl]);

  // Keyboard navigation + quick triage (K/X/U/1-5)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'ArrowRight') {
        onNavigate(1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        onNavigate(-1);
        return;
      }
      if (!image || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 'k' && onSetTriage) {
        e.preventDefault();
        onSetTriage(image.id, triageFlag === 'keep' ? null : 'keep');
      } else if (lower === 'x' && onSetTriage) {
        e.preventDefault();
        onSetTriage(image.id, triageFlag === 'reject' ? null : 'reject');
      } else if (lower === 'u' && onSetTriage) {
        e.preventDefault();
        onSetTriage(image.id, null);
      } else if (/^[0-5]$/.test(lower) && onSetRating) {
        e.preventDefault();
        const num = Number(lower);
        onSetRating(image.id, num === starRating ? 0 : num);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [image, onClose, onNavigate, onSetTriage, onSetRating, triageFlag, starRating]);

  // Reset state on image change without triggering a duplicate network probe
  useEffect(() => {
    if (image) {
      setZoomLevel(1);
      setShowComparison(false);
      setIsCopied(false);
      setNaturalDimensions(null);
      setCandidateIdx(0);
      setIsImageLoading(true);
    }
  }, [image]);

  const activeFullSrc = image ? candidateUrls[candidateIdx] || image.fullUrl : '';
  const displayedSrc = image ? (showComparison ? image.thumbnailUrl : activeFullSrc) : '';

  const advanceFallback = () => {
    if (!showComparison && candidateIdx + 1 < candidateUrls.length) {
      setCandidateIdx((prev) => prev + 1);
      setIsImageLoading(true);
    } else {
      setIsImageLoading(false);
    }
  };

  const handleCopyUrl = () => {
    if (!image) return;
    navigator.clipboard.writeText(image.fullUrl);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const currentIndex = image ? images.findIndex((img) => img.id === image.id) : -1;
  const displayWidth = naturalDimensions?.width || image?.width;
  const displayHeight = naturalDimensions?.height || image?.height;
  const displayTier =
    displayWidth && displayHeight
      ? classifyResolution(displayWidth, displayHeight)
      : image?.resolutionTier || 'medium';

  return (
    <AnimatePresence>
      {image && (
        <motion.div
          key="capture-lightbox-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-zinc-950/85 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            key="capture-lightbox-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={image.filename || 'Image preview'}
            initial={{ opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fv-surface rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl transition-colors"
            onClick={(e) => e.stopPropagation()}
          >
        {/* Modal Top Bar */}
        <div className="px-5 py-3.5 border-b border-[#E2E2DF] dark:border-white/[0.08] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <h3 className="text-sm sm:text-base font-display font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
              {image.filename}
            </h3>
            {image.isUnshrunk && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 shrink-0">
                <span className="text-zinc-300 dark:text-zinc-700">·</span>
                <Sparkles className="w-3 h-3" />
                <span>Full-Res Master</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400 hidden sm:inline">
              {currentIndex + 1} / {images.length}
            </span>
            <button
              onClick={onClose}
              className="p-1.5 text-zinc-500 hover:text-[#111113] dark:text-zinc-400 dark:hover:text-white rounded-lg hover:bg-[#EEEEEC] dark:hover:bg-[#18181D] transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body: Darkroom Viewport + Inspector Sidebar */}
        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">
          {/* Main Visual Viewport */}
          <div className="relative flex-1 min-w-0 min-h-0 bg-[#09090B] flex items-center justify-center overflow-auto p-4 pb-16 select-none group min-h-[350px]">
            {isImageLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-[#09090B]/75 z-20">
                <div className="w-7 h-7 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
              </div>
            )}

            <div
              className="relative transition-transform duration-200 ease-out flex items-center justify-center max-w-full max-h-full"
              style={{ transform: `scale(${zoomLevel})` }}
            >
              <img
                data-full-url={image.fullUrl}
                src={displayedSrc}
                alt={image.altText}
                referrerPolicy="no-referrer"
                onLoad={(e) => {
                  const target = e.currentTarget;
                  if (target.naturalWidth <= 1 || target.naturalHeight <= 1) {
                    advanceFallback();
                    return;
                  }
                  setNaturalDimensions({ width: target.naturalWidth, height: target.naturalHeight });
                  setIsImageLoading(false);
                  if (!showComparison && activeFullSrc) {
                    registerWorkingPreviewUrl(image.fullUrl, activeFullSrc);
                    void warmImageBlobCacheFromLoadedPreview(image.fullUrl, activeFullSrc);
                  }
                }}
                onError={advanceFallback}
                className="max-w-full max-h-[56vh] lg:max-h-[66vh] w-auto h-auto object-contain rounded shadow-lg pointer-events-none"
              />
            </div>

            {/* Navigation Arrows */}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate(-1)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-[#111114]/85 hover:bg-[#27272F] border border-white/[0.1] text-zinc-100 backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                  aria-label="Previous image"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(1)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-[#111114]/85 hover:bg-[#27272F] border border-white/[0.1] text-zinc-100 backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
                  aria-label="Next image"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Floating Zoom & Compare Toolbar */}
            <div className="absolute bottom-4 inset-x-0 flex justify-center items-center gap-2 pointer-events-auto">
              <div className="bg-[#111114]/90 backdrop-blur-md border border-white/[0.1] rounded-lg p-1 flex items-center gap-1 shadow-lg text-zinc-100">
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.max(0.5, z - 0.25))}
                  className="p-1.5 hover:bg-zinc-800 rounded text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  title="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono px-1.5 text-zinc-300 tabular-nums">
                  {Math.round(zoomLevel * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomLevel((z) => Math.min(3, z + 0.25))}
                  className="p-1.5 hover:bg-zinc-800 rounded text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  title="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <div className="h-4 w-px bg-zinc-800 mx-1" />
                <button
                  type="button"
                  onClick={() => setZoomLevel(1)}
                  className="p-1.5 hover:bg-zinc-800 rounded text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  title="Fit to view"
                >
                  <Maximize className="w-4 h-4" />
                </button>
                {image.isUnshrunk && (
                  <>
                    <div className="h-4 w-px bg-zinc-800 mx-1" />
                    <button
                      type="button"
                      onClick={() => setShowComparison(!showComparison)}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                        showComparison
                          ? 'bg-amber-500 text-zinc-950 font-semibold'
                          : 'text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {showComparison ? 'Showing: Thumb Preview' : 'Compare: Preview'}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar Metadata */}
          <div className="w-full lg:w-84 bg-white dark:bg-[#111114] border-t lg:border-t-0 lg:border-l border-[#E2E2DF] dark:border-white/[0.08] p-5 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-5">
              {(onSetTriage || onSetRating) && (
                <div className="pb-4 border-b border-[#E2E2DF]/70 dark:border-white/[0.06] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Quick Triage
                    </h4>
                    <span className="font-mono text-[10px] text-zinc-400">K / X / 1-5</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {onSetTriage && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSetTriage(image.id, triageFlag === 'keep' ? null : 'keep')}
                          aria-pressed={triageFlag === 'keep'}
                          className={`h-7 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                            triageFlag === 'keep'
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 hover:border-emerald-500'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          <span>Keep</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSetTriage(image.id, triageFlag === 'reject' ? null : 'reject')
                          }
                          aria-pressed={triageFlag === 'reject'}
                          className={`h-7 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                            triageFlag === 'reject'
                              ? 'border-rose-600 bg-rose-600 text-white'
                              : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#F6F6F4] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 hover:border-rose-500'
                          }`}
                        >
                          <X className="w-3 h-3" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}

                    {onSetRating && (
                      <div className="flex items-center gap-0.5" aria-label="Star rating">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => onSetRating(image.id, starRating === star ? 0 : star)}
                            aria-label={`Rate ${star} stars`}
                            className="p-0.5 cursor-pointer"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                star <= starRating
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-zinc-400 dark:text-zinc-600 hover:text-amber-400'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">
                  Resolution &amp; Geometry
                </h4>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between items-center py-1.5 border-b border-[#E2E2DF]/70 dark:border-white/[0.06]">
                    <span className="text-zinc-500 dark:text-zinc-400">Dimensions</span>
                    <span className="font-mono font-semibold text-[#111113] dark:text-[#F4F4F6] tabular-nums">
                      {displayWidth && displayHeight ? `${displayWidth} × ${displayHeight} px` : 'Auto-detected'}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-[#E2E2DF]/70 dark:border-white/[0.06]">
                    <span className="text-zinc-500 dark:text-zinc-400">Format</span>
                    <span className="font-mono uppercase font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      {image.format}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-1.5 border-b border-[#E2E2DF]/70 dark:border-white/[0.06]">
                    <span className="text-zinc-500 dark:text-zinc-400">Resolution Tier</span>
                    <span className="font-semibold text-blue-600 dark:text-blue-400 uppercase tabular-nums">
                      {displayTier === '4k'
                        ? '4K Ultra HD (≥3840px)'
                        : displayTier === 'hd'
                          ? 'Full HD (≥1920px)'
                          : displayTier === 'medium'
                            ? 'Standard High-Res'
                            : displayTier.toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-3">
                  Extraction Intelligence
                </h4>
                <div className="space-y-3 text-xs">
                  <div>
                    <span className="text-zinc-500 dark:text-zinc-400 block mb-1">
                      Unshrinking Method
                    </span>
                    <span
                      className="font-mono text-[11px] text-[#111113] dark:text-zinc-200 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] px-2.5 py-1.5 rounded-md block truncate"
                      title={image.unshrinkMethod}
                    >
                      {image.unshrinkMethod}
                    </span>
                  </div>

                  <div>
                    <span className="text-zinc-500 dark:text-zinc-400 block mb-1">
                      Full-Res Source URL
                    </span>
                    <div className="relative">
                      <input
                        type="text"
                        readOnly
                        value={image.fullUrl}
                        className="w-full text-[11px] font-mono bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.08] rounded-md px-2.5 py-1.5 pr-8 text-[#111113] dark:text-zinc-200 truncate focus:outline-none focus:border-blue-600"
                      />
                      <button
                        onClick={handleCopyUrl}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                        title="Copy full URL"
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {image.galleryTitle && (
                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                      <span className="text-zinc-500 dark:text-zinc-400 block mb-1 text-[11px]">
                        Child Gallery Source
                      </span>
                      <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                        {image.galleryTitle}
                      </div>
                      {image.galleryUrl && (
                        <a
                          href={image.galleryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline truncate block mt-0.5"
                          title={image.galleryUrl}
                        >
                          {image.galleryUrl}
                        </a>
                      )}
                    </div>
                  )}

                  {image.linkedPageUrl && (
                    <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                      <span className="text-zinc-500 dark:text-zinc-400 block mb-1 text-[11px]">
                        Linked Detail Webpage
                      </span>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={image.linkedPageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-600 dark:text-blue-400 hover:underline truncate flex-1"
                          title={image.linkedPageUrl}
                        >
                          {image.linkedPageUrl}
                        </a>
                        {onDeepResolve && (
                          <button
                            type="button"
                            onClick={() => onDeepResolve(image)}
                            className="px-2 py-1 text-[11px] font-medium bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 border border-zinc-200 dark:border-zinc-700 rounded-md text-zinc-700 dark:text-zinc-200 shrink-0 transition-colors cursor-pointer"
                          >
                            Re-scan Webpage
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Actions: Single Primary Cobalt CTA + High-Contrast Neutral Secondary + Subtle Ghost */}
            <div className="pt-6 space-y-2">
              <a
                href={buildDownloadFileUrl(image.fullUrl, image.filename, sourcePageUrl)}
                download={image.filename}
                onClick={(e) => {
                  e.preventDefault();
                  downloadFileToDisk(image.fullUrl, image.filename, sourcePageUrl || '', {
                    fallbackUrl: image.fallbackUrl,
                    linkedPageUrl: image.linkedPageUrl,
                  });
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Download Master Image</span>
              </a>

              <a
                href={buildViewImageUrl({
                  fullUrl: image.fullUrl,
                  title: image.filename,
                  sourcePage: sourcePageUrl,
                  linkedPage: image.linkedPageUrl,
                  method: image.unshrinkMethod,
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-[#111113] hover:bg-zinc-800 dark:bg-[#F4F4F6] dark:hover:bg-white text-white dark:text-[#111113] font-semibold text-xs rounded-lg transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Full Image in New Webpage</span>
              </a>

              <a
                href={image.fullUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-1.5 py-2 px-4 bg-[#EEEEEC] dark:bg-[#18181D] hover:bg-[#E2E2DF] dark:hover:bg-[#27272F] border border-[#E2E2DF] dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 font-medium text-xs rounded-lg transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open Direct Raw File</span>
              </a>
            </div>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
