'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Sun, Moon, Command, ChevronRight, Settings } from 'lucide-react';
import { FrameVaultLogo } from './FrameVaultLogo';

import type { WorkspaceTabId } from '../utils/unifiedEditorLogic';

export type { WorkspaceTabId };

interface HeaderProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  activeTab: WorkspaceTabId;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onPrefetchTab?: (tab: WorkspaceTabId) => void;
  onOpenCommandPalette: () => void;
  onExportProjectZip: () => void;
  isExportingZip: boolean;
}

const TAB_LABELS: Record<WorkspaceTabId, string> = {
  scraper: 'Capture Studio',
  gallery: 'Folder Gallery',
  smb: 'Online SMB Gallery',
  editor: 'Photo Editor',
  gif: 'GIF89a Motion',
  classifier: 'Face & ID Sort',
  generate: 'AI Image Gen',
  docs: 'User Manual & Docs',
  settings: 'Settings',
};

const MOBILE_TABS: { id: WorkspaceTabId; label: string }[] = [
  { id: 'scraper', label: 'Capture' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'smb', label: 'Online SMB' },
  { id: 'editor', label: 'Edit' },
  { id: 'gif', label: 'GIF89a' },
  { id: 'classifier', label: 'Face Sort' },
  { id: 'generate', label: 'Image Gen' },
  { id: 'docs', label: 'Manual' },
  { id: 'settings', label: 'Settings' },
];

export const Header: React.FC<HeaderProps> = React.memo(({
  theme,
  onToggleTheme,
  activeTab,
  onSelectTab,
  onPrefetchTab,
  onOpenCommandPalette,
  onExportProjectZip,
  isExportingZip,
}) => {
  useEffect(() => {
    const el = document.getElementById(`tab-mobile-${activeTab}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeTab]);

  return (
    <header className="sticky top-0 z-40 bg-[var(--fv-header-bg)] backdrop-blur-xl border-b border-[var(--fv-border)] transition-colors">
      <div className="px-2.5 sm:px-6 lg:px-8 h-13 md:h-14 flex items-center justify-between gap-1.5 sm:gap-4">
        {/* Left: Mobile Brand OR Desktop Contextual Studio Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onSelectTab('scraper')}
            className="md:hidden flex items-center gap-1.5 text-[#111113] dark:text-[#F4F4F6] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
            aria-label="FrameVault Home"
          >
            <FrameVaultLogo className="w-6 h-6 sm:w-7 sm:h-7 shrink-0" />
            <span className="font-display font-bold text-[13px] sm:text-[14px] tracking-tight">
              FrameVault
            </span>
          </button>

          <nav
            aria-label="Breadcrumb"
            className="hidden md:flex items-center gap-1.5 text-xs sm:text-[13px] min-w-0"
          >
            <button
              type="button"
              onClick={() => onSelectTab('scraper')}
              className="font-display font-semibold text-[#111113] dark:text-[#F4F4F6] hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap cursor-pointer"
            >
              FrameVault
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-[#8E909C] shrink-0" />
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={activeTab}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="font-medium text-[#64646D] dark:text-[#989AA6] truncate"
              >
                {TAB_LABELS[activeTab]}
              </motion.span>
            </AnimatePresence>
          </nav>
        </div>

        {/* Right Controls: Unified Settings + Mobile Menu + Theme Switch + Primary Export */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            id="header-settings-btn"
            data-testid="header-settings-btn"
            onClick={() => onSelectTab('settings')}
            onMouseEnter={() => onPrefetchTab?.('settings')}
            onFocus={() => onPrefetchTab?.('settings')}
            aria-label="Open Settings"
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            title="All Themes, AI Engines, Export Presets & Capture Settings (9)"
            className={`flex items-center justify-center gap-1.5 w-8 sm:w-auto sm:px-3 h-8 sm:h-9 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              activeTab === 'settings'
                ? 'border-blue-600/70 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold'
                : 'border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#17171C] text-[#111113] dark:text-slate-200 hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06]'
            }`}
          >
            <Settings className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Settings</span>
          </button>

          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Open quick studio switcher"
            className="md:hidden w-8 sm:w-auto h-8 sm:h-9 sm:px-2.5 flex items-center justify-center gap-1 rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#17171C] text-xs font-medium text-[#111113] dark:text-slate-200 cursor-pointer shrink-0"
          >
            <Command className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Menu</span>
          </button>

          <motion.button
            type="button"
            onClick={onToggleTheme}
            whileTap={{ scale: 0.92 }}
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#52525B] hover:text-[#111113] dark:text-[#989AA6] dark:hover:text-white rounded-lg border border-[#E2E2DF] dark:border-white/[0.09] bg-white dark:bg-[#17171C] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer shrink-0 overflow-hidden"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={theme}
                initial={{ opacity: 0, rotate: -45, scale: 0.75 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 45, scale: 0.75 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex items-center justify-center"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </motion.span>
            </AnimatePresence>
          </motion.button>

          <button
            type="button"
            onClick={onExportProjectZip}
            disabled={isExportingZip}
            className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 h-8 sm:h-9 text-xs font-semibold text-white bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 rounded-lg shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isExportingZip ? (
                'Packaging...'
              ) : (
                <>
                  <span className="hidden sm:inline">Export Project (.ZIP)</span>
                  <span className="sm:hidden">ZIP</span>
                </>
              )}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Compact Studio Strip */}
      <div
        role="tablist"
        aria-label="Mobile Workspace Tabs"
        className="md:hidden border-t border-[#E2E2DF]/80 dark:border-white/[0.06] px-4 flex items-center gap-4 overflow-x-auto text-xs font-medium h-10"
      >
        {MOBILE_TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`tab-mobile-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`tabpanel-${tab.id}`}
              onClick={() => onSelectTab(tab.id)}
              onMouseEnter={() => onPrefetchTab?.(tab.id)}
              onFocus={() => onPrefetchTab?.(tab.id)}
              className={`relative h-full flex items-center whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'text-[#111113] dark:text-white font-semibold'
                  : 'text-[#64646D] dark:text-[#8E909C]'
              }`}
            >
              {tab.label}
              {isActive && (
                <motion.span
                  layoutId="mobile-tab-underline"
                  transition={{ type: 'spring', stiffness: 500, damping: 38 }}
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600 dark:bg-blue-400"
                />
              )}
            </button>
          );
        })}
      </div>
    </header>
  );
});

Header.displayName = 'Header';
