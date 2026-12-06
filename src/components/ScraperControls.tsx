'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  Search,
  Loader2,
  Code,
  Globe,
  ShieldAlert,
  Copy,
  Check,
  Terminal,
  Server,
  Instagram,
  KeyRound,
  Eye,
  EyeOff,
  X,
  ArrowRight,
  ArrowUpRight,
  FolderTree,
} from 'lucide-react';
import ultimateHeroImg from '../assets/images/hero_optical_bench_1795633734818.jpg';
import { SAMPLE_PRESETS, NESTED_HUB_PRESET } from '../utils/samplePages';
import {
  OPEN_TAB_HARVESTER_SCRIPT,
  INSTAGRAM_PROFILE_HARVESTER_SCRIPT,
} from '../utils/harvesterScripts';
import type { WorkspaceTabId } from './Header';

export type ExtractorMode = 'url' | 'nested' | 'instagram' | 'harvester' | 'paste';

export interface NestedDiscoverOptions {
  urlPatternFilter?: string;
  sameOriginOnly: boolean;
  maxGalleries: number;
  followLinkedPages: boolean;
  autoScrape?: boolean;
}

interface ScraperControlsProps {
  onScrape: (
    url: string,
    customHtml?: string,
    followLinkedPages?: boolean,
    relayOverride?: string,
    igOptions?: { sessionCookie?: string; maxPosts?: number }
  ) => void;
  onDiscoverNestedGalleries?: (url: string, options: NestedDiscoverOptions) => void;
  onFetchInstagramProfile?: (
    profileUrl: string,
    sessionCookie?: string,
    maxPosts?: number
  ) => void;
  isLoading: boolean;
  isDiscoveringNested?: boolean;
  isCrawlingNested?: boolean;
  currentUrl: string;
  relayUrl?: string;
  onRelayUrlChange?: (val: string) => void;
  geoBlocked?: boolean;
  instagramSession?: string;
  onInstagramSessionChange?: (val: string) => void;
  instagramMaxPosts?: number;
  onInstagramMaxPostsChange?: (val: number) => void;
  instagramLoginRequired?: boolean;
  requestedMode?: ExtractorMode | null;
  onModeHandled?: () => void;
  compactHeader?: boolean;
  onSelectTab?: (tab: WorkspaceTabId) => void;
  showPreviews?: boolean;
  onToggleShowPreviews?: (show?: boolean) => void;
}

