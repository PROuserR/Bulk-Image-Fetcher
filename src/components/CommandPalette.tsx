'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Search,
  ArrowRight,
  Sun,
  Moon,
  Download,
  Sparkles,
  Instagram,
  FolderTree,
  FolderOpen,
  RefreshCw,
  Palette,
  Settings,
  X,
} from 'lucide-react';
import { WorkspaceTabId } from './Header';
import { STUDIO_NAV_ITEMS } from './StudioSidebar';

interface CommandAction {
  id: string;
  label: string;
  detail: string;
  category: 'Studios' | 'Quick Actions';
  shortcut?: string;
  icon: React.FC<{ className?: string }>;
  run: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'light' | 'dark';
  themeName?: string;
  onToggleTheme: () => void;
  onCycleTheme?: () => void;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onOpenFormatConverter?: () => void;
  onOpenAssistant?: () => void;
  onRunNatureSample: () => void;
  onOpenNestedMode?: () => void;
  onOpenInstagramMode: () => void;
  onExportProjectZip: () => void;
}

/**
 * Keyboard-accessible command palette (`Cmd/Ctrl+K`) for switching between the studios
 * and triggering the AI Assistant, sample extraction, folder gallery, format converter, Instagram, nested hub, theme, and export actions.
 */
export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  theme,
  themeName,
  onToggleTheme,
  onCycleTheme,
  onSelectTab,
  onOpenFormatConverter,
  onOpenAssistant,
  onRunNatureSample,
  onOpenNestedMode,
  onOpenInstagramMode,
  onExportProjectZip,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const actions: CommandAction[] = useMemo(() => {
    const studioItems: CommandAction[] = STUDIO_NAV_ITEMS.map((item) => ({
      id: `studio-${item.id}`,
      label: item.label,
      detail: item.subtitle,
      category: 'Studios',
      shortcut: item.shortcut,
      icon: item.icon,
      run: () => {
        onSelectTab(item.id);
        onClose();
      },
    }));

    const quickItems: CommandAction[] = [
      {
        id: 'action-sample-nature',
        label: 'Run Extraction Gallery Sample',
        detail: 'Test subpage crawling, CDN un-shrinking & AI face filtering',
        category: 'Quick Actions',
        icon: Sparkles,
        run: () => {
          onSelectTab('scraper');
          onRunNatureSample();
          onClose();
        },
      },
      {
        id: 'action-open-folder-gallery',
        label: 'Open Local Folder Gallery',
        detail: 'Browse a local folder with zooming, sorting, masonry & lightbox',
        category: 'Quick Actions',
        icon: FolderOpen,
        run: () => {
          onSelectTab('gallery');
          onClose();
        },
      },
      ...(onOpenFormatConverter
        ? [
            {
              id: 'action-convert-format',
              label: 'Convert Image Format',
              detail: 'Convert PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF & GIF in Photo Editor',
              category: 'Quick Actions' as const,
              icon: RefreshCw,
              run: () => {
                onOpenFormatConverter();
                onClose();
              },
            },
          ]
        : []),
      ...(onOpenNestedMode
        ? [
            {
              id: 'action-nested-galleries',
              label: 'Open Nested Multi-Gallery Crawler',
              detail: 'Crawl a hub webpage containing multiple child gallery URLs',
              category: 'Quick Actions' as const,
              icon: FolderTree,
              run: () => {
                onSelectTab('scraper');
                onOpenNestedMode();
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'action-instagram',
        label: 'Open Instagram Profile Extractor',
        detail: 'Extract public grids, carousels & timelines',
        category: 'Quick Actions',
        icon: Instagram,
        run: () => {
          onSelectTab('scraper');
          onOpenInstagramMode();
          onClose();
        },
      },
      ...(onOpenAssistant
        ? [
            {
              id: 'action-open-assistant',
              label: 'Open AI Assistant',
              detail: 'Ask questions about any FrameVault studio or analyze images',
              category: 'Quick Actions' as const,
              icon: Sparkles,
              run: () => {
                onOpenAssistant();
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'action-open-settings',
        label: 'Open Settings (Themes, AI Engines & Export Presets)',
        detail: 'Customize look & feel, local/cloud AI endpoints, presets & capture defaults',
        category: 'Quick Actions' as const,
        shortcut: '9',
        icon: Settings,
        run: () => {
          onSelectTab('settings');
          onClose();
        },
      },
      ...(onCycleTheme
        ? [
            {
              id: 'action-cycle-studio-theme',
              label: 'Cycle Look & Feel Studio Theme',
              detail: `Current theme: ${themeName || 'Obsidian Atelier'}`,
              category: 'Quick Actions' as const,
              icon: Palette,
              run: () => {
                onCycleTheme();
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'action-theme',
        label: `Switch to ${theme === 'dark' ? 'Archival Light' : 'Darkroom'} Mode`,
        detail: 'Flip between calibrated dark & light workspace modes',
        category: 'Quick Actions',
        icon: theme === 'dark' ? Sun : Moon,
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'action-export-zip',
        label: 'Export Full Project Archive (.ZIP)',
        detail: 'Download ready-to-run codebase package',
        category: 'Quick Actions',
        icon: Download,
        run: () => {
          onExportProjectZip();
          onClose();
        },
      },
    ];

    return [...studioItems, ...quickItems];
  }, [
    theme,
    themeName,
    onToggleTheme,
    onCycleTheme,
    onSelectTab,
    onOpenFormatConverter,
    onOpenAssistant,
    onRunNatureSample,
    onOpenNestedMode,
    onOpenInstagramMode,
    onExportProjectZip,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.detail.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [actions, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIdx(0);
      const t = setTimeout(() => inputRef.current?.focus(), 20);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[selectedIdx]) {
        e.preventDefault();
        filtered[selectedIdx].run();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, filtered, selectedIdx, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="command-palette-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="FrameVault Command Palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 bg-black/45 dark:bg-black/65 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
          onClick={onClose}
        >
          <motion.div
            key="command-palette-card"
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.17, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl fv-glass rounded-2xl overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E2E2DF] dark:border-white/[0.08]">
              <Search className="w-4 h-4 text-[#8E909C] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIdx(0);
                }}
                placeholder="Jump to a processing studio, run a sample, or switch theme..."
                className="flex-1 bg-transparent text-sm text-[#111113] dark:text-white placeholder-[#8E909C] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close command palette"
                className="p-1 rounded-md text-[#8E909C] hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
              {filtered.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#64646D] dark:text-[#8E909C]">
                  No matching studios or actions.
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.icon;
                  const isSelected = idx === selectedIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={item.run}
                      className={`relative w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'text-white'
                          : 'text-[#111113] dark:text-[#F4F4F6] hover:bg-[#EEEEEC]/70 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="cmd-palette-active-row"
                          transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                          className="absolute inset-0 rounded-xl bg-blue-600 pointer-events-none"
                        />
                      )}
                      <div className="relative z-10 flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : 'bg-[#EEEEEC] dark:bg-white/[0.06] text-[#52525B] dark:text-slate-300'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{item.label}</div>
                          <div
                            className={`text-[11px] truncate ${
                              isSelected ? 'text-blue-100' : 'text-[#64646D] dark:text-[#8E909C]'
                            }`}
                          >
                            {item.detail}
                          </div>
                        </div>
                      </div>

                      <div className="relative z-10 flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[10px] font-medium ${
                            isSelected ? 'text-blue-100' : 'text-[#8E909C] dark:text-[#6C6E79]'
                          }`}
                        >
                          {item.category}
                        </span>
                        {item.shortcut ? (
                          <kbd
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : 'bg-[#EEEEEC] dark:bg-white/[0.06] text-[#64646D] dark:text-[#8E909C]'
                            }`}
                          >
                            {item.shortcut}
                          </kbd>
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5 opacity-60" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-4 py-2 border-t border-[#E2E2DF] dark:border-white/[0.08] bg-[#F6F6F4]/70 dark:bg-[#0D0D10]/70 flex items-center justify-between text-[11px] font-mono text-[#64646D] dark:text-[#8E909C]">
              <span>↑↓ Navigate · ↵ Launch · Esc Close</span>
              <span className="tabular-nums">{filtered.length} commands</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
