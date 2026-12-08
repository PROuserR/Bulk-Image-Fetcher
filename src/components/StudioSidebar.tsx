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
  PanelLeftClose,
  PanelLeftOpen,
  Network,
  Settings,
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
    id: 'smb',
    label: 'Online SMB Gallery',
    compactLabel: 'Online SMB',
    subtitle: 'Discover LAN devices & SMB shares',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.smb,
    shortcut: '8',
    icon: Network,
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
    label: 'User Manual & Docs',
    compactLabel: 'Manual',
    subtitle: 'User manual, REST API & setup',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.docs,
    shortcut: '7',
    icon: BookOpen,
  },
  {
    id: 'settings',
    label: 'Settings',
    compactLabel: 'Settings',
    subtitle: 'Themes, AI engines, presets & studio',
    group: WORKSPACE_SIDEBAR_GROUP_BY_TAB.settings,
    shortcut: '9',
    icon: Settings,
  },
];

interface StudioSidebarProps {
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onPrefetchTab?: (tab: WorkspaceTabId) => void;
  onOpenCommandPalette: () => void;
  extractedCount: number;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  themeName?: string;
}

export const StudioSidebar: React.FC<StudioSidebarProps> = React.memo(({
  activeTab,
  onSelectTab,
  onPrefetchTab,
  onOpenCommandPalette,
  extractedCount,
  collapsed = false,
  onToggleCollapse,
  themeName = 'Obsidian Atelier',
}) => {
  return (
    <aside
      aria-label="FrameVault Studios"
      data-collapsed={collapsed ? 'true' : 'false'}
      className={`hidden md:flex shrink-0 flex-col bg-[var(--fv-sidebar-bg)] backdrop-blur-xl border-r border-[var(--fv-border)] sticky top-0 h-screen select-none transition-[width,background-color,border-color] duration-200 ${
        collapsed ? 'md:w-[68px]' : 'md:w-[232px] lg:w-[248px]'
      }`}
    >
      {/* Top Brand Lockup & Collapse Toggle */}
      <div
        className={`h-14 flex items-center border-b border-[#E2E2DF] dark:border-white/[0.07] ${
          collapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3.5'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectTab('scraper')}
          className="flex items-center gap-2.5 text-[#111113] dark:text-[#F4F4F6] hover:opacity-85 transition-opacity cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6CFF] rounded-md min-w-0"
          aria-label="FrameVault Home"
          title="FrameVault Home"
        >
          <FrameVaultLogo className="w-7 h-7 shrink-0" />
          {!collapsed && (
            <span className="font-display font-bold text-[15px] tracking-tight whitespace-nowrap">
              FrameVault
            </span>
          )}
        </button>

        {!collapsed && (
          <div className="flex items-center gap-1.5 shrink-0">
            {extractedCount > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-[#2F6BFF] dark:text-[#668FFF] font-semibold">
                {extractedCount} img
              </span>
            )}
            {onToggleCollapse && (
              <button
                type="button"
                id="sidebar-collapse-btn"
                data-testid="sidebar-collapse-btn"
                onClick={onToggleCollapse}
                aria-label="Collapse studio sidebar"
                title="Collapse sidebar to icon rail"
                className="p-1.5 rounded-lg text-[#64646D] dark:text-[#8E909C] hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Expand Trigger (shown cleanly in collapsed rail) */}
      {collapsed && onToggleCollapse && (
        <div className="px-2.5 pt-2.5 flex justify-center">
          <button
            type="button"
            id="sidebar-collapse-btn"
            data-testid="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label="Expand studio sidebar"
            title="Expand studio sidebar"
            className="w-10 h-8 rounded-lg flex items-center justify-center text-[#64646D] dark:text-[#989AA6] hover:text-[#111113] dark:hover:text-white hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Spotlight Command Trigger */}
      <div className={collapsed ? 'px-2.5 pt-2.5 pb-1' : 'px-3 pt-3.5 pb-1.5'}>
        <motion.button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open quick jump command palette"
          title="Quick jump (⌘K)"
          whileTap={{ scale: 0.985 }}
          transition={{ duration: 0.1 }}
          className={`w-full h-9 flex items-center rounded-xl bg-white dark:bg-[#141418] border border-[#E2E2DF] dark:border-white/[0.08] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] text-xs text-[#64646D] dark:text-[#989AA6] hover:border-[#C8C8C4] dark:hover:border-white/20 hover:text-[#111113] dark:hover:text-white transition-colors cursor-pointer ${
            collapsed ? 'justify-center px-0' : 'justify-between gap-2 px-3'
          }`}
        >
          <span className="flex items-center gap-2 truncate">
            <Command className="w-3.5 h-3.5 opacity-75 shrink-0" />
            {!collapsed && <span className="truncate font-medium">Quick jump...</span>}
          </span>
          {!collapsed && (
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#EEEEEC] dark:bg-white/[0.06] text-[#64646D] dark:text-[#8E909C] shrink-0">
              ⌘K
            </kbd>
          )}
        </motion.button>
      </div>

      {/* Partitioned Navigation Rail: Web Scrapper, Gallery, Tools, Documentation */}
      <nav
        role="tablist"
        aria-label="Primary Workspace Studios"
        className={`flex-1 overflow-y-auto space-y-3.5 ${
          collapsed ? 'px-2.5 py-2.5' : 'px-3 py-3'
        }`}
      >
        {SIDEBAR_PARTITION_GROUPS.map((group, groupIdx) => {
          const items = STUDIO_NAV_ITEMS.filter((it) => it.group === group);
          return (
            <div
              key={group}
              data-testid={`sidebar-partition-${group.toLowerCase().replace(/\s+/g, '-')}`}
              className={
                groupIdx > 0
                  ? collapsed
                    ? 'pt-2.5 border-t border-[#E2E2DF]/75 dark:border-white/[0.06] space-y-1'
                    : 'pt-3 border-t border-[#E2E2DF]/75 dark:border-white/[0.06] space-y-1'
                  : 'space-y-1'
              }
            >
              {!collapsed && (
                <div className="px-2.5 pb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.04em] text-[#7A7A84] dark:text-[#787A86]">
                  <span>{group}</span>
                </div>
              )}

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
                    aria-label={item.label}
                    title={
                      collapsed
                        ? `${item.label} (⌘/${item.shortcut}) — ${item.subtitle}`
                        : item.subtitle
                    }
                    onClick={() => onSelectTab(item.id)}
                    onMouseEnter={() => onPrefetchTab?.(item.id)}
                    onFocus={() => onPrefetchTab?.(item.id)}
                    whileTap={{ scale: 0.985 }}
                    transition={{ duration: 0.1 }}
                    className={`group relative w-full h-9 flex items-center rounded-lg text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B6CFF] ${
                      collapsed ? 'justify-center px-0' : 'justify-between gap-2.5 px-2.5'
                    } ${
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
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-[#71717A] dark:text-[#7E808D] group-hover:text-[#111113] dark:group-hover:text-slate-200'
                        }`}
                      />
                      {!collapsed && (
                        <span className="text-[13px] font-semibold leading-tight truncate whitespace-nowrap">
                          {item.label}
                        </span>
                      )}
                    </div>

                    {!collapsed && (
                      <span
                        className={`relative z-10 text-[10px] font-mono tabular-nums shrink-0 hidden lg:inline transition-opacity ${
                          isActive
                            ? 'text-blue-600 dark:text-blue-400 opacity-90'
                            : 'text-[#8E909C] dark:text-[#565863] opacity-60 group-hover:opacity-100'
                        }`}
                      >
                        {item.shortcut}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Minimal Footer Summary */}
      <div
        className={`py-3 border-t border-[var(--fv-border)] text-[11px] text-[#64646D] dark:text-[#7A7C88] flex items-center ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {collapsed ? (
          <span className="font-mono tabular-nums" title={`${STUDIO_NAV_ITEMS.length} FrameVault studios`}>
            {extractedCount > 0 ? extractedCount : `${STUDIO_NAV_ITEMS.length}`}
          </span>
        ) : (
          <>
            <span className="truncate">{themeName}</span>
            <span className="font-mono tabular-nums shrink-0">{STUDIO_NAV_ITEMS.length} studios</span>
          </>
        )}
      </div>
    </aside>
  );
});

StudioSidebar.displayName = 'StudioSidebar';