export const ScraperControls: React.FC<ScraperControlsProps> = ({
  onScrape,
  onDiscoverNestedGalleries,
  onFetchInstagramProfile,
  isLoading,
  isDiscoveringNested = false,
  isCrawlingNested = false,
  currentUrl,
  relayUrl = '',
  onRelayUrlChange,
  geoBlocked = false,
  instagramSession = '',
  onInstagramSessionChange,
  instagramMaxPosts = 200,
  onInstagramMaxPostsChange,
  instagramLoginRequired = false,
  requestedMode = null,
  onModeHandled,
  compactHeader = false,
  showPreviews = true,
  onToggleShowPreviews,
}) => {
  const [mode, setMode] = useState<ExtractorMode>('url');
  const [url, setUrl] = useState(currentUrl);
  const [customHtml, setCustomHtml] = useState('');
  const [followLinkedPages, setFollowLinkedPages] = useState(true);
  const [nestedFilterPattern, setNestedFilterPattern] = useState('');
  const [nestedSameOriginOnly, setNestedSameOriginOnly] = useState(true);
  const [nestedMaxGalleries, setNestedMaxGalleries] = useState(30);
  const [igProfileInput, setIgProfileInput] = useState('');
  const [showSessionToken, setShowSessionToken] = useState(false);
  const [copiedHarvester, setCopiedHarvester] = useState(false);
  const [copiedIgHarvester, setCopiedIgHarvester] = useState(false);

  const prevGeoBlockedRef = React.useRef(geoBlocked);
  const prevIgRequiredRef = React.useRef(instagramLoginRequired);

  useEffect(() => {
    if (geoBlocked && !prevGeoBlockedRef.current) {
      setMode('harvester');
    }
    prevGeoBlockedRef.current = geoBlocked;
  }, [geoBlocked]);

  useEffect(() => {
    if (instagramLoginRequired && !prevIgRequiredRef.current) {
      setMode('instagram');
    }
    prevIgRequiredRef.current = instagramLoginRequired;
  }, [instagramLoginRequired]);

  useEffect(() => {
    if (requestedMode) {
      setMode(requestedMode);
      onModeHandled?.();
    }
  }, [requestedMode, onModeHandled]);

  const handleModeTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const order: ExtractorMode[] = ['url', 'nested', 'instagram', 'harvester', 'paste'];
    const idx = order.indexOf(mode);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setMode(order[(idx + 1) % order.length]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setMode(order[(idx - 1 + order.length) % order.length]);
    }
  };

  const triggerNestedDiscovery = (targetUrl: string, autoScrape: boolean) => {
    const clean = targetUrl.trim();
    if (!clean || !onDiscoverNestedGalleries) return;
    onDiscoverNestedGalleries(clean, {
      urlPatternFilter: nestedFilterPattern.trim() || undefined,
      sameOriginOnly: nestedSameOriginOnly,
      maxGalleries: nestedMaxGalleries,
      followLinkedPages,
      autoScrape,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'nested') {
      triggerNestedDiscovery(url, false);
    } else if (mode === 'paste' && customHtml.trim()) {
      onScrape(
        url.trim() || 'https://custom-html-snippet.local',
        customHtml,
        followLinkedPages,
        relayUrl,
        { sessionCookie: instagramSession, maxPosts: instagramMaxPosts }
      );
    } else if (mode === 'instagram') {
      handleTriggerInstagramFetch();
    } else if (url.trim()) {
      onScrape(url.trim(), undefined, followLinkedPages, relayUrl, {
        sessionCookie: instagramSession,
        maxPosts: instagramMaxPosts,
      });
    }
  };

  const handleSelectPreset = (presetUrl: string, presetHtml?: string) => {
    setUrl(presetUrl);
    setMode('url');
    onScrape(presetUrl, presetHtml, followLinkedPages, relayUrl);
  };

  const handleCopyHarvester = async () => {
    try {
      await navigator.clipboard.writeText(OPEN_TAB_HARVESTER_SCRIPT);
      setCopiedHarvester(true);
      setTimeout(() => setCopiedHarvester(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleCopyIgHarvester = async () => {
    try {
      await navigator.clipboard.writeText(INSTAGRAM_PROFILE_HARVESTER_SCRIPT);
      setCopiedIgHarvester(true);
      setTimeout(() => setCopiedIgHarvester(false), 2500);
    } catch {
      // Fallback ignored
    }
  };

  const handleTriggerInstagramFetch = () => {
    const rawCandidate = (igProfileInput || url).trim();
    if (!rawCandidate) return;
    const normalized =
      !rawCandidate.includes('/') &&
      !rawCandidate.startsWith('@') &&
      /^[a-zA-Z0-9._]{1,30}$/.test(rawCandidate)
        ? `@${rawCandidate}`
        : rawCandidate;
    setUrl(normalized);
    if (onFetchInstagramProfile) {
      onFetchInstagramProfile(normalized, instagramSession, instagramMaxPosts);
    } else {
      onScrape(normalized, undefined, followLinkedPages, relayUrl, {
        sessionCookie: instagramSession,
        maxPosts: instagramMaxPosts,
      });
    }
  };

  const resolvedIgValue = igProfileInput || (/instagram\.com|^@/i.test(url) ? url : '');
  const visibleSamples = SAMPLE_PRESETS.filter(
    (preset) => preset.id !== 'imagefap_gallery' && preset.id !== 'imagefap_jessie_rogers'
  );
  const firstSample = visibleSamples[0];

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Main Left Deck: Editorial Copy + Omnibox Scraper Controls */}
        <div
          className={`${
            compactHeader ? 'lg:col-span-12' : 'lg:col-span-7 xl:col-span-8'
          } fv-surface rounded-2xl p-6 sm:p-7 flex flex-col justify-between transition-colors`}
        >
          <div>
            {!compactHeader ? (
              <div className="mb-6">
                <div className="text-[11px] font-mono uppercase tracking-[0.1em] text-[#71717A] dark:text-[#71717A] flex flex-wrap items-center gap-x-2 gap-y-0.5 mb-2.5">
                  <span className="font-semibold text-[#2F6BFF] dark:text-[#3B6CFF] whitespace-nowrap">
                    Optical Workstation
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap">Capture, AI Synthesis &amp; Precision Grading</span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold text-[#111113] dark:text-[#F4F4F6] tracking-[-0.035em] leading-[1.06] [text-wrap:balance]">
                  Capture full originals, refine with AI, and grade every pixel.
                </h1>
                <p className="text-sm sm:text-[15px] text-[#52525B] dark:text-[#A1A1AA] leading-relaxed mt-3 max-w-2xl">
                  Recover un-shrunk web &amp; Instagram masters, isolate portraits via{' '}
                  <span className="font-medium text-[#111113] dark:text-[#F4F4F6]">
                    Only Person · Exclude Landscape (AI)
                  </span>
                  , then edit, convert formats, synthesize GIF89a motion, or direct AI generation in one place.
                </p>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <h1 className="font-display text-lg font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                  Capture &amp; Extraction Pipeline
                </h1>
              </div>
            )}

            {/* 5-Mode Linear-Style Bottom-Underline Switcher */}
            <div
              role="tablist"
              aria-label="Extraction Source Mode"
              className="flex flex-wrap items-center gap-x-1 gap-y-0.5 border-b border-[#E2E2DF] dark:border-white/[0.08] mb-5"
            >
              {(
                [
                  { id: 'url', label: 'Webpage URL', icon: Globe, alert: false },
                  { id: 'nested', label: 'Nested Galleries', icon: FolderTree, alert: false },
                  {
                    id: 'instagram',
                    label: 'Instagram Profile',
                    icon: Instagram,
                    alert: instagramLoginRequired,
                  },
                  {
                    id: 'harvester',
                    label: 'Open-Tab Harvester',
                    icon: ShieldAlert,
                    alert: geoBlocked,
                  },
                  { id: 'paste', label: 'Paste HTML', icon: Code, alert: false },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isSelected = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setMode(item.id)}
                    onKeyDown={handleModeTabKeyDown}
                    className={`relative flex items-center gap-1.5 px-2 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'text-[#111113] dark:text-[#F4F4F6]'
                        : item.alert
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-[#71717A] dark:text-[#A1A1AA] hover:text-[#111113] dark:hover:text-[#F4F4F6]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-[#2F6BFF] dark:text-[#3B6CFF]' : ''
                      }`}
                    />
                    <span>{item.label}</span>
                    {isSelected && (
                      <motion.span
                        layoutId="capture-mode-underline"
                        transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                        className="absolute left-0 right-0 -bottom-px h-[2px] bg-[#2F6BFF] dark:bg-[#3B6CFF] rounded-full"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Unified Omnibox Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode !== 'instagram' && mode !== 'harvester' && (
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#71717A]">
                    {mode === 'nested' ? (
                      <FolderTree className="w-4 h-4" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                  </div>
                  <input
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder={
                      mode === 'nested'
                        ? 'https://example.com/archives/ — webpage linking to multiple child gallery URLs...'
                        : mode === 'paste'
                          ? 'Optional source webpage URL for relative link resolution...'
                          : 'https://example.com/gallery, instagram.com/username, or batch preview URLs...'
                    }
                    required={mode === 'url' || mode === 'nested'}
                    className="w-full h-12 pl-10 pr-10 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl text-sm text-[#111113] dark:text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/35 focus:border-[#2F6BFF] dark:focus:border-[#3B6CFF] transition-all"
                  />
                  {url && (
                    <button
                      type="button"
                      aria-label="Clear URL input"
                      onClick={() => setUrl('')}
                      className="absolute inset-y-0 right-2.5 flex items-center text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {mode === 'nested' ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <button
                      type="submit"
                      disabled={isDiscoveringNested || isCrawlingNested || !url.trim()}
                      className="h-12 flex items-center justify-center gap-2 px-4 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] disabled:opacity-60 text-[#111113] dark:text-[#F4F4F6] font-semibold text-sm rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isDiscoveringNested ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Scanning...</span>
                        </>
                      ) : (
                        <>
                          <Search className="w-4 h-4" />
                          <span>Discover Galleries</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isDiscoveringNested || isCrawlingNested || !url.trim()}
                      onClick={() => triggerNestedDiscovery(url, true)}
                      className="h-12 flex items-center justify-center gap-2 px-5 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-60 text-white font-semibold text-sm rounded-xl transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF] focus-visible:ring-offset-2 cursor-pointer"
                    >
                      {isCrawlingNested ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Crawling All...</span>
                        </>
                      ) : (
                        <>
                          <FolderTree className="w-4 h-4" />
                          <span>Scrape All Nested</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      isLoading ||
                      (mode === 'paste' ? !customHtml.trim() && !url.trim() : !url.trim())
                    }
                    className="h-12 flex items-center justify-center gap-2 px-5 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-55 text-white font-semibold text-sm rounded-xl transition-colors shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6BFF] focus-visible:ring-offset-2 cursor-pointer"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Extracting...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>Extract Full Images</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Mode: Webpage URL Options & Quick Test Presets */}
            {mode === 'url' && (
              <div className="pt-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#E2E2DF] dark:border-white/[0.07] text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <label
                    className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                    title="Resolves signed master links inside linked detail / photo subpages"
                  >
                    <input
                      type="checkbox"
                      checked={followLinkedPages}
                      onChange={(e) => setFollowLinkedPages(e.target.checked)}
                      className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                    />
                    <span>Follow Linked Detail Webpages</span>
                  </label>

                  {onToggleShowPreviews && (
                    <label
                      className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                      title="Skip loading scraped image previews in the contact sheet to save mobile data and bandwidth"
                    >
                      <input
                        type="checkbox"
                        data-testid="scraper-data-saver-toggle"
                        checked={!showPreviews}
                        onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                        className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                      />
                      <span>Save Data (Hide Previews)</span>
                    </label>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                  <span className="text-[#71717A] whitespace-nowrap">Try sample:</span>
                  {visibleSamples.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset.url, preset.html)}
                      className="px-2 py-1 rounded-lg text-xs font-medium text-[#111113] dark:text-[#E4E4E7] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] border border-transparent hover:border-[#E2E2DF] dark:hover:border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {preset.name.split(' ')[0]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('nested');
                      setUrl('preset:nested_galleries_hub');
                      triggerNestedDiscovery('preset:nested_galleries_hub', true);
                    }}
                    className="px-2 py-1 rounded-lg text-xs font-medium text-[#111113] dark:text-[#E4E4E7] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.08] border border-transparent hover:border-[#E2E2DF] dark:hover:border-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    title={NESTED_HUB_PRESET.description}
                  >
                    Nested Hub
                  </button>
                </div>
              </div>
            )}

            {/* Mode: Nested Multi-Gallery Options */}
            {mode === 'nested' && (
              <div className="pt-3.5 flex flex-col gap-3 border-t border-[#E2E2DF] dark:border-white/[0.07] text-xs animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label
                      className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                      title="Follows every photo thumbnail detail webpage inside each child gallery to get full-res masters"
                    >
                      <input
                        type="checkbox"
                        checked={followLinkedPages}
                        onChange={(e) => setFollowLinkedPages(e.target.checked)}
                        className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0"
                      />
                      <span>Follow Linked Detail Webpages</span>
                    </label>

                    <label
                      className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                      title="Keep discovered child gallery links on the same root website domain"
                    >
                      <input
                        type="checkbox"
                        checked={nestedSameOriginOnly}
                        onChange={(e) => setNestedSameOriginOnly(e.target.checked)}
                        className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0"
                      />
                      <span>Same domain only</span>
                    </label>

                    {onToggleShowPreviews && (
                      <label
                        className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                        title="Skip loading scraped image previews in the contact sheet to save bandwidth"
                      >
                        <input
                          type="checkbox"
                          checked={!showPreviews}
                          onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                          className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                        />
                        <span>Save Data (Hide Previews)</span>
                      </label>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={isDiscoveringNested || isCrawlingNested}
                    onClick={() => {
                      setUrl('preset:nested_galleries_hub');
                      triggerNestedDiscovery('preset:nested_galleries_hub', false);
                    }}
                    className="px-3 py-1.5 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#E4E4E7] rounded-lg transition-colors text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Try Nested Hub Sample (3 Galleries)
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex-1">
                    <label htmlFor="nested-url-filter" className="sr-only">
                      Optional gallery URL or title filter pattern
                    </label>
                    <input
                      id="nested-url-filter"
                      type="text"
                      value={nestedFilterPattern}
                      onChange={(e) => setNestedFilterPattern(e.target.value)}
                      placeholder="Optional URL or title filter (e.g. /galleries/ or /2026/i)"
                      className="w-full px-3 py-2 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-lg font-mono text-xs text-[#111113] dark:text-[#F4F4F6] placeholder-[#71717A] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                    />
                  </div>

                  <label className="flex items-center gap-2 text-[#52525B] dark:text-[#A1A1AA] shrink-0">
                    <span className="font-medium whitespace-nowrap">Max Galleries</span>
                    <select
                      aria-label="Maximum child galleries to discover"
                      value={nestedMaxGalleries}
                      onChange={(e) => setNestedMaxGalleries(Number(e.target.value))}
                      className="px-2.5 py-2 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-lg font-mono text-xs tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                    >
                      <option value={15}>15</option>
                      <option value={30}>30</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </label>
                </div>
              </div>
            )}

            {/* Mode: Instagram Profile Studio */}
            {mode === 'instagram' && (
              <div className="pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.07] space-y-4 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      Instagram Profile Full-Resolution Extractor
                    </h2>
                    <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5">
                      Extracts public grids &amp; carousels instantly, or add your{' '}
                      <code className="font-mono text-[#111113] dark:text-[#E4E4E7]">sessionid</code> cookie to paginate timelines.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyIgHarvester}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EEEEEC] hover:bg-[#E2E2DF] dark:bg-[#18181D] dark:hover:bg-white/[0.12] border border-[#E2E2DF] dark:border-white/[0.08] text-[#111113] dark:text-[#E4E4E7] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                  >
                    {copiedIgHarvester ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Copied IG Harvester</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy IG Profile Harvester</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-5">
                    <label
                      htmlFor="ig-profile-input"
                      className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5"
                    >
                      Profile URL or @username
                    </label>
                    <input
                      id="ig-profile-input"
                      type="text"
                      value={resolvedIgValue}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setIgProfileInput(nextVal);
                        setUrl(nextVal);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleTriggerInstagramFetch();
                        }
                      }}
                      placeholder="https://www.instagram.com/natgeo/ or @natgeo"
                      className="w-full px-3.5 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl text-sm text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <label
                      htmlFor="ig-session-input"
                      className="flex items-center gap-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#71717A]" />
                      <span>Optional sessionid or Cookie Header</span>
                    </label>
                    <div className="relative">
                      <input
                        id="ig-session-input"
                        type={showSessionToken ? 'text' : 'password'}
                        value={instagramSession}
                        onChange={(e) => onInstagramSessionChange?.(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleTriggerInstagramFetch();
                          }
                        }}
                        placeholder="sessionid or csrftoken=...; sessionid=..."
                        className="w-full pl-3.5 pr-9 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                      />
                      <button
                        type="button"
                        aria-label={showSessionToken ? 'Hide sessionid' : 'Show sessionid'}
                        onClick={() => setShowSessionToken(!showSessionToken)}
                        className="absolute inset-y-0 right-2.5 flex items-center text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer"
                      >
                        {showSessionToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="md:col-span-3 flex items-end gap-2">
                    <div className="w-24">
                      <label
                        htmlFor="ig-max-posts"
                        className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5"
                      >
                        Max Photos
                      </label>
                      <select
                        id="ig-max-posts"
                        value={instagramMaxPosts}
                        onChange={(e) => onInstagramMaxPostsChange?.(Number(e.target.value))}
                        className="w-full px-2.5 py-2.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl text-xs font-mono tabular-nums text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                      >
                        <option value={50}>50</option>
                        <option value={100}>100</option>
                        <option value={200}>200</option>
                        <option value={500}>500</option>
                        <option value={1000}>1000</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={isLoading || !resolvedIgValue.trim()}
                      onClick={handleTriggerInstagramFetch}
                      className="flex-1 py-2.5 px-4 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] disabled:opacity-45 text-white rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Fetching...</span>
                        </>
                      ) : (
                        <span>Fetch Profile</span>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#71717A] dark:text-[#A1A1AA]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    {onToggleShowPreviews && (
                      <label
                        className="flex items-center gap-2 cursor-pointer select-none text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                        title="Skip loading scraped image previews in the contact sheet to save data"
                      >
                        <input
                          type="checkbox"
                          checked={!showPreviews}
                          onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                          className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                        />
                        <span>Save Data (Hide Previews)</span>
                      </label>
                    )}
                    <span>
                      Tip: If your server IP hits an Instagram rate limit, run the IG Harvester script in your logged-in tab and paste its JSON.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMode('paste')}
                    className="inline-flex items-center gap-1 text-[#2F6BFF] dark:text-[#3B6CFF] hover:underline font-medium whitespace-nowrap cursor-pointer"
                  >
                    <span>Open Paste Box</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            )}

            {/* Mode: Open-Tab Harvester & Relay Bypass */}
            {mode === 'harvester' && (
              <div className="pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.07] space-y-4 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Terminal className="w-4 h-4 text-[#71717A] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-sm font-semibold text-[#111113] dark:text-[#F4F4F6]">
                        Open-Tab Console Harvester &amp; Relay Worker
                      </h2>
                      <p className="text-xs text-[#71717A] dark:text-[#A1A1AA] mt-0.5 leading-relaxed">
                        Bypass server geo-blocks or private sessions by running the harvester script in your open gallery browser tab, then pasting the resulting JSON manifest.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyHarvester}
                      className="flex items-center gap-1.5 px-3.5 py-2 bg-[#111113] hover:bg-[#1E1E22] dark:bg-[#3B6CFF] dark:hover:bg-[#2F6BFF] text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {copiedHarvester ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied Harvester Script</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Console Harvester</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setMode('paste')}
                      className="px-3.5 py-2 border border-[#E2E2DF] dark:border-white/[0.1] hover:bg-[#EEEEEC] dark:hover:bg-white/[0.06] text-[#111113] dark:text-[#E4E4E7] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Paste JSON Output
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <label
                    htmlFor="relay-url-input"
                    className="flex items-center gap-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] shrink-0"
                  >
                    <Server className="w-3.5 h-3.5 text-[#71717A]" />
                    <span>Optional Relay / CORS Worker URL</span>
                  </label>
                  <input
                    id="relay-url-input"
                    type="text"
                    value={relayUrl}
                    onChange={(e) => onRelayUrlChange?.(e.target.value)}
                    placeholder="https://your-non-uk-worker.workers.dev/?url="
                    className="flex-1 px-3.5 py-2 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                  />
                </div>
              </div>
            )}

            {/* Mode: Paste Previews / HTML / JSON */}
            {mode === 'paste' && (
              <div className="pt-3.5 border-t border-[#E2E2DF] dark:border-white/[0.07] space-y-2 animate-fadeIn">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label
                    htmlFor="custom-html-textarea"
                    className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    Paste Preview Image URLs (one per line), Raw HTML Source, or Harvester JSON Manifest
                  </label>
                  <div className="flex items-center gap-3 shrink-0">
                    {onToggleShowPreviews && (
                      <label
                        className="flex items-center gap-2 cursor-pointer select-none text-xs text-[#52525B] dark:text-[#A1A1AA] font-medium whitespace-nowrap"
                        title="Skip loading scraped image previews in the contact sheet to save bandwidth"
                      >
                        <input
                          type="checkbox"
                          checked={!showPreviews}
                          onChange={(e) => onToggleShowPreviews(!e.target.checked)}
                          className="w-4 h-4 rounded border-[#D4D4D8] dark:border-white/[0.2] accent-[#2F6BFF] shrink-0 cursor-pointer"
                        />
                        <span>Save Data (Hide Previews)</span>
                      </label>
                    )}
                    {customHtml && (
                      <button
                        type="button"
                        onClick={() => setCustomHtml('')}
                        className="text-xs text-[#71717A] hover:text-[#111113] dark:hover:text-[#F4F4F6] cursor-pointer"
                      >
                        Clear paste box
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id="custom-html-textarea"
                  rows={5}
                  value={customHtml}
                  onChange={(e) => setCustomHtml(e.target.value)}
                  placeholder={
                    'https://cdn.example.com/images/thumb/photo_01.jpg\nhttps://example.com/photo/123456\n— or paste View-Source HTML or Harvester JSON —'
                  }
                  className="w-full p-3.5 bg-[#F6F6F4] dark:bg-[#09090B] border border-[#E2E2DF] dark:border-white/[0.1] rounded-xl font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-[#2F6BFF]/40"
                />
              </div>
            )}
          </form>
        </div>

        {/* Right Column: Optical Studio Hero Card (shown on empty state / landing hero) */}
        {!compactHeader && (
          <aside className="lg:col-span-5 xl:col-span-4 relative rounded-2xl overflow-hidden border border-[#E2E2DF] dark:border-white/[0.08] bg-[#09090B] min-h-[300px] flex flex-col justify-end group">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={ultimateHeroImg.src}
              alt="Anodized black cinema prime lens, optical loupe, and portrait contact strip on dark slate"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ease-out"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#09090B]/95 via-[#09090B]/45 to-transparent"
            />

            <div className="relative z-10 p-5 sm:p-6 text-white space-y-3">
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.08em] text-[#93B4FF]">
                <span>Optical Pipeline</span>
                <span aria-hidden="true" className="text-white/35">·</span>
                <span className="text-white/80">AI Vision Ready</span>
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold leading-snug text-white [text-wrap:balance]">
                Inspect, filter faces with AI, and process every pixel.
              </h2>
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {firstSample && (
                  <button
                    type="button"
                    onClick={() => handleSelectPreset(firstSample.url, firstSample.html)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/95 hover:bg-white text-[#111113] rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                  >
                    <span>Run Nature Sample</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </aside>
        )}
      </section>
    </div>
  );
};
