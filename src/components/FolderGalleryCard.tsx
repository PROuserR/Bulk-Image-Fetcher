'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Check, ImageOff, Maximize2, RotateCw, Star } from 'lucide-react';
import { FolderGalleryItem } from '../utils/folderGalleryLogic';
import { formatBytesCompact } from '../utils/imageTransformLogic';
import {
  isSameOriginOrLocalImageUrl,
  warmImageBlobCacheFromLoadedPreview,
} from '../utils/clientImageCache';
import type { FaceScanResult } from '../utils/scraperLogic';

interface FolderGalleryCardProps {
  item: FolderGalleryItem;
  cardIndex: number;
  variant: 'grid' | 'masonry';
  gridFitMode: 'cover' | 'contain';
  isSelected: boolean;
  faceScan?: FaceScanResult;
  onOpenLightbox: (id: string) => void;
  onToggleSelect: (id: string, e?: React.MouseEvent) => void;
  onToggleStar: (id: string) => void;
  onRotateItem?: (id: string) => void;
}

export const FolderGalleryCard = React.memo<FolderGalleryCardProps>(
  ({
    item,
    cardIndex,
    variant,
    gridFitMode,
    isSelected,
    faceScan,
    onOpenLightbox,
    onToggleSelect,
    onToggleStar,
    onRotateItem,
  }) => {
    const displaySrc = item.thumbnailUrl || item.previewUrl;
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
      setHasError(false);
    }, [displaySrc]);

    const isMasonry = variant === 'masonry';
    const aspectRatio =
      isMasonry && item.width > 0 && item.height > 0
        ? `${item.width} / ${item.height}`
        : '4 / 3';

    return (
      <motion.article
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: 0.2,
          delay: Math.min(cardIndex, 11) * 0.02,
          ease: [0.16, 1, 0.3, 1],
        }}
        whileHover={{ y: -2 }}
        data-selectable-id={item.id}
        data-selected={isSelected ? 'true' : 'false'}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            onToggleSelect(item.id, e);
          }
        }}
        className={`${isMasonry ? 'break-inside-avoid mb-4 ' : 'fv-card-contain '}group fv-surface rounded-xl overflow-hidden transition-colors duration-150 select-none ${
          isSelected
            ? 'border-blue-600 ring-2 ring-blue-600/25'
            : 'hover:border-zinc-300 dark:hover:border-white/[0.16]'
        }`}
      >
        <div
          className={`relative ${isMasonry ? '' : 'aspect-[4/3] '}bg-[#EEEEEC] dark:bg-[#09090B] overflow-hidden`}
          style={isMasonry ? { aspectRatio } : undefined}
        >
          <button
            type="button"
            data-marquee-surface="true"
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) {
                e.preventDefault();
                e.stopPropagation();
                onToggleSelect(item.id, e);
                return;
              }
              onOpenLightbox(item.id);
            }}
            aria-label={`Open ${item.filename} in viewer`}
            className="w-full h-full block cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            {hasError || !displaySrc ? (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 bg-gradient-to-br from-[#F4F4F1] to-[#E6E6E2] dark:from-[#18181D] dark:to-[#09090B] text-zinc-500 dark:text-zinc-400">
                <ImageOff className="w-6 h-6 opacity-70" />
                <span className="text-[11px] font-medium truncate max-w-full px-2">
                  {item.filename}
                </span>
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={displaySrc}
                alt={item.filename}
                draggable={false}
                referrerPolicy="no-referrer"
                loading={cardIndex < 12 ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={cardIndex < 8 ? 'high' : 'auto'}
                onError={() => setHasError(true)}
                onLoad={(e) => {
                  const activeSrc = e.currentTarget.currentSrc || displaySrc;
                  if (
                    activeSrc &&
                    item.previewUrl &&
                    activeSrc === item.previewUrl &&
                    isSameOriginOrLocalImageUrl(activeSrc) &&
                    !activeSrc.startsWith('blob:')
                  ) {
                    void warmImageBlobCacheFromLoadedPreview(item.previewUrl, activeSrc);
                  }
                }}
                style={
                  item.rotationDeg
                    ? { transform: `rotate(${item.rotationDeg}deg)` }
                    : undefined
                }
                className={`w-full h-full transition-transform duration-300 group-hover:scale-[1.03] ${
                  !isMasonry && gridFitMode === 'contain'
                    ? 'object-contain p-1.5'
                    : isMasonry
                      ? 'object-cover'
                      : 'object-cover object-[50%_20%]'
                }`}
              />
            )}
          </button>

          {/* Top-left selection toggle */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect(item.id, e);
            }}
            aria-label={`Select ${item.filename}`}
            aria-pressed={isSelected}
            className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-md border flex items-center justify-center transition-opacity cursor-pointer focus-visible:opacity-100 ${
              isSelected
                ? 'bg-blue-600 border-blue-600 text-white opacity-100 shadow-sm'
                : 'bg-black/50 border-white/45 text-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:border-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </button>

          {/* Top-right favorite star + quick rotate controls */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
            {onRotateItem && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRotateItem(item.id);
                }}
                aria-label={`Rotate ${item.filename} 90 degrees`}
                title="Rotate 90°"
                className="w-7 h-7 rounded-lg flex items-center justify-center bg-black/50 text-white/85 backdrop-blur-xs opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/75 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}

            <motion.button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleStar(item.id);
              }}
              whileTap={{ scale: 0.85 }}
              aria-label={item.starred ? `Unstar ${item.filename}` : `Star ${item.filename}`}
              aria-pressed={item.starred}
              className={`w-7 h-7 rounded-lg flex items-center justify-center backdrop-blur-xs transition-opacity cursor-pointer focus-visible:opacity-100 ${
                item.starred
                  ? 'bg-amber-500/90 text-white opacity-100 shadow-sm'
                  : 'bg-black/50 text-white/85 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-black/75'
              }`}
            >
              <motion.span
                animate={{ scale: item.starred ? [1, 1.25, 1] : 1 }}
                transition={{ duration: 0.2 }}
                className="inline-flex items-center justify-center"
              >
                <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-white' : ''}`} />
              </motion.span>
            </motion.button>
          </div>

          {/* Subtle measured bottom hover bar */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/75 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between px-3 pb-2 gap-2">
            <span className="text-[11px] font-mono text-white/90 truncate">
              {item.subfolder}
            </span>
            <Maximize2 className="w-3.5 h-3.5 text-white/90 shrink-0" />
          </div>
        </div>

        {isMasonry ? (
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              {item.filename}
            </span>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
              {faceScan && !faceScan.error && faceScan.hasHumanFace ? (
                <span className="text-emerald-600 dark:text-emerald-400 mr-1.5">
                  Person{faceScan.faceCount > 1 ? ` (${faceScan.faceCount})` : ''} ·
                </span>
              ) : null}
              {item.width > 0 ? `${item.width}×${item.height}` : item.format}
            </span>
          </div>
        ) : (
          <div className="px-3 py-2.5 space-y-0.5">
            <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6] truncate">
              {item.filename}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 truncate">
              {item.width > 0 ? `${item.width}×${item.height}` : 'Decoding'} · {item.format}
              {item.sizeBytes > 0 ? ` · ${formatBytesCompact(item.sizeBytes)}` : ''}
              {item.rotationDeg ? ` · ${item.rotationDeg}°` : ''}
              {faceScan && !faceScan.error && (
                <span
                  className={
                    faceScan.hasHumanFace
                      ? ' text-emerald-600 dark:text-emerald-400 font-semibold'
                      : ' text-zinc-500 dark:text-zinc-400'
                  }
                >
                  {faceScan.hasHumanFace
                    ? ` · Person${faceScan.faceCount > 1 ? ` (${faceScan.faceCount})` : ''}`
                    : ' · No Face'}
                </span>
              )}
            </div>
          </div>
        )}
      </motion.article>
    );
  }
);

FolderGalleryCard.displayName = 'FolderGalleryCard';
