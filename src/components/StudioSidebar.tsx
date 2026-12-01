'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { motion } from 'motion/react';
import {
  Globe,
  Images,
  Crop,
  Wand2,
  Film,
  Users,
  Sparkles,
  ImagePlus,
  BookOpen,
  Command,
  Image,
  Pencil,
} from 'lucide-react';
import { WorkspaceTabId } from './Header';

/** Navigation descriptor for each studio rail entry and Cmd/Ctrl+K command item. */
export interface StudioNavEntry {
  id: WorkspaceTabId;
  label: string;
  compactLabel: string;
  subtitle: string;
  group: 'Capture & Ingestion' | 'Processing & Vision' | 'Environment';
  shortcut: string;
  icon: React.FC<{ className?: string }>;
}

/** Canonical ordered studio rail items across Capture, Processing & Vision, and Environment. */
export const STUDIO_NAV_ITEMS: StudioNavEntry[] = [
  {
    id: 'scraper',
    label: 'Capture Studio',
    compactLabel: 'Capture',
    subtitle: 'Extract, un-shrink & crawl',
    group: 'Capture & Ingestion',
    shortcut: '1',
    icon: Globe,
  },
  {
    id: 'gallery',
    label: 'Folder Gallery',
    compactLabel: 'Gallery',
    subtitle: 'Pick folder, zoom & sort',
    group: 'Capture & Ingestion',
    shortcut: '2',
    icon: Images,
  },
  {
    id: 'crop',
    label: 'Crop & Resize',
    compactLabel: 'Crop',
    subtitle: 'Aspect ratios & batch trim',
    group: 'Processing & Vision',
    shortcut: '3',
    icon: Crop,
  },
  {
    id: 'editor',
    label: 'Image Editor',
    compactLabel: 'Editor',
    subtitle: 'Rotate, paint, text & stickers',
    group: 'Processing & Vision',
    shortcut: '4',
    icon: Pencil,
  },
  {
    id: 'filters',
    label: 'Filter & Lenses',
    compactLabel: 'Filters',
    subtitle: 'Color grading & AR lenses',
    group: 'Processing & Vision',
    shortcut: '5',
    icon: Wand2,
  },
  {
    id: 'gif',
    label: 'GIF89a Motion',
    compactLabel: 'GIF',
    subtitle: 'Video clips, frames & loops',
    group: 'Processing & Vision',
    shortcut: '6',
    icon: Film,
  },
  {
    id: 'classifier',
    label: 'Face & ID Sort',
    compactLabel: 'Classifier',
    subtitle: 'Identity clustering & sort',
    group: 'Processing & Vision',
    shortcut: '7',
    icon: Users,
  },
  {
    id: 'gemma',
    label: 'Gemma 4 Vision',
    compactLabel: 'Gemma 4',
    subtitle: 'Online Gemini & local vision',
    group: 'Processing & Vision',
    shortcut: '8',
    icon: Sparkles,
  },
  {
    id: 'generate',
    label: 'AI Image Gen',
    compactLabel: 'Generate',
    subtitle: 'Built-in GGUF, Gemini & SD',
    group: 'Processing & Vision',
    shortcut: '9',
    icon: ImagePlus,
  },
  {
    id: 'docs',
    label: 'Setup & Runtime',
    compactLabel: 'Setup',
    subtitle: 'REST API, OpenAPI & deploy',
    group: 'Environment',
    shortcut: '0',
    icon: BookOpen,
  },
];

interface StudioSidebarProps {
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onPrefetchTab?: (tab: WorkspaceTabId) => void;
  onOpenCommandPalette: () => void;
  extractedCount: number;
}

