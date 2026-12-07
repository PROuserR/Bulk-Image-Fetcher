'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ArrowUpRight,
  SlidersHorizontal,
  Film,
  Instagram,
  Terminal,
  Sparkles,
  MessageCircle,
  Users,
  Images,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  BENTO_SILK_LIGHT,
  EDITORIAL_CERAMICIST_PORTRAIT,
  EDITORIAL_PAINTER_PORTRAIT,
  HERO_ARTISTIC_ATRIUM,
} from '../utils/artisticGalleryAssets';
import { WorkspaceTabId } from './Header';

interface BentoShowcaseProps {
  onSelectTab: (tab: WorkspaceTabId) => void;
  onRunNatureSample?: () => void;
  onOpenInstagramMode: () => void;
  onOpenHarvesterMode: () => void;
  onOpenAssistant?: () => void;
}

/**
 * Asymmetric bento showcase displayed inside Capture Studio before a live scrape runs,
 * surfacing direct entry points into Photo Editor + Format Converter, AI Image Gen,
 * AI Face Isolation, GIF89a Motion, Instagram Extraction, and the AI Assistant.
 */
export const BentoShowcase: React.FC<BentoShowcaseProps> = ({
  onSelectTab,
  onOpenInstagramMode,
  onOpenHarvesterMode,
  onOpenAssistant,
}) => {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      aria-label="FrameVault Studio Modules"
      className="space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-0.5">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
            Studio Pipeline
          </h2>
          <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
            Capture full-resolution media, browse local folders, synthesize with Gemini or local diffusion, then edit and convert formats in one workstation.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-4 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('generate')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113] dark:text-[#E4E4E7] hover:text-[#2F6BFF] dark:hover:text-[#3B6CFF] whitespace-nowrap cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
            <span>AI Image Gen</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('gallery')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111113] dark:text-[#E4E4E7] hover:text-[#2F6BFF] dark:hover:text-[#3B6CFF] whitespace-nowrap cursor-pointer transition-colors"
          >
            <Images className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
            <span>Open Folder Gallery</span>
          </button>
        </div>
      </div>

      {/* Asymmetric 2026 Bento Grid */}
      <motion.div
        initial="hidden"
        animate="show"
        variants={{
          hidden: {},
          show: { transition: { staggerChildren: 0.04 } },
        }}
        className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch"
      >
        {/* Featured Tile 1 (Wide Visual): Photo Editor, Filters, Crop & Format Conversion */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 10 },
            show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="md:col-span-7 fv-surface rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 group"
        >
          <div className="sm:col-span-5 relative min-h-[210px] bg-[#09090B] overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={BENTO_SILK_LIGHT}
              alt="Translucent indigo and warm ochre silk installation suspended in a sunlit minimalist gallery"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
            />
          </div>

          <div className="sm:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#71717A]">
                01 · Optics, Grading &amp; Formats
              </div>
              <h3 className="font-display text-lg font-bold text-[#111113] dark:text-[#F4F4F6] mt-1 tracking-tight">
                Photo Editor, Filters &amp; Format Converter
              </h3>
              <p className="text-xs sm:text-[13px] text-[#52525B] dark:text-[#A1A1AA] mt-2 leading-relaxed">
                Non-destructive exposure, color filters, face-aware AR lenses, rotate, markup, exact aspect-ratio cropping, and lossless conversion across PNG, WebP, AVIF, JPEG, ICO, and TIFF.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onSelectTab('editor')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#111113] hover:bg-[#1E1E22] dark:bg-white dark:hover:bg-[#E4E4E7] text-white dark:text-[#111113] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Open Photo Editor</span>
              </button>
            </div>
          </div>
        </motion.article>

        {/* Featured Tile 2: AI Assistant & Human Face Engine */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 10 },
            show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="md:col-span-5 fv-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 group"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.08em] text-[#71717A]">
                02 · AI Assistant &amp; Vision
              </div>
              <h3 className="font-display text-lg font-bold text-[#111113] dark:text-[#F4F4F6] mt-1 tracking-tight">
                AI Assistant &amp; Human Face Engine
              </h3>
            </div>

            {/* Tactile 3-frame editorial fan */}
            <div className="flex items-center -space-x-3 shrink-0 pt-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={EDITORIAL_PAINTER_PORTRAIT}
                alt="Editorial painter portrait in warm sunlight"
                referrerPolicy="no-referrer"
                className="w-10 h-12 rounded-lg object-cover border-2 border-white dark:border-[#111114] -rotate-6 group-hover:-rotate-12 group-hover:-translate-x-1 transition-transform duration-300 ease-out shadow-xs bg-[#09090B]"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={EDITORIAL_CERAMICIST_PORTRAIT}
                alt="Editorial artisan portrait in golden window light"
                referrerPolicy="no-referrer"
                className="w-10 h-12 rounded-lg object-cover border-2 border-white dark:border-[#111114] z-10 group-hover:-translate-y-0.5 transition-transform duration-300 ease-out shadow-xs bg-[#09090B]"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={HERO_ARTISTIC_ATRIUM}
                alt="Iridescent architectural glass atrium"
                referrerPolicy="no-referrer"
                className="w-10 h-12 rounded-lg object-cover border-2 border-white dark:border-[#111114] rotate-6 group-hover:rotate-12 group-hover:translate-x-1 transition-transform duration-300 ease-out shadow-xs bg-[#09090B]"
              />
            </div>
          </div>

          <p className="text-xs sm:text-[13px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
            Automatically exclude landscapes with AI person detection, cluster portraits by identity, or open the floating AI Assistant anytime to direct workflows and craft diffusion prompts.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenAssistant?.()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2F6BFF] hover:bg-[#2558E0] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Open Chat</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('classifier')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EEEEEC] dark:bg-[#18181D] border border-[#E2E2DF] dark:border-white/[0.08] hover:border-[#2F6BFF]/40 text-[#111113] dark:text-[#E4E4E7] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#2F6BFF] dark:text-[#3B6CFF]" />
              <span>Face &amp; ID Sort</span>
            </button>
          </div>
        </motion.article>

        {/* Bottom Row Tile 3: AI Image Synthesis & Batch Outfit Editing */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 10 },
            show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="md:col-span-4 fv-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em] text-[#71717A]">
              <span>03 · AI Image Gen</span>
              <Sparkles className="w-3.5 h-3.5 text-[#71717A]" />
            </div>
            <h3 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6] mt-2">
              Batch Synthesis &amp; Multi-Ref
            </h3>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1.5 leading-relaxed">
              Generate with Gemini or Qwen 2.1 styles, remove watermarks across image batches, or swap outfits &amp; shoes with multi-reference images.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('generate')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F6BFF] dark:text-[#3B6CFF] hover:underline self-start cursor-pointer"
          >
            <span>Open AI Image Gen</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </motion.article>

        {/* Bottom Row Tile 4: Animated GIF89a Synthesis */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 10 },
            show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="md:col-span-4 fv-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em] text-[#71717A]">
              <span>04 · Motion Synthesis</span>
              <Film className="w-3.5 h-3.5 text-[#71717A]" />
            </div>
            <h3 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6] mt-2">
              Animated GIF89a Studio
            </h3>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1.5 leading-relaxed">
              Trim video clips or assemble multi-frame sequences with 256-color quantization, Bayer dithering, boomerang loops, crossfades, and captions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('gif')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F6BFF] dark:text-[#3B6CFF] hover:underline self-start cursor-pointer"
          >
            <span>Launch GIF89a Motion</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </motion.article>

        {/* Bottom Row Tile 5: Instagram, Nested & Harvester */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 10 },
            show: { opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.16 }}
          className="md:col-span-4 fv-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-[0.08em] text-[#71717A]">
              <span>05 · Social &amp; Harvester</span>
              <div className="flex items-center gap-2 text-[#71717A]">
                <Instagram className="w-3.5 h-3.5" />
                <Terminal className="w-3.5 h-3.5" />
              </div>
            </div>
            <h3 className="font-display text-base font-bold text-[#111113] dark:text-[#F4F4F6] mt-2">
              Instagram Grids &amp; Harvester
            </h3>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-1.5 leading-relaxed">
              Resolve GraphSidecar carousels and nested hubs, or bypass geo-blocks via in-tab JSON harvesting with pause/resume ZIP export.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onOpenInstagramMode}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F6BFF] dark:text-[#3B6CFF] hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Open Instagram Mode</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onOpenHarvesterMode}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer whitespace-nowrap transition-colors"
            >
              <span>Open-Tab Harvester</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.article>
      </motion.div>
    </motion.section>
  );
};
