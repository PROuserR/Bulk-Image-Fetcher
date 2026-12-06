'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Maximize,
  SplitSquareHorizontal,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ScrapedImage } from '../utils/scraperLogic';
import {
  buildProxyImageUrl,
  getOrCreateCachedBlobUrl,
  getWorkingPreviewUrl,
} from '../utils/clientImageCache';
import {
  estimateImageByteSizeLabel,
  type RatingMap,
  type TriageFlag,
  type TriageMap,
} from '../utils/galleryTriageLogic';

interface CompareImagesModalProps {
  isOpen: boolean;
  images: ScrapedImage[];
  sourceUrl: string;
  triageMap: TriageMap;
  ratingMap: RatingMap;
  onSetTriage: (id: string, flag: TriageFlag) => void;
  onSetRating: (id: string, rating: number) => void;
  onClose: () => void;
}

function resolveBestCompareSrc(img: ScrapedImage, sourceUrl: string): string {
  const cached = img.fullUrl ? getOrCreateCachedBlobUrl(img.fullUrl) : undefined;
  if (cached) return cached;
  const working = img.fullUrl ? getWorkingPreviewUrl(img.fullUrl) : undefined;
  if (working) return working;
  if (img.fullUrl) return img.fullUrl;
  if (img.thumbnailUrl) return img.thumbnailUrl;
  return buildProxyImageUrl(img.fullUrl || img.thumbnailUrl, sourceUrl);
}

