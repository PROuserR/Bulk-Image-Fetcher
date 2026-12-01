'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ArrowUpRight,
  Wand2,
  Crop,
  Film,
  Instagram,
  Terminal,
  Sparkles,
  Users,
  ScanFace,
  Images,
  Pencil,
} from 'lucide-react';
import { motion } from 'motion/react';
import prismShowcaseImg from '../assets/images/bento_prism_grading_1795633735516.jpg';
import { WorkspaceTabId } from './Header';

interface BentoShowcaseProps {
  onSelectTab: (tab: WorkspaceTabId) => void;
  onRunNatureSample?: () => void;
  onOpenInstagramMode: () => void;
  onOpenHarvesterMode: () => void;
}

/**
 * Asymmetric bento showcase displayed inside Capture Studio before a live scrape runs,
 * surfacing direct entry points into Color Grading & Filters, AI Face Isolation,
 * Crop & Resize, GIF89a Motion, Instagram Extraction, and Gemma 4 Vision.
 */
export const BentoShowcase: React.FC<BentoShowcaseProps> = ({
  onSelectTab,
  onOpenInstagramMode,
  onOpenHarvesterMode,
}) => {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      aria-label="FrameVault Studio Modules"
      className="space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 px-1">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F141F] dark:text-[#F3F6FA] tracking-tight">
            FrameVault Studio Pipeline
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Capture full-resolution media, browse local folders, or generate with online Gemini AI and local diffusion models—then grade, crop, and verify in one workstation.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-3 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('generate')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F141F] dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>AI Image Gen</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('gallery')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F141F] dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 whitespace-nowrap cursor-pointer"
          >
            <Images className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>Open Folder Gallery</span>
          </button>
        </div>
      </div>

      {/* Asymmetric Bento Grid */}
      <motion.div
        initial="hidden"
        animate="show"
        variants={{
          hidden: {},
          show: { transition: { staggerChildren: 0.045 } },
        }}
        className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-stretch"
      >
        {/* Featured Tile 1 (Wide Visual): Color Grading, Filters & Cropping */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 12 },
            show: { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.18 }}
          className="md:col-span-7 bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-12 group"
        >
          <div className="sm:col-span-5 relative min-h-[210px] bg-[#0B0E14] overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={prismShowcaseImg.src}
              alt="Optical calibration glass prism refracting light across filter rings and color calibration swatches"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
            />
          </div>

          <div className="sm:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                01. Optics, Grading &amp; Geometry
              </div>
              <h3 className="font-display text-lg font-bold text-[#0F141F] dark:text-[#F3F6FA] mt-1 tracking-tight">
                Filter Grading, AR Lenses &amp; Batch Crop
              </h3>
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                Non-destructive exposure, tone curves, film grain, face-anchored lenses, and exact aspect-ratio cropping rendered cleanly at full resolution.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onSelectTab('filters')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0F141F] hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-[#0F141F] rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Open Filter &amp; Lenses</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('crop')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Crop className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Crop &amp; Resize</span>
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('editor')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Image Editor</span>
              </button>
            </div>
          </div>
        </motion.article>

        {/* Featured Tile 2: AI Vision, Portrait Filtering & Gemma 4 */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 12 },
            show: { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.18 }}
          className="md:col-span-5 bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 group"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                02. AI Vision &amp; Face Isolation
              </div>
              <h3 className="font-display text-lg font-bold text-[#0F141F] dark:text-[#F3F6FA] mt-1 tracking-tight">
                Gemma 4 &amp; Human Face Engine
              </h3>
            </div>

            {/* Tactile 3-frame portrait fan */}
            <div className="flex items-center -space-x-3 shrink-0 pt-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/samples/humans/random_001.jpg"
                alt="Portrait sample 1"
                referrerPolicy="no-referrer"
                className="w-10 h-12 rounded-lg object-cover border-2 border-white dark:border-[#0E121B] -rotate-6 group-hover:-rotate-12 group-hover:-translate-x-1 transition-transform duration-300 ease-out shadow-xs bg-[#0B0E14]"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/samples/humans/random_002.jpg"
                alt="Portrait sample 2"
                referrerPolicy="no-referrer"
                className="w-10 h-12 rounded-lg object-cover border-2 border-white dark:border-[#0E121B] z-10 group-hover:-translate-y-0.5 transition-transform duration-300 ease-out shadow-xs bg-[#0B0E14]"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/samples/humans/random_003.jpg"
                alt="Portrait sample 3"
                referrerPolicy="no-referrer"
                className="w-10 h-12 rounded-lg object-cover border-2 border-white dark:border-[#0E121B] rotate-6 group-hover:rotate-12 group-hover:translate-x-1 transition-transform duration-300 ease-out shadow-xs bg-[#0B0E14]"
              />
            </div>
          </div>

          <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Automatically exclude landscapes and background clutter with AI person detection, cluster portraits by identity, or run multimodal Gemma 4 captions.
          </p>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSelectTab('gemma')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Gemma 4 Vision</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('classifier')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F4F6F9] dark:bg-white/[0.06] border border-[#DCE1EB] dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20 text-[#0F141F] dark:text-slate-200 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Face &amp; ID Sort</span>
            </button>
          </div>
        </motion.article>

        {/* Bottom Row Tile 3: Animated GIF89a Synthesis */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 12 },
            show: { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.18 }}
          className="md:col-span-4 bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500">
              <span>03. Motion Synthesis</span>
              <Film className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-bold text-[#0F141F] dark:text-[#F3F6FA] mt-2">
              Animated GIF89a Studio
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              Trim video clips or assemble multi-frame sequences with 256-color quantization, Bayer dithering, boomerang loops, crossfades, and captions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('gif')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
          >
            <span>Launch GIF89a Motion</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </motion.article>

        {/* Bottom Row Tile 4: Instagram & Nested Crawling */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 12 },
            show: { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.18 }}
          className="md:col-span-4 bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500">
              <span>04. Social &amp; Nested Crawl</span>
              <Instagram className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-bold text-[#0F141F] dark:text-[#F3F6FA] mt-2">
              Instagram Grids &amp; Nested Hubs
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              Resolve multi-slide GraphSidecar carousels, paginate timelines, or recursively discover and extract linked gallery collections.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenInstagramMode}
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start cursor-pointer"
          >
            <span>Open Instagram Mode</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </motion.article>

        {/* Bottom Row Tile 5: Harvester, Cache & Resumable Transfers */}
        <motion.article
          variants={{
            hidden: { opacity: 0, y: 12 },
            show: { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] } },
          }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.18 }}
          className="md:col-span-4 bg-white dark:bg-[#0E121B] border border-[#DCE1EB] dark:border-white/[0.08] rounded-2xl p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-slate-500">
              <span>05. Relay &amp; Resumable Export</span>
              <Terminal className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <h3 className="font-display text-base font-bold text-[#0F141F] dark:text-[#F3F6FA] mt-2">
              Harvester, Cache &amp; Pause/Resume
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              Bypass geo-blocks via in-tab JSON harvesting, reuse cached image previews, and pause or resume .ZIP and direct folder saves anytime.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenHarvesterMode}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <span>Open-Tab Harvester</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 dark:text-slate-500">
              <ScanFace className="w-3 h-3" />
              <span>AI Ready</span>
            </span>
          </div>
        </motion.article>
      </motion.div>
    </motion.section>
  );
};