const GROUPS: StudioNavEntry['group'][] = [
  'Capture & Ingestion',
  'Processing & Vision',
  'Environment',
];

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
  activeTab,
  onSelectTab,
  onPrefetchTab,
  onOpenCommandPalette,
  extractedCount,
}) => {
  return (
    <aside
      aria-label="FrameVault Studios"
      className="hidden md:flex md:w-[240px] lg:w-[260px] shrink-0 flex-col bg-white/95 dark:bg-[#0B0D12]/95 backdrop-blur-md border-r border-[#DCE1EB] dark:border-white/[0.08] sticky top-0 h-screen select-none transition-colors"
    >
      {/* Top Brand Wordmark */}
      <div className="h-14 px-4.5 flex items-center justify-between gap-2 border-b border-[#DCE1EB] dark:border-white/[0.08]">
        <button
          type="button"
          onClick={() => onSelectTab('scraper')}
          className="flex items-center gap-2.5 text-[#0F141F] dark:text-[#F3F6FA] hover:opacity-85 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-md min-w-0"
          aria-label="FrameVault Home"
        >
          <span className="w-8 h-8 rounded-lg overflow-hidden shrink-0 border border-black/15 dark:border-white/15 bg-[#0B0D12]">
            <Image
              className="w-full h-full object-cover"
            />
          </span>
          <span className="flex flex-col text-left leading-none min-w-0">
            <span className="font-display font-bold text-[15px] leading-[1.1] tracking-tight whitespace-nowrap">
              FrameVault
            </span>
            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 whitespace-nowrap">
              Calibrated Studio
            </span>
          </span>
        </button>

        {extractedCount > 0 && (
          <span className="text-[11px] font-mono tabular-nums text-blue-600 dark:text-blue-400 font-semibold shrink-0">
            {extractedCount} img
          </span>
        )}
      </div>

      {/* Quick Command Palette Trigger */}
      <div className="px-3.5 pt-3.5 pb-2">
        <motion.button
          type="button"
          onClick={onOpenCommandPalette}
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          transition={{ duration: 0.12 }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F4F6F9] dark:bg-white/[0.04] border border-[#DCE1EB] dark:border-white/[0.08] text-xs text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Command className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate font-medium">Quick jump...</span>
          </span>
          <kbd className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
            ⌘K
          </kbd>
        </motion.button>
      </div>

      {/* Grouped Navigation Rail */}
      <nav
        role="tablist"
        aria-label="Primary Workspace Studios"
        className="flex-1 overflow-y-auto px-3 py-3 space-y-5"
      >
        {GROUPS.map((group) => {
          const items = STUDIO_NAV_ITEMS.filter((it) => it.group === group);
          return (
            <div key={group} className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
                {group}
              </div>

              {items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    role="tab"
                    id={`tab-rail-${item.id}`}
                    aria-selected={isActive}
                    aria-controls={`tabpanel-${item.id}`}
                    onClick={() => onSelectTab(item.id)}
                    onMouseEnter={() => onPrefetchTab?.(item.id)}
                    onFocus={() => onPrefetchTab?.(item.id)}
                    whileTap={{ scale: 0.985 }}
                    transition={{ duration: 0.1 }}
                    className={`relative w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isActive
                        ? 'text-[#0F141F] dark:text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-[#F4F6F9]/75 dark:hover:bg-white/[0.04] hover:text-[#0F141F] dark:hover:text-slate-100'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="studio-rail-active-bg"
                        transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.85 }}
                        className="absolute inset-0 rounded-xl bg-[#F4F6F9] dark:bg-[#131823] border border-[#DCE1EB] dark:border-white/[0.12] pointer-events-none"
                      />
                    )}
                    <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors duration-150 ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-[#EEF1F6] dark:bg-white/[0.06] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold leading-tight truncate whitespace-nowrap">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate mt-0.5">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>

                    <span className="relative z-10 text-[10px] font-mono text-slate-400 dark:text-slate-600 shrink-0 hidden lg:inline">
                      {item.shortcut}
                    </span>
                  </motion.button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Clean Studio Info Footer */}
      <div className="px-4 py-3 border-t border-[#DCE1EB] dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
        <span>FrameVault Studio</span>
        <span className="font-mono tabular-nums">10 studios</span>
      </div>
    </aside>
  );
};