export const CompareImagesModal: React.FC<CompareImagesModalProps> = ({
  isOpen,
  images,
  sourceUrl,
  triageMap,
  ratingMap,
  onSetTriage,
  onSetRating,
  onClose,
}) => {
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [splitWipe, setSplitWipe] = useState<boolean>(false);
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) return;
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setSplitWipe(false);
    setSplitPercent(50);
  }, [isOpen, images.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => {
          const next = Math.max(1, Number((z - 0.5).toFixed(2)));
          if (next === 1) setPan({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const resolvedSources = useMemo(
    () =>
      images.map((img) => ({
        img,
        src: resolveBestCompareSrc(img, sourceUrl),
        sizeLabel: estimateImageByteSizeLabel(img),
      })),
    [images, sourceUrl]
  );

  const handlePanePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handlePanePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.originX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.originY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePanePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
  };

  if (!isOpen || images.length < 2) return null;

  const gridColsClass =
    images.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : images.length === 3
        ? 'grid-cols-1 md:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';

  return (
    <AnimatePresence>
      <motion.div
        key="compare-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        className="fixed inset-0 z-50 bg-zinc-950/88 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      >
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Side-by-Side Image Comparison"
          data-testid="compare-images-modal"
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="fv-surface w-full max-w-[1380px] max-h-[92vh] rounded-2xl overflow-hidden shadow-2xl flex flex-col border border-[#E2E2DF] dark:border-white/[0.1]"
        >
          {/* Header Bar */}
          <div className="px-4 sm:px-5 py-3 border-b border-[#E2E2DF] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                Side-by-Side Compare
              </h2>
              <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                · {images.length} images · Synchronized zoom
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {images.length === 2 && (
                <button
                  type="button"
                  data-testid="compare-split-wipe-btn"
                  aria-pressed={splitWipe}
                  onClick={() => setSplitWipe((v) => !v)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    splitWipe
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-[#E2E2DF] dark:border-white/[0.1] bg-[#EEEEEC] dark:bg-[#18181D] text-zinc-700 dark:text-zinc-200 hover:border-blue-500/40'
                  }`}
                >
                  <SplitSquareHorizontal className="w-3.5 h-3.5" />
                  <span>{splitWipe ? 'Side-by-Side' : 'Split Wipe'}</span>
                </button>
              )}

              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() =>
                    setZoom((z) => {
                      const next = Math.max(1, Number((z - 0.5).toFixed(2)));
                      if (next === 1) setPan({ x: 0, y: 0 });
                      return next;
                    })
                  }
                  disabled={zoom <= 1}
                  aria-label="Zoom out all panes"
                  className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-xs tabular-nums px-1.5 text-[#111113] dark:text-zinc-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(2))))}
                  disabled={zoom >= 4}
                  aria-label="Zoom in all panes"
                  className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white disabled:opacity-35 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  title="Reset zoom and pan"
                  aria-label="Reset zoom"
                  className="p-1.5 rounded text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                >
                  <Maximize className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close comparison"
                className="p-1.5 rounded-lg text-zinc-500 hover:text-[#111113] dark:text-zinc-400 dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Comparison Viewport */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 bg-[#EEEEEC] dark:bg-[#09090B]">
            {splitWipe && resolvedSources.length === 2 ? (
              <div className="max-w-4xl mx-auto space-y-3">
                <div className="relative bg-[#0B0B0E] rounded-xl overflow-hidden border border-[#E2E2DF] dark:border-white/[0.1] min-h-[420px] max-h-[65vh] flex items-center justify-center select-none">
                  {/* Right / Base Image (B) */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={resolvedSources[1].src}
                    alt={resolvedSources[1].img.filename}
                    style={{
                      transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    }}
                    className="max-h-[62vh] max-w-full w-auto h-auto object-contain transition-transform duration-75"
                  />
                  {/* Left / Clipped Image (A) */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center overflow-hidden pointer-events-none"
                    style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={resolvedSources[0].src}
                      alt={resolvedSources[0].img.filename}
                      style={{
                        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                      }}
                      className="max-h-[62vh] max-w-full w-auto h-auto object-contain transition-transform duration-75"
                    />
                  </div>
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.8)] pointer-events-none"
                    style={{ left: `${splitPercent}%` }}
                  />
                  <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-black/75 font-mono text-[11px] text-white pointer-events-none truncate max-w-[40%]">
                    A · {resolvedSources[0].img.filename}
                  </span>
                  <span className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/75 font-mono text-[11px] text-white pointer-events-none truncate max-w-[40%]">
                    B · {resolvedSources[1].img.filename}
                  </span>
                  <input
                    type="range"
                    min={2}
                    max={98}
                    value={splitPercent}
                    onChange={(e) => setSplitPercent(Number(e.target.value))}
                    aria-label="Split wipe position"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                  />
                </div>
              </div>
            ) : (
              <div className={`grid ${gridColsClass} gap-3`}>
                {resolvedSources.map(({ img, src, sizeLabel }, idx) => {
                  const flag = triageMap[img.id] || null;
                  const stars = ratingMap[img.id] || 0;
                  return (
                    <div
                      key={img.id}
                      data-testid={`compare-pane-${idx}`}
                      className="fv-surface border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl overflow-hidden flex flex-col"
                    >
                      <div
                        onPointerDown={handlePanePointerDown}
                        onPointerMove={handlePanePointerMove}
                        onPointerUp={handlePanePointerUp}
                        onPointerCancel={handlePanePointerUp}
                        className={`relative bg-[#09090B] flex items-center justify-center overflow-hidden ${
                          images.length > 2 ? 'h-[260px] sm:h-[300px]' : 'h-[360px] sm:h-[460px]'
                        } ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={src}
                          alt={img.altText || img.filename}
                          draggable={false}
                          referrerPolicy="no-referrer"
                          style={{
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                          }}
                          className="max-w-full max-h-full w-auto h-auto object-contain transition-transform duration-75 select-none"
                        />
                        {flag && (
                          <span
                            className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                              flag === 'keep'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {flag === 'keep' ? 'Keeper' : 'Rejected'}
                          </span>
                        )}
                      </div>

                      <div className="p-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#141418] border-t border-[#E2E2DF] dark:border-white/[0.08]">
                        <div className="min-w-0 flex-1">
                          <div
                            className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate"
                            title={img.filename}
                          >
                            {img.filename}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                            {img.format.toUpperCase()}
                            {img.width && img.height ? ` · ${img.width}×${img.height}` : ''}
                            {sizeLabel ? ` · ${sizeLabel}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="flex items-center gap-0.5 mr-1" aria-label="Star rating">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button
                                key={star}
                                type="button"
                                onClick={() =>
                                  onSetRating(img.id, stars === star ? 0 : star)
                                }
                                aria-label={`Rate ${star} stars`}
                                className="p-0.5 cursor-pointer"
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    star <= stars
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-zinc-400 dark:text-zinc-600 hover:text-amber-400'
                                  }`}
                                />
                              </button>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              onSetTriage(img.id, flag === 'keep' ? null : 'keep')
                            }
                            aria-pressed={flag === 'keep'}
                            className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              flag === 'keep'
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-[#E2E2DF] dark:border-white/[0.1] text-zinc-700 dark:text-zinc-300 hover:border-emerald-500'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            <span>Keep</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onSetTriage(img.id, flag === 'reject' ? null : 'reject')
                            }
                            aria-pressed={flag === 'reject'}
                            className={`h-7 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              flag === 'reject'
                                ? 'border-rose-600 bg-rose-600 text-white'
                                : 'border-[#E2E2DF] dark:border-white/[0.1] text-zinc-700 dark:text-zinc-300 hover:border-rose-500'
                            }`}
                          >
                            <X className="w-3 h-3" />
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
