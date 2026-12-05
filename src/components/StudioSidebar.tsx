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
  SlidersHorizontal,
  Film,
  Users,
  ImagePlus,
  BookOpen,
  Command,
} from 'lucide-react';
import { WorkspaceTabId } from './Header';
import { FrameVaultLogo } from './FrameVaultLogo';
import {
  SIDEBAR_PARTITION_GROUPS,
  SidebarPartitionGroup,
  WORKSPACE_SIDEBAR_GROUP_BY_TAB,
} from '../utils/unifiedEditorLogic';

/** Navigation descriptor for each studio rail entry and Cmd/Ctrl+K command item. */
export interface StudioNavEntry {
  id: WorkspaceTabId;
  label: string;
  compactLabel: string;
  subtitle: string;
  group: SidebarPartitionGroup;
  shortcut: string;
  icon: React.FC<{ className?: string }>;
}

/** Canonical ordered studio rail items partitioned across Web Scrapper, Gallery, Tools, and Documentation. */
export const STUDIO_NAV_ITEMS: StudioNavEntry[] = [
  {
    id: 'scraper',
    label: 'Capture Studio',
    compactLabel: 'Capture',
    subtitle: 'Extract, un-shrink & crawl',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.scraper,
    shortcut: '1',
    icon: Globe,
  },
  {
    id: 'gallery',
    label: 'Folder Gallery',
    compactLabel: 'Gallery',
    subtitle: 'Pick folder, zoom & sort',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.gallery,
    shortcut: '2',
    icon: Images,
  },
  {
    id: 'editor',
    label: 'Photo Editor',
    compactLabel: 'Editor',
    subtitle: 'Crop, filters, convert & markup',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.editor,
    shortcut: '3',
    icon: SlidersHorizontal,
  },
  {
    id: 'gif',
    label: 'GIF89a Motion',
    compactLabel: 'GIF',
    subtitle: 'Video clips, frames & loops',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.gif,
    shortcut: '4',
    icon: Film,
  },
  {
    id: 'classifier',
    label: 'Face & ID Sort',
    compactLabel: 'Classifier',
    subtitle: 'Identity clustering & sort',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.classifier,
    shortcut: '5',
    icon: Users,
  },
  {
    id: 'generate',
    label: 'AI Image Gen',
    compactLabel: 'Generate',
    subtitle: 'Gemini AI, ComfyUI & SD WebUI',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.generate,
    shortcut: '6',
    icon: ImagePlus,
  },
  {
    id: 'docs',
    label: 'Setup & Runtime',
    compactLabel: 'Setup',
    subtitle: 'REST API, OpenAPI & deploy',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.docs,
    shortcut: '7',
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

export const StudioSidebar: React.FC<StudioSidebarProps> = React.memo(({
  activeTab,
  onSelectTab,
  onPrefetchTab,
  onOpenCommandPalette,
  extractedCount,
}) => {
  return (
    <aside
      aria-label="FrameVault Studios"
      className="hidden md:flex md:w-[232px] lg:w-[248px] shrink-0 flex-col bg-[#F6F6F4]/95 dark:bg-[#0B0B0E]/95 backdrop-blur-xl border-r border-[#E2E2DF] dark:border-white/[0.07] sticky top-0 h-screen select-none transition-colors"
    >
      {/* Top Brand Lockup — crisp 1-line wordmark */}
      <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-[#E2E2DF] dark:border-white/[0.07]">
        <button
          type="button"
          onClick={() => onSelectTab('scraper')}
          className="flex items-center gap-2.5 text-[#111113] dark:text-[#F4F4F6] hover:opacity-85 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6CFF] rounded-md min-w-0"
          aria-label="FrameVault Home"
        >
          <FrameVaultLogo className="w-7 h-7" />
          <span className="font-display font-bold text-[15px] tracking-tight whitespace-nowrap">
            FrameVault
          </span>
        </button>

        {extractedCount > 0 && (
          <span className="text-[11px] font-mono tabular-nums text-[#2F6BFF] dark:text-[#668FFF] font-semibold shrink-0">
            {extractedCount} img
          </span>
        )}
      </div>

      {/* Spotlight Command Trigger */}
      <div className="px-3 pt-3.5 pb-1.5">
        <motion.button
          type="button"
          onClick={onOpenCommandPalette}
          whileTap={{ scale: 0.985 }}
          transition={{ duration: 0.1 }}
          className="w-full h-9 flex items-center justify-between gap-2 px-3 rounded-xl bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] text-xs text-[#64646D] dark:text-[#989AA6] hover:border-[#C8C8C4] dark:hover:border-white/20 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Command className="w-3.5 h-3.5 opacity-75 shrink-0" />
            <span className="truncate font-medium">Quick jump...</span>
          </span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#EEEEEC] dark:bg-white/[0.06] text-[#64646D] dark:text-[#8E909C] shrink-0">
            ⌘K
          </kbd>
        </motion.button>
      </div>

      {/* Partitioned Navigation Rail: Web Scrapper, Gallery, Tools, Documentation */}
      <nav
        role="tablist"
        aria-label="Primary Workspace Studios"
        className="flex-1 overflow-y-auto px-3 py-3 space-y-3.5"
      >
        {SIDEBAR_PARTITION_GROUPS.map((group, groupIdx) => {
          const items = STUDIO_NAV_ITEMS.filter((it) => it.group === group);
          return (
            <div
              key={group}
              data-testid={`sidebar-partition-${group.toLowerCase().replace(/\s+/g, '-')}`}
              className={
                groupIdx > 0
                  ? 'pt-3 border-t border-[#E2E2DF]/75 dark:border-white/[0.06] space-y-1'
                  : 'space-y-1'
              }
            >
              <div className="px-2.5 pb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.04em] text-[#7A7A84] dark:text-[#787A86]">
                <span>{group}</span>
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
                    title={item.subtitle}
                    onClick={() => onSelectTab(item.id)}
                    onMouseEnter={() => onPrefetchTab?.(item.id)}
                    onFocus={() => onPrefetchTab?.(item.id)}
                    whileTap={{ scale: 0.985 }}
                    transition={{ duration: 0.1 }}
                    className={`group relative w-full h-9 flex items-center justify-between gap-2.5 px-2.5 rounded-lg text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6CFF] ${
                      isActive
                        ? 'text-[#111113] dark:text-white'
                        : 'text-[#52525B] dark:text-[#989AA6] hover:bg-[#EEEEEC]/75 dark:hover:bg-white/[0.04] hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="studio-rail-active-bg"
                        transition={{ type: 'spring', stiffness: 460, damping: 36, mass: 0.85 }}
                        className="absolute inset-0 rounded-lg bg-white dark:bg-[#17171C] border border-[#E2E2DF] dark:border-white/[0.1] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] pointer-events-none"
                      />
                    )}
                    <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-colors duration-150 ${
                          isActive
                            ? 'text-[#2F6BFF] dark:text-[#5B85FF]'
                            : 'text-[#71717A] dark:text-[#7E808D] group-hover:text-[#111113] dark:group-hover:text-slate-200'
                        }`}
                      />
                      <span className="text-[13px] font-semibold leading-tight truncate whitespace-nowrap">
                        {item.label}
                      </span>
                    </div>

                    <span
                      className={`relative z-10 text-[10px] font-mono tabular-nums shrink-0 hidden lg:inline transition-opacity ${
                        isActive
                          ? 'text-[#2F6BFF] dark:text-[#668FFF] opacity-90'
                          : 'text-[#8E909C] dark:text-[#565863] opacity-60 group-hover:opacity-100'
                      }`}
                    >
                      {item.shortcut}
                    </span>
                  </motion.button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Minimal Footer Summary */}
      <div className="px-4 py-3 border-t border-[#E2E2DF] dark:border-white/[0.07] text-[11px] text-[#64646D] dark:text-[#7A7C88] flex items-center justify-between">
        <span>Obsidian Atelier</span>
        <span className="font-mono tabular-nums">{STUDIO_NAV_ITEMS.length} studios</span>
      </div>
    </aside>
  );
});

StudioSidebar.displayName = 'StudioSidebar';
