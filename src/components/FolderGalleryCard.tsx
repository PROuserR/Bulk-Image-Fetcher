'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion } from 'motion/react';
import { Check, Maximize2, Star } from 'lucide-react';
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
  }) => {
    const displaySrc = item.thumbnailUrl || item.previewUrl;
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
          duration: 0.22,
          delay: Math.min(cardIndex, 11) * 0.024,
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
        className={`${isMasonry ? 'break-inside-avoid ' : 'fv-card-contain '}group fv-surface rounded-xl overflow-hidden transition-colors duration-150 select-none ${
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
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displaySrc}
              alt={item.filename}
              draggable={false}
              referrerPolicy="no-referrer"
              loading={cardIndex < 12 ? 'eager' : 'lazy'}
              decoding="async"
              fetchPriority={cardIndex < 8 ? 'high' : 'auto'}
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
            className={`absolute top-2.5 left-2.5 w-6 h-6 rounded-md border flex items-center justify-center transition-opacity cursor-pointer ${
              isSelected
                ? 'bg-blue-600 border-blue-600 text-white opacity-100'
                : 'bg-black/45 border-white/40 text-transparent opacity-0 group-hover:opacity-100 hover:border-white'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </button>

          {/* Top-right favorite star toggle */}
          <motion.button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar(item.id);
            }}
            whileTap={{ scale: 0.85 }}
            aria-label={item.starred ? `Unstar ${item.filename}` : `Star ${item.filename}`}
            aria-pressed={item.starred}
            className={`absolute top-2.5 right-2.5 w-7 h-7 rounded-lg flex items-center justify-center backdrop-blur-xs transition-opacity cursor-pointer ${
              item.starred
                ? 'bg-amber-500/85 text-white opacity-100'
                : 'bg-black/45 text-white/80 opacity-0 group-hover:opacity-100 hover:bg-black/65'
            }`}
          >
            <motion.span
              animate={{ scale: item.starred ? [1, 1.28, 1] : 1 }}
              transition={{ duration: 0.22 }}
              className="inline-flex items-center justify-center"
            >
              <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-white' : ''}`} />
            </motion.span>
          </motion.button>

          {/* Subtle measured bottom hover bar (grid view) */}
          {!isMasonry && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-11 bg-gradient-to-t from-black/70 via-black/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between px-3 pb-2">
              <span className="text-[11px] font-mono text-white/90 truncate">
                {item.subfolder}
              </span>
              <Maximize2 className="w-3.5 h-3.5 text-white/90 shrink-0" />
            </div>
          )}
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
              {item.width > 0 ? `${item.width}×${item.height}` : 'Loading'} · {item.format}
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
