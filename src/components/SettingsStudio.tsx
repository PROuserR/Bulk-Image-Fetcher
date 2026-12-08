'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  ImagePlus,
  Loader2,
  Moon,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_STUDIO_THEME_CONFIG,
  STUDIO_ACCENT_OPTIONS,
  STUDIO_FONT_PAIRINGS,
  STUDIO_THEME_PRESETS,
  StudioAccentId,
  StudioDensityStyle,
  StudioFontPairingId,
  StudioRadiusStyle,
  StudioThemeConfig,
  StudioThemeId,
  resolveEffectiveStudioTheme,
} from '../utils/studioThemes';
import {
  CUSTOM_LLM_SETTINGS_EVENT,
  CustomLlmSettings,
  DEFAULT_CUSTOM_LLM_SETTINGS,
  loadCustomLlmSettings,
  saveCustomLlmSettings,
} from '../utils/customLlmConfig';
import {
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  DiscoveredImageGenModel,
  GEMINI_REST_SUB_PROTOCOLS,
  GeminiImageSize,
  IMAGE_GEN_BACKEND_PRESETS,
  IMAGE_GEN_STUDIO_TABS,
  ImageGenBackendType,
  ImageGenEndpointSettings,
  ImageGenTransportMode,
  LOCAL_IMAGE_GEN_SETTINGS_EVENT,
  ONLINE_GEMINI_IMAGE_MODELS,
  getDefaultBaseUrlForBackend,
  getImageGenStudioTabForBackend,
  isOnlineImageGenBackend,
  loadImageGenSettings,
  normalizeImageGenBaseUrl,
  resolveBackendForStudioTab,
  saveImageGenSettings,
} from '../utils/localImageGenConfig';
import {
  COMFY_PIPELINE_OPTIONS,
  ComfyPipelinePreset,
  detectComfyPipelineFromModel,
} from '../utils/comfyWorkflowUtils';
import { discoverImageGenModels } from '../utils/localImageGenClient';
import {
  BATCH_EXPORT_PRESETS_EVENT,
  BatchExportPreset,
  BatchExportPresetsEventDetail,
  NAMING_TEMPLATE_TOKENS,
  deleteBatchExportPreset,
  formatPresetSummary,
  getActiveExportPreset,
  loadBatchExportPresets,
  previewPresetFilename,
  setActiveExportPresetId,
  upsertBatchExportPreset,
} from '../utils/batchExportPresets';
import type { OutputFormat, ResizeFit, ResizeMode } from '../utils/imageTransformLogic';
import {
  IMAGE_GEN_UI_MODE_EVENT,
  ImageGenUiMode,
  readImageGenUiMode,
  writeImageGenUiMode,
} from '../utils/imageGenUxLogic';
import {
  ResetSettingsScope,
  SETTINGS_SECTIONS,
  SettingsFilterTab,
  filterSettingsSections,
  getStorageFootprintSummary,
  resetSettingsScope,
} from '../utils/settingsConfigLogic';
import { LlmProviderPanel } from './LlmProviderPanel';
import type { WorkspaceTabId } from './Header';

interface SettingsStudioProps {
  themeConfig: StudioThemeConfig;
  onChangeThemeConfig: (next: StudioThemeConfig) => void;
  onToggleLightDark: () => void;
  isSidebarCollapsed: boolean;
  onToggleSidebarCollapsed: () => void;
  showCapturePreviews: boolean;
  onToggleCapturePreviews: () => void;
  relayUrl: string;
  onRelayUrlChange: (val: string) => void;
  instagramSession: string;
  onInstagramSessionChange: (val: string) => void;
  instagramMaxPosts: number;
  onInstagramMaxPostsChange: (val: number) => void;
  onExportProjectZip: () => void;
  isExportingZip: boolean;
  onSelectTab: (tab: WorkspaceTabId) => void;
  onNotify?: (message: string) => void;
}

const PRESET_SWATCH_CLASSES: Record<
  StudioThemeId,
  { canvasBg: string; cardBg: string; accentBg: string }
> = {
  'obsidian-atelier': {
    canvasBg: 'bg-[#09090B]',
    cardBg: 'bg-[#17171C]',
    accentBg: 'bg-[#3B6CFF]',
  },
  'midnight-indigo': {
    canvasBg: 'bg-[#070B14]',
    cardBg: 'bg-[#121B2E]',
    accentBg: 'bg-[#0EA5E9]',
  },
  'amber-darkroom': {
    canvasBg: 'bg-[#0D0A08]',
    cardBg: 'bg-[#201A15]',
    accentBg: 'bg-[#D97706]',
  },
  'forest-studio': {
    canvasBg: 'bg-[#070D0B]',
    cardBg: 'bg-[#14201C]',
    accentBg: 'bg-[#10B981]',
  },
  'archival-paper': {
    canvasBg: 'bg-[#F6F6F4]',
    cardBg: 'bg-[#FFFFFF]',
    accentBg: 'bg-[#2F6BFF]',
  },
  'gallery-monograph': {
    canvasBg: 'bg-[#F4F1EA]',
    cardBg: 'bg-[#FDFBF7]',
    accentBg: 'bg-[#E11D48]',
  },
};

const ACCENT_SWATCH_CLASSES: Record<Exclude<StudioAccentId, 'preset'>, string> = {
  cobalt: 'bg-[#3B6CFF]',
  sky: 'bg-[#0EA5E9]',
  amber: 'bg-[#D97706]',
  emerald: 'bg-[#10B981]',
  crimson: 'bg-[#E11D48]',
  violet: 'bg-[#7C3AED]',
};

const QUICK_MODEL_PRESETS_BY_BACKEND: Record<
  ImageGenBackendType,
  Array<{ id: string; label: string }>
> = {
  gemini: [],
  comfyui: [
    { id: 'qwen_image_2.1_turbo.safetensors', label: 'Qwen Image 2.1 Turbo' },
    { id: 'flux1-dev.safetensors', label: 'Flux.1 Dev' },
    { id: 'sd_xl_base_1.0.safetensors', label: 'SDXL Base 1.0' },
  ],
  'custom-rest': [
    { id: 'qwen-image-2.1-turbo', label: 'Qwen Image 2.1 Turbo' },
    { id: 'moss-image', label: 'MOSS Image' },
  ],
  'openai-images': [
    { id: 'qwen-image-2.1-turbo', label: 'Qwen Image 2.1 Turbo' },
    { id: 'moss-image', label: 'MOSS Image' },
    { id: 'gpt-image-1', label: 'GPT Image 1' },
  ],
  a1111: [
    { id: 'sd_xl_base_1.0.safetensors', label: 'SDXL Base 1.0' },
    { id: 'juggernautXL_v9.safetensors', label: 'Juggernaut XL' },
  ],
};

function getQuickModelPresetsForBackend(backend: ImageGenBackendType) {
  return QUICK_MODEL_PRESETS_BY_BACKEND[backend] || [];
}

interface ExportPresetDraft {
  id?: string;
  name: string;
  outputFormat: OutputFormat;
  quality: number;
  resizeMode: ResizeMode;
  width: number;
  height: number;
  maxEdge: number;
  percent: number;
  lockAspect: boolean;
  fit: ResizeFit;
  namingTemplate: string;
  preserveSubfolders: boolean;
}

function emptyExportDraft(preset?: BatchExportPreset | null): ExportPresetDraft {
  if (!preset) {
    return {
      name: '',
      outputFormat: 'webp',
      quality: 88,
      resizeMode: 'maxEdge',
      width: 1920,
      height: 1080,
      maxEdge: 1600,
      percent: 100,
      lockAspect: true,
      fit: 'cover',
      namingTemplate: '{index3}_{name}_{w}x{h}',
      preserveSubfolders: true,
    };
  }
  return {
    id: preset.isBuiltIn ? undefined : preset.id,
    name: preset.isBuiltIn ? `${preset.name} (Custom)` : preset.name,
    outputFormat: preset.outputFormat,
    quality: preset.quality,
    resizeMode: preset.resize.mode,
    width: preset.resize.width,
    height: preset.resize.height,
    maxEdge: preset.resize.maxEdge,
    percent: preset.resize.percent,
    lockAspect: preset.resize.lockAspect,
    fit: preset.resize.fit,
    namingTemplate: preset.namingTemplate,
    preserveSubfolders: preset.preserveSubfolders,
  };
}

export const SettingsStudio: React.FC<SettingsStudioProps> = ({
  themeConfig,
  onChangeThemeConfig,
  onToggleLightDark,
  isSidebarCollapsed,
  onToggleSidebarCollapsed,
  showCapturePreviews,
  onToggleCapturePreviews,
  relayUrl,
  onRelayUrlChange,
  instagramSession,
  onInstagramSessionChange,
  instagramMaxPosts,
  onInstagramMaxPostsChange,
  onExportProjectZip,
  isExportingZip,
  onSelectTab,
  onNotify,
}) => {
  const [sectionFilter, setSectionFilter] = useState<SettingsFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // LLM & Image Gen endpoint states synced globally via CustomEvents
  const [llmSettings, setLlmSettings] = useState<CustomLlmSettings>(() =>
    loadCustomLlmSettings()
  );
  const [imgSettings, setImgSettings] = useState<ImageGenEndpointSettings>(() =>
    loadImageGenSettings()
  );
  const [imgModels, setImgModels] = useState<DiscoveredImageGenModel[]>([]);
  const [imgTesting, setImgTesting] = useState(false);
  const [imgOnlineConfigured, setImgOnlineConfigured] = useState<boolean | null>(null);
  const [imgStatus, setImgStatus] = useState<{
    type: 'idle' | 'ok' | 'error';
    text: string;
  }>({ type: 'idle', text: '' });

  // Export Presets synced globally
  const [exportPresets, setExportPresets] = useState<BatchExportPreset[]>(() =>
    loadBatchExportPresets()
  );
  const [activeExportPreset, setActiveExportPreset] = useState<BatchExportPreset | null>(() =>
    getActiveExportPreset()
  );
  const [isEditingPreset, setIsEditingPreset] = useState(false);
  const [presetDraft, setPresetDraft] = useState<ExportPresetDraft>(() => emptyExportDraft());
  const [presetError, setPresetError] = useState<string | null>(null);

  // Image Gen UI Mode preference
  const [imageGenUiMode, setImageGenUiMode] = useState<ImageGenUiMode>(() =>
    typeof window !== 'undefined' ? readImageGenUiMode(window.localStorage) : 'simple'
  );

  // Sensitive session cookie reveal + Reset all confirmation + storage ticker
  const [showIgCookie, setShowIgCookie] = useState(false);
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [storageVersion, setStorageVersion] = useState(0);

  const effectiveTheme = useMemo(() => resolveEffectiveStudioTheme(themeConfig), [themeConfig]);
  const visibleSections = useMemo(
    () => filterSettingsSections(sectionFilter, searchQuery),
    [sectionFilter, searchQuery]
  );
  const visibleSectionIds = useMemo(
    () => new Set(visibleSections.map((s) => s.id)),
    [visibleSections]
  );

  const storageSummary = useMemo(() => {
    void storageVersion;
    return getStorageFootprintSummary(
      typeof window !== 'undefined' ? window.localStorage : null
    );
  }, [storageVersion]);

  useEffect(() => {
    const onLlmChanged = (e: Event) => {
      const detail = (e as CustomEvent<CustomLlmSettings>).detail;
      if (detail) {
        setLlmSettings(detail);
        setStorageVersion((v) => v + 1);
      }
    };
    const onImgChanged = (e: Event) => {
      const detail = (e as CustomEvent<ImageGenEndpointSettings>).detail;
      if (detail) {
        setImgSettings(detail);
        setStorageVersion((v) => v + 1);
      }
    };
    const onPresetsChanged = (e: Event) => {
      const detail = (e as CustomEvent<BatchExportPresetsEventDetail>).detail;
      if (detail) {
        setExportPresets(detail.presets);
        setActiveExportPreset(detail.activePreset);
        setStorageVersion((v) => v + 1);
      }
    };
    const onUiModeChanged = (e: Event) => {
      const detail = (e as CustomEvent<ImageGenUiMode>).detail;
      if (detail === 'simple' || detail === 'pro') {
        setImageGenUiMode(detail);
        setStorageVersion((v) => v + 1);
      }
    };
    window.addEventListener(CUSTOM_LLM_SETTINGS_EVENT, onLlmChanged);
    window.addEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, onImgChanged);
    window.addEventListener(BATCH_EXPORT_PRESETS_EVENT, onPresetsChanged);
    window.addEventListener(IMAGE_GEN_UI_MODE_EVENT, onUiModeChanged);
    return () => {
      window.removeEventListener(CUSTOM_LLM_SETTINGS_EVENT, onLlmChanged);
      window.removeEventListener(LOCAL_IMAGE_GEN_SETTINGS_EVENT, onImgChanged);
      window.removeEventListener(BATCH_EXPORT_PRESETS_EVENT, onPresetsChanged);
      window.removeEventListener(IMAGE_GEN_UI_MODE_EVENT, onUiModeChanged);
    };
  }, []);

  useEffect(() => {
    if (!isOnlineImageGenBackend(imgSettings.backend)) return;
    let cancelled = false;
    void discoverImageGenModels(imgSettings).then((res) => {
      if (cancelled) return;
      if (imgSettings.backend === 'gemini') {
        setImgOnlineConfigured(res.ok);
      } else if (res.ok) {
        setImgModels(res.models);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [imgSettings]);

  const handleUpdateLlm = useCallback((next: CustomLlmSettings) => {
    const saved = saveCustomLlmSettings(next);
    setLlmSettings(saved);
    setStorageVersion((v) => v + 1);
  }, []);

  const handleUpdateImg = useCallback((next: ImageGenEndpointSettings) => {
    const saved = saveImageGenSettings(next);
    setImgSettings(saved);
    setStorageVersion((v) => v + 1);
  }, []);

  const handleImgBackendSwitch = (backend: ImageGenBackendType) => {
    setImgStatus({ type: 'idle', text: '' });
    setImgModels([]);
    const quick = getQuickModelPresetsForBackend(backend)[0];
    const suggested = IMAGE_GEN_BACKEND_PRESETS.find((p) => p.backend === backend)?.suggestedModel;
    const nextSettings: ImageGenEndpointSettings = {
      ...imgSettings,
      backend,
      baseUrl: getDefaultBaseUrlForBackend(backend),
      customEndpointPath: backend === 'custom-rest' ? '/generate' : imgSettings.customEndpointPath || '/generate',
      model:
        quick?.id ||
        suggested ||
        (backend === 'gemini' ? DEFAULT_ONLINE_GEMINI_IMAGE_MODEL : ''),
    };
    handleUpdateImg(nextSettings);
  };

  const handleTestImgEngine = async () => {
    if (imgTesting || imgSettings.backend === 'gemini') return;
    setImgTesting(true);
    setImgStatus({ type: 'idle', text: '' });
    const normalized: ImageGenEndpointSettings = {
      ...imgSettings,
      baseUrl: normalizeImageGenBaseUrl(imgSettings.baseUrl, imgSettings.backend),
    };
    handleUpdateImg(normalized);
    const res = await discoverImageGenModels(normalized);
    setImgTesting(false);
    if (!res.ok) {
      setImgStatus({ type: 'error', text: res.error || 'Unable to connect to image generation endpoint.' });
      return;
    }
    setImgModels(res.models);
    if (res.models[0]?.id && !res.models.some((m) => m.id === normalized.model)) {
      handleUpdateImg({ ...normalized, model: res.models[0].id });
    }
    const text =
      res.models.length > 0
        ? `${res.models.length} model${res.models.length === 1 ? '' : 's'} discovered`
        : 'Endpoint reachable';
    setImgStatus({ type: 'ok', text });
    onNotify?.(`Image engine updated (${text})`);
  };

  const handleSelectImageGenUiMode = (mode: ImageGenUiMode) => {
    setImageGenUiMode(mode);
    if (typeof window !== 'undefined' && window.localStorage) {
      writeImageGenUiMode(window.localStorage, mode);
    }
    setStorageVersion((v) => v + 1);
    onNotify?.(
      mode === 'simple'
        ? 'AI Image Gen set to Prompt-Only mode.'
        : 'AI Image Gen set to Advanced controls mode.'
    );
  };

  const presetDraftPreview = useMemo(() => {
    return previewPresetFilename(
      {
        outputFormat: presetDraft.outputFormat,
        quality: presetDraft.quality,
        namingTemplate: presetDraft.namingTemplate || '{name}',
        preserveSubfolders: presetDraft.preserveSubfolders,
        resize: {
          mode: presetDraft.resizeMode,
          width: presetDraft.width,
          height: presetDraft.height,
          maxEdge: presetDraft.maxEdge,
          percent: presetDraft.percent,
          lockAspect: presetDraft.lockAspect,
          fit: presetDraft.fit,
        },
      },
      'shoot/DSC_0412.JPG'
    );
  }, [presetDraft]);

  const handleApplyExportPreset = (preset: BatchExportPreset) => {
    const isSame = activeExportPreset?.id === preset.id;
    const next = setActiveExportPresetId(isSame ? null : preset.id);
    setActiveExportPreset(next);
    setStorageVersion((v) => v + 1);
    onNotify?.(
      next
        ? `Export preset "${next.name}" applied across studios.`
        : 'Cleared active batch export preset.'
    );
  };

  const handleSaveExportDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = presetDraft.name.trim();
    if (!cleanName) {
      setPresetError('Enter a preset name before saving.');
      return;
    }
    const cleanTemplate = presetDraft.namingTemplate.trim();
    if (!cleanTemplate) {
      setPresetError('Enter a naming template (for example: {index3}_{name}).');
      return;
    }
    const { saved } = upsertBatchExportPreset(
      {
        id: presetDraft.id,
        name: cleanName,
        outputFormat: presetDraft.outputFormat,
        quality: presetDraft.quality,
        archiveFormat: 'zip',
        resize: {
          mode: presetDraft.resizeMode,
          width: presetDraft.width,
          height: presetDraft.height,
          maxEdge: presetDraft.maxEdge,
          percent: presetDraft.percent,
          lockAspect: presetDraft.lockAspect,
          fit: presetDraft.fit,
        },
        namingTemplate: cleanTemplate,
        preserveSubfolders: presetDraft.preserveSubfolders,
      },
      true
    );
    setIsEditingPreset(false);
    setPresetError(null);
    setStorageVersion((v) => v + 1);
    onNotify?.(`Saved & applied export preset "${saved.name}".`);
  };

  const handleSelectiveReset = (scope: ResetSettingsScope) => {
    if (typeof window === 'undefined' || !window.localStorage) return;
    resetSettingsScope(window.localStorage, scope);
    if (scope === 'theme' || scope === 'all') {
      onChangeThemeConfig({ ...DEFAULT_STUDIO_THEME_CONFIG });
    }
    if (scope === 'ai' || scope === 'all') {
      setLlmSettings({ ...DEFAULT_CUSTOM_LLM_SETTINGS });
      setImgModels([]);
      setImgStatus({ type: 'idle', text: '' });
    }
    if (scope === 'workspace' || scope === 'all') {
      setImageGenUiMode('simple');
      if (isSidebarCollapsed) onToggleSidebarCollapsed();
      if (!showCapturePreviews) onToggleCapturePreviews();
      onRelayUrlChange('');
      if (scope === 'all') {
        onInstagramSessionChange('');
        onInstagramMaxPostsChange(60);
      }
    }
    setConfirmResetAll(false);
    setStorageVersion((v) => v + 1);
    const messages: Record<ResetSettingsScope, string> = {
      theme: 'Restored Obsidian Atelier default theme.',
      ai: 'Reset AI Assistant & Image Generation endpoints to defaults.',
      presets: 'Restored built-in Batch Export Presets.',
      workspace: 'Restored default workspace layout and Capture preferences.',
      history: 'Cleared saved AI Image Gen prompt history.',
      downloads: 'Cleared saved paused download checkpoints.',
      all: 'Restored all FrameVault settings and preferences to defaults.',
    };
    onNotify?.(messages[scope]);
  };

  const activeImgTab = getImageGenStudioTabForBackend(imgSettings.backend);
  const quickImgModels = getQuickModelPresetsForBackend(imgSettings.backend);
  const resolvedComfyPipe: ComfyPipelinePreset =
    imgSettings.comfyPipeline && imgSettings.comfyPipeline !== 'auto'
      ? imgSettings.comfyPipeline
      : detectComfyPipelineFromModel(imgSettings.model);

  return (
    <div className="space-y-6" data-testid="settings-studio-root">
      {/* Page Header & Search/Filter Toolbar */}
      <section className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#111113] dark:text-[#F4F4F6] tracking-tight">
                Settings &amp; Configuration
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-[#A1A1AA] max-w-2xl">
              All FrameVault visual themes, local and online AI backends, batch export presets, capture preferences, and storage controls in one unified workspace.
            </p>
          </div>

          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-[#8E909C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter settings (theme, Ollama, WebP...)"
              aria-label="Filter settings"
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6] placeholder:text-[#8E909C] focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear settings filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#8E909C] hover:text-[#111113] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Category Segmented Navigation */}
        <div
          role="tablist"
          aria-label="Settings Categories"
          className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sectionFilter === 'all'}
            onClick={() => setSectionFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sectionFilter === 'all'
                ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
            }`}
          >
            All Settings
          </button>
          {SETTINGS_SECTIONS.map((sec) => {
            const active = sectionFilter === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSectionFilter(sec.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                }`}
              >
                {sec.title}
              </button>
            );
          })}
        </div>
      </section>

      {visibleSections.length === 0 && (
        <section className="fv-surface rounded-2xl p-8 text-center space-y-2">
          <p className="font-display text-sm font-bold text-[#111113] dark:text-[#F4F4F6]">
            No settings matched &ldquo;{searchQuery}&rdquo;
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Clear your search filter or switch back to All Settings to inspect every configuration option.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSectionFilter('all');
            }}
            className="mt-2 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            Show All Settings
          </button>
        </section>
      )}

      {/* SECTION 1: APPEARANCE & THEMES */}
      {visibleSectionIds.has('appearance') && (
        <section
          id="settings-section-appearance"
          aria-labelledby="settings-heading-appearance"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-appearance"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  Appearance &amp; Themes
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Active: {effectiveTheme.preset.name} / {effectiveTheme.accent.name} / {effectiveTheme.fontPairing.name}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleLightDark}
                className="h-8 px-3 rounded-lg border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {effectiveTheme.mode === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5" />
                    <span>Switch to Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" />
                    <span>Switch to Dark</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => handleSelectiveReset('theme')}
                className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Appearance</span>
              </button>
            </div>
          </div>

          {/* 6 Studio Presets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#111113] dark:text-zinc-200">
                Studio Presets
              </span>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                {effectiveTheme.mode === 'dark' ? 'Darkroom' : 'Daylight'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {STUDIO_THEME_PRESETS.map((preset) => {
                const active = themeConfig.themeId === preset.id;
                const sw = PRESET_SWATCH_CLASSES[preset.id];
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const next = { ...themeConfig, themeId: preset.id };
                      onChangeThemeConfig(next);
                      onNotify?.(`Applied "${preset.name}" studio theme.`);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-blue-600 bg-blue-600/[0.08]'
                        : 'border-[var(--fv-border)] bg-[#F6F6F4]/70 dark:bg-[#09090B]/55 hover:border-blue-500/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div
                        className={`flex items-center gap-1 p-1 rounded-md border border-black/15 dark:border-white/15 ${sw.canvasBg}`}
                        aria-hidden="true"
                      >
                        <span className={`w-3.5 h-3.5 rounded-sm ${sw.cardBg}`} />
                        <span className={`w-3.5 h-3.5 rounded-sm ${sw.accentBg}`} />
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        <span>{preset.mode === 'dark' ? 'Dark' : 'Light'}</span>
                        {active && <Check className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                      </div>
                    </div>
                    <div className="font-display text-xs font-bold text-[#111113] dark:text-[#F4F4F6]">
                      {preset.name}
                    </div>
                    <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {preset.tagline}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent, Typography, Corners, Density */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-[var(--fv-border)]">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#111113] dark:text-zinc-200">
                  Accent Color
                </span>
                <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                  {themeConfig.accentId === 'preset'
                    ? `${effectiveTheme.accent.name} (Auto)`
                    : effectiveTheme.accent.name}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={themeConfig.accentId === 'preset'}
                  onClick={() => onChangeThemeConfig({ ...themeConfig, accentId: 'preset' })}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    themeConfig.accentId === 'preset'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                  }`}
                >
                  Auto
                </button>
                {STUDIO_ACCENT_OPTIONS.map((opt) => {
                  const active = themeConfig.accentId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-label={`Accent color ${opt.name}`}
                      aria-pressed={active}
                      onClick={() => onChangeThemeConfig({ ...themeConfig, accentId: opt.id })}
                      className={`h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-600/12 text-[#111113] dark:text-white'
                          : 'border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-3 h-3 rounded-full shrink-0 ${ACCENT_SWATCH_CLASSES[opt.id]}`}
                      />
                      <span>{opt.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#111113] dark:text-zinc-200">
                    Typography Pairing
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                    {effectiveTheme.fontPairing.subtitle}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                  {(
                    [
                      { id: 'preset', label: 'Auto' },
                      ...STUDIO_FONT_PAIRINGS.map((f) => ({
                        id: f.id,
                        label:
                          f.id === 'atelier-sans'
                            ? 'Atelier'
                            : f.id === 'editorial-serif'
                              ? 'Serif'
                              : 'Swiss',
                      })),
                    ] as { id: StudioFontPairingId; label: string }[]
                  ).map((item) => {
                    const active = themeConfig.fontId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeThemeConfig({ ...themeConfig, fontId: item.id })}
                        className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#111113] dark:text-zinc-200">
                    Corners
                  </span>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                    {(
                      [
                        { id: 'sharp', label: 'Sharp' },
                        { id: 'balanced', label: 'Std' },
                        { id: 'editorial', label: 'Soft' },
                      ] as { id: StudioRadiusStyle; label: string }[]
                    ).map((opt) => {
                      const active = themeConfig.radius === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChangeThemeConfig({ ...themeConfig, radius: opt.id })}
                          className={`py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-[#111113] dark:text-zinc-200">
                    Spacing Density
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                    {(
                      [
                        { id: 'studio', label: 'Studio' },
                        { id: 'compact', label: 'Compact' },
                      ] as { id: StudioDensityStyle; label: string }[]
                    ).map((opt) => {
                      const active = themeConfig.density === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChangeThemeConfig({ ...themeConfig, density: opt.id })}
                          className={`py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                              : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 2: AI ENGINES & VISION BACKENDS */}
      {visibleSectionIds.has('ai-engines') && (
        <section
          id="settings-section-ai-engines"
          aria-labelledby="settings-heading-ai-engines"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-ai-engines"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  AI Engines &amp; Vision Backends
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Configure your chat &amp; vision assistant provider alongside image synthesis endpoints (Online Gemini, ComfyUI, SD WebUI, or REST).
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectiveReset('ai')}
              className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset AI Engines</span>
            </button>
          </div>

          {/* 2A. Assistant & Vision LLM Engine */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#111113] dark:text-zinc-200">
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>AI Assistant &amp; Prompt Architect LLM</span>
            </div>
            <LlmProviderPanel
              settings={llmSettings}
              onChange={handleUpdateLlm}
              onNotify={onNotify}
            />
          </div>

          {/* 2B. AI Image Generation Endpoint */}
          <div className="pt-5 border-t border-[var(--fv-border)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111113] dark:text-zinc-200">
                <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>AI Image Generation Backend</span>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('generate')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline self-start sm:self-auto cursor-pointer"
              >
                Open AI Image Gen Studio
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Settings Image Generation Backend Tabs"
              className="flex flex-wrap sm:flex-nowrap gap-1 p-1 rounded-xl bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)]"
            >
              {IMAGE_GEN_STUDIO_TABS.map((tab) => {
                const active = activeImgTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() =>
                      handleImgBackendSwitch(resolveBackendForStudioTab(tab.id, imgSettings.backend))
                    }
                    className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeImgTab === 'gemini-rest' && (
              <div
                role="radiogroup"
                aria-label="Settings Gemini or Custom REST Protocol"
                className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] max-w-md"
              >
                {GEMINI_REST_SUB_PROTOCOLS.map((proto) => {
                  const selected = imgSettings.backend === proto.backend;
                  return (
                    <button
                      key={proto.backend}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleImgBackendSwitch(proto.backend)}
                      className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        selected
                          ? 'bg-[#111113] text-white dark:bg-blue-600'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-[#111113] dark:hover:text-white'
                      }`}
                    >
                      {proto.shortLabel}
                    </button>
                  );
                })}
              </div>
            )}

            {imgSettings.backend === 'gemini' ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
                <div className="md:col-span-6 space-y-1.5">
                  <label
                    htmlFor="settings-gemini-image-model"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    Online Gemini Image Model
                  </label>
                  <select
                    id="settings-gemini-image-model"
                    value={
                      ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === imgSettings.model)
                        ? imgSettings.model
                        : DEFAULT_ONLINE_GEMINI_IMAGE_MODEL
                    }
                    onChange={(e) => handleUpdateImg({ ...imgSettings, model: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {ONLINE_GEMINI_IMAGE_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3 space-y-1.5">
                  <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Output Scale
                  </span>
                  <div className="grid grid-cols-3 gap-1 h-9 p-1 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                    {(['1K', '2K', '4K'] as GeminiImageSize[]).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => handleUpdateImg({ ...imgSettings, geminiImageSize: sz })}
                        className={`rounded-md text-xs font-mono font-semibold cursor-pointer ${
                          (imgSettings.geminiImageSize || '1K') === sz
                            ? 'bg-white dark:bg-[#27272F] text-blue-600 dark:text-blue-300 shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-12">
                  <div className="px-3.5 py-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-2">
                    <Cloud className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>
                      {imgOnlineConfigured === false
                        ? 'Online Gemini Image requires a billing-enabled GEMINI_API_KEY in Settings > Secrets.'
                        : 'Online Gemini Cloud image synthesis ready — no local GPU required.'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className={imgSettings.backend === 'custom-rest' ? 'md:col-span-4' : 'md:col-span-5'}>
                    <label
                      htmlFor="settings-img-base-url"
                      className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      API Base URL
                    </label>
                    <input
                      id="settings-img-base-url"
                      type="url"
                      value={imgSettings.baseUrl}
                      onChange={(e) => {
                        setImgStatus({ type: 'idle', text: '' });
                        handleUpdateImg({ ...imgSettings, baseUrl: e.target.value });
                      }}
                      placeholder={getDefaultBaseUrlForBackend(imgSettings.backend)}
                      className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {imgSettings.backend === 'custom-rest' && (
                    <div className="md:col-span-2">
                      <label
                        htmlFor="settings-img-custom-path"
                        className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
                      >
                        Path
                      </label>
                      <input
                        id="settings-img-custom-path"
                        type="text"
                        value={imgSettings.customEndpointPath}
                        onChange={(e) =>
                          handleUpdateImg({ ...imgSettings, customEndpointPath: e.target.value })
                        }
                        placeholder="/generate"
                        className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  )}

                  <div className={imgSettings.backend === 'custom-rest' ? 'md:col-span-3' : 'md:col-span-4'}>
                    <label
                      htmlFor="settings-img-model"
                      className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1"
                    >
                      Model / Checkpoint
                    </label>
                    {imgModels.length > 0 ? (
                      <select
                        id="settings-img-model"
                        value={
                          imgModels.some((m) => m.id === imgSettings.model) ? imgSettings.model : ''
                        }
                        onChange={(e) => {
                          if (e.target.value) handleUpdateImg({ ...imgSettings, model: e.target.value });
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        {imgModels.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id="settings-img-model"
                        type="text"
                        value={imgSettings.model}
                        onChange={(e) => handleUpdateImg({ ...imgSettings, model: e.target.value })}
                        placeholder="qwen-image-2.1-turbo or checkpoint"
                        className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    )}
                  </div>

                  <div className="md:col-span-3 flex items-end gap-2">
                    <select
                      aria-label="Image generation connection routing"
                      value={imgSettings.transport}
                      onChange={(e) =>
                        handleUpdateImg({
                          ...imgSettings,
                          transport: e.target.value as ImageGenTransportMode,
                        })
                      }
                      className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-xs text-[#111113] dark:text-[#F4F4F6]"
                    >
                      <option value="auto">Auto</option>
                      <option value="browser-direct">Direct</option>
                      <option value="server-proxy">Proxy</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleTestImgEngine()}
                      disabled={imgTesting}
                      className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {imgTesting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>Connect</span>
                    </button>
                  </div>
                </div>

                {quickImgModels.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-zinc-500 dark:text-zinc-400">Quick models:</span>
                    {quickImgModels.map((preset) => {
                      const active = imgSettings.model.toLowerCase() === preset.id.toLowerCase();
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleUpdateImg({ ...imgSettings, model: preset.id })}
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-medium cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-300 hover:border-blue-500/40'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {imgSettings.backend === 'comfyui' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--fv-border)] text-xs">
                    <span className="text-zinc-600 dark:text-zinc-300">
                      ComfyUI Pipeline: <strong className="font-mono">{resolvedComfyPipe}</strong>
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {COMFY_PIPELINE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleUpdateImg({ ...imgSettings, comfyPipeline: opt.id })}
                          className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                            (imgSettings.comfyPipeline || 'auto') === opt.id
                              ? 'bg-[#111113] dark:bg-blue-600 text-white'
                              : 'bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-600 dark:text-zinc-400 border border-[var(--fv-border)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {imgStatus.type !== 'idle' && (
                  <div
                    className={`flex items-center gap-1.5 text-xs ${
                      imgStatus.type === 'ok'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {imgStatus.type === 'ok' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{imgStatus.text}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 3: BATCH EXPORT PRESETS */}
      {visibleSectionIds.has('export-presets') && (
        <section
          id="settings-section-export-presets"
          aria-labelledby="settings-heading-export-presets"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-export-presets"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  Batch Export Presets
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Active presets automatically sync output format, encoding quality, resize dimensions, and file naming templates across studios.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isEditingPreset && (
                <button
                  type="button"
                  onClick={() => {
                    setPresetError(null);
                    setPresetDraft(emptyExportDraft());
                    setIsEditingPreset(true);
                  }}
                  className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Export Preset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSelectiveReset('presets')}
                className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Defaults</span>
              </button>
            </div>
          </div>

          {isEditingPreset ? (
            <form onSubmit={handleSaveExportDraft} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="settings-preset-name"
                    className="block font-semibold text-[#111113] dark:text-zinc-200 mb-1"
                  >
                    Preset Name
                  </label>
                  <input
                    id="settings-preset-name"
                    type="text"
                    value={presetDraft.name}
                    onChange={(e) => setPresetDraft((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Client Proof WebP 2K"
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="settings-preset-format"
                    className="block font-semibold text-[#111113] dark:text-zinc-200 mb-1"
                  >
                    Output Format
                  </label>
                  <select
                    id="settings-preset-format"
                    value={presetDraft.outputFormat}
                    onChange={(e) =>
                      setPresetDraft((p) => ({
                        ...p,
                        outputFormat: e.target.value as OutputFormat,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="keep">Keep Original</option>
                    <option value="webp">WebP</option>
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG (Lossless)</option>
                  </select>
                </div>
              </div>

              {presetDraft.outputFormat !== 'png' && (
                <div className="space-y-1.5 max-w-md">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#111113] dark:text-zinc-200">
                      Encoding Quality
                    </span>
                    <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                      {presetDraft.quality}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Export preset quality"
                    min={50}
                    max={100}
                    value={presetDraft.quality}
                    onChange={(e) =>
                      setPresetDraft((p) => ({ ...p, quality: Number(e.target.value) }))
                    }
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[var(--fv-border)]">
                <div className="space-y-2.5">
                  <div className="font-semibold text-[#111113] dark:text-zinc-200">
                    Resize Mode
                  </div>
                  <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)]">
                    {(
                      [
                        { id: 'original', label: 'Original' },
                        { id: 'maxEdge', label: 'Max Edge' },
                        { id: 'exact', label: 'Exact W×H' },
                        { id: 'percent', label: 'Scale %' },
                      ] as { id: ResizeMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPresetDraft((p) => ({ ...p, resizeMode: m.id }))}
                        className={`py-1.5 px-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          presetDraft.resizeMode === m.id
                            ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {presetDraft.resizeMode === 'maxEdge' && (
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="settings-preset-maxedge" className="text-zinc-600 dark:text-zinc-400">
                        Longest Side (px)
                      </label>
                      <input
                        id="settings-preset-maxedge"
                        type="number"
                        min={32}
                        max={12000}
                        value={presetDraft.maxEdge}
                        onChange={(e) =>
                          setPresetDraft((p) => ({
                            ...p,
                            maxEdge: Math.max(32, Number(e.target.value) || 32),
                          }))
                        }
                        className="w-28 h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-right"
                      />
                    </div>
                  )}

                  {presetDraft.resizeMode === 'exact' && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        aria-label="Exact width pixels"
                        min={1}
                        max={12000}
                        value={presetDraft.width}
                        onChange={(e) =>
                          setPresetDraft((p) => ({ ...p, width: Math.max(1, Number(e.target.value) || 1) }))
                        }
                        className="h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono"
                      />
                      <input
                        type="number"
                        aria-label="Exact height pixels"
                        min={1}
                        max={12000}
                        value={presetDraft.height}
                        onChange={(e) =>
                          setPresetDraft((p) => ({ ...p, height: Math.max(1, Number(e.target.value) || 1) }))
                        }
                        className="h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono"
                      />
                    </div>
                  )}

                  {presetDraft.resizeMode === 'percent' && (
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="settings-preset-percent" className="text-zinc-600 dark:text-zinc-400">
                        Scale Percentage
                      </label>
                      <input
                        id="settings-preset-percent"
                        type="number"
                        min={10}
                        max={400}
                        value={presetDraft.percent}
                        onChange={(e) =>
                          setPresetDraft((p) => ({
                            ...p,
                            percent: Math.max(10, Math.min(400, Number(e.target.value) || 100)),
                          }))
                        }
                        className="w-28 h-8 px-2.5 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-right"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="settings-preset-naming"
                    className="block font-semibold text-[#111113] dark:text-zinc-200"
                  >
                    Naming Template
                  </label>
                  <input
                    id="settings-preset-naming"
                    type="text"
                    value={presetDraft.namingTemplate}
                    onChange={(e) =>
                      setPresetDraft((p) => ({ ...p, namingTemplate: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs"
                  />
                  <div className="flex flex-wrap gap-1">
                    {NAMING_TEMPLATE_TOKENS.map((t) => (
                      <button
                        key={t.token}
                        type="button"
                        onClick={() =>
                          setPresetDraft((prev) => ({
                            ...prev,
                            namingTemplate: prev.namingTemplate
                              ? `${prev.namingTemplate}${prev.namingTemplate.endsWith('_') ? '' : '_'}${t.token}`
                              : t.token,
                          }))
                        }
                        className="px-2 py-0.5 rounded border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] font-mono text-[10px] text-zinc-600 dark:text-zinc-300 cursor-pointer"
                      >
                        +{t.label}
                      </button>
                    ))}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                    Preview: <span className="text-blue-600 dark:text-blue-400">{presetDraftPreview}</span>
                  </div>
                  <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={presetDraft.preserveSubfolders}
                      onChange={(e) =>
                        setPresetDraft((p) => ({ ...p, preserveSubfolders: e.target.checked }))
                      }
                      className="rounded accent-blue-600"
                    />
                    <span>Preserve folder hierarchy inside exports</span>
                  </label>
                </div>
              </div>

              {presetError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{presetError}</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingPreset(false);
                    setPresetError(null);
                  }}
                  className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-8 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Save &amp; Apply Preset
                </button>
              </div>
            </form>
          ) : (
            <div className="divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-xl overflow-hidden">
              {exportPresets.map((preset) => {
                const isActive = activeExportPreset?.id === preset.id;
                const sampleOut = previewPresetFilename(preset);
                return (
                  <div
                    key={preset.id}
                    className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                      isActive ? 'bg-blue-600/[0.06]' : 'bg-transparent'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-display font-bold text-[#111113] dark:text-[#F4F4F6] truncate">
                          {preset.name}
                        </span>
                        {isActive && (
                          <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                            · Active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-600 dark:text-zinc-400">
                        {formatPresetSummary(preset)} · {sampleOut}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApplyExportPreset(preset)}
                        className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          isActive
                            ? 'bg-blue-600 text-white'
                            : 'border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-[#111113] dark:text-zinc-200 hover:border-blue-500/40'
                        }`}
                      >
                        {isActive && <Check className="w-3.5 h-3.5" />}
                        <span>{isActive ? 'Applied' : 'Apply'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPresetError(null);
                          setPresetDraft(emptyExportDraft(preset));
                          setIsEditingPreset(true);
                        }}
                        aria-label={`Edit preset ${preset.name}`}
                        className="w-8 h-8 rounded-lg border border-[var(--fv-border)] flex items-center justify-center text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {exportPresets.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            deleteBatchExportPreset(preset.id);
                            setStorageVersion((v) => v + 1);
                            onNotify?.(`Removed export preset "${preset.name}".`);
                          }}
                          aria-label={`Delete preset ${preset.name}`}
                          className="w-8 h-8 rounded-lg border border-[var(--fv-border)] flex items-center justify-center text-zinc-500 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SECTION 4: WORKSPACE & CAPTURE DEFAULTS */}
      {visibleSectionIds.has('workspace-capture') && (
        <section
          id="settings-section-workspace-capture"
          aria-labelledby="settings-heading-workspace-capture"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-workspace-capture"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  Workspace &amp; Capture Defaults
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Behavior defaults across Navigation, Capture Studio bandwidth mode, AI Image Gen layout, CORS relays, and Instagram crawling.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectiveReset('workspace')}
              className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:text-[#111113] dark:hover:text-white inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Workspace Defaults</span>
            </button>
          </div>

          {/* Toggle Rows */}
          <div className="divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-xl">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  Capture Grid Thumbnail Previews
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Turn off for Data Saver mode — FrameVault still scrapes URLs and exports lossless .ZIPs without loading grid thumbnails.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showCapturePreviews}
                onClick={() => {
                  onToggleCapturePreviews();
                  setStorageVersion((v) => v + 1);
                }}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  showCapturePreviews
                    ? 'bg-blue-600 text-white'
                    : 'border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {showCapturePreviews ? 'Previews On' : 'Data Saver (Off)'}
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  Sidebar Navigation Width
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Expand full studio labels or collapse into a slim icon rail on desktop screens.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={!isSidebarCollapsed}
                onClick={() => {
                  onToggleSidebarCollapsed();
                  setStorageVersion((v) => v + 1);
                }}
                className="h-8 px-3.5 rounded-lg border border-[var(--fv-border)] bg-[#F6F6F4] dark:bg-[#09090B] text-xs font-semibold text-[#111113] dark:text-zinc-200 hover:border-blue-500/40 shrink-0 cursor-pointer"
              >
                {isSidebarCollapsed ? 'Compact Icon Rail' : 'Expanded Rail'}
              </button>
            </div>

            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                  AI Image Gen Interface Mode
                </div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Prompt Only keeps a streamlined box with automatic per-model tuning; Advanced reveals Steps, CFG, Samplers, and Seed controls.
                </p>
              </div>
              <div
                role="radiogroup"
                aria-label="Default AI Image Gen interface complexity"
                className="inline-flex p-1 rounded-lg bg-[#EEEEEC] dark:bg-[#09090B] border border-[var(--fv-border)] shrink-0"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={imageGenUiMode === 'simple'}
                  onClick={() => handleSelectImageGenUiMode('simple')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    imageGenUiMode === 'simple'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Prompt Only
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={imageGenUiMode === 'pro'}
                  onClick={() => handleSelectImageGenUiMode('pro')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    imageGenUiMode === 'pro'
                      ? 'bg-white dark:bg-[#27272F] text-[#111113] dark:text-white shadow-xs'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Advanced
                </button>
              </div>
            </div>
          </div>

          {/* Capture Relay & Instagram Defaults */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-2">
            <div className="md:col-span-5 space-y-1.5">
              <label
                htmlFor="settings-capture-relay-url"
                className="block text-xs font-semibold text-[#111113] dark:text-zinc-200"
              >
                Default Capture Relay / Proxy URL
              </label>
              <input
                id="settings-capture-relay-url"
                type="url"
                value={relayUrl}
                onChange={(e) => {
                  onRelayUrlChange(e.target.value);
                  setStorageVersion((v) => v + 1);
                }}
                placeholder="Optional Cloudflare / proxy URL for protected CDNs"
                className="w-full h-9 px-3 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="md:col-span-4 space-y-1.5">
              <label
                htmlFor="settings-ig-session"
                className="block text-xs font-semibold text-[#111113] dark:text-zinc-200"
              >
                Instagram sessionid (Session Memory Only)
              </label>
              <div className="relative">
                <input
                  id="settings-ig-session"
                  type={showIgCookie ? 'text' : 'password'}
                  value={instagramSession}
                  onChange={(e) => onInstagramSessionChange(e.target.value)}
                  placeholder="Optional browser sessionid cookie"
                  autoComplete="off"
                  className="w-full h-9 pl-3 pr-9 rounded-lg bg-[#F6F6F4] dark:bg-[#09090B] border border-[var(--fv-border)] font-mono text-xs text-[#111113] dark:text-[#F4F4F6] focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowIgCookie((s) => !s)}
                  aria-label={showIgCookie ? 'Hide Instagram session cookie' : 'Show Instagram session cookie'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-[#111113] dark:hover:text-white cursor-pointer"
                >
                  {showIgCookie ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="settings-ig-maxposts"
                  className="font-semibold text-[#111113] dark:text-zinc-200"
                >
                  Instagram Max Posts
                </label>
                <span className="font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                  {instagramMaxPosts}
                </span>
              </div>
              <input
                id="settings-ig-maxposts"
                type="range"
                min={12}
                max={300}
                step={12}
                value={instagramMaxPosts}
                onChange={(e) => onInstagramMaxPostsChange(Number(e.target.value))}
                className="w-full h-9 accent-blue-600 cursor-pointer"
              />
            </div>
          </div>
        </section>
      )}

      {/* SECTION 5: STORAGE & MAINTENANCE */}
      {visibleSectionIds.has('storage-reset') && (
        <section
          id="settings-section-storage-reset"
          aria-labelledby="settings-heading-storage-reset"
          className="fv-surface rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--fv-border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h2
                  id="settings-heading-storage-reset"
                  className="font-display text-base sm:text-lg font-bold text-[#111113] dark:text-[#F4F4F6]"
                >
                  Storage &amp; Maintenance
                </h2>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Inspect saved browser preferences, clear cached prompt history or paused downloads, or package a full codebase backup.
              </p>
            </div>

            <button
              type="button"
              onClick={onExportProjectZip}
              disabled={isExportingZip}
              className="h-8 px-3.5 rounded-lg bg-[#111113] hover:bg-[#27272B] dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExportingZip ? 'Packaging .ZIP...' : 'Export Full Project (.ZIP)'}</span>
            </button>
          </div>

          <div className="divide-y divide-[var(--fv-border)] border border-[var(--fv-border)] rounded-xl overflow-hidden">
            {storageSummary.map((item) => {
              const resetTarget: ResetSettingsScope | null =
                item.scope === 'theme'
                  ? 'theme'
                  : item.scope === 'ai-llm' || item.scope === 'ai-image'
                    ? 'ai'
                    : item.scope === 'presets'
                      ? 'presets'
                      : item.scope === 'workspace'
                        ? 'workspace'
                        : item.scope === 'history'
                          ? 'history'
                          : item.scope === 'downloads'
                            ? 'downloads'
                            : null;
              return (
                <div
                  key={item.scope}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#111113] dark:text-[#F4F4F6]">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                      {item.detail}
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400">
                      {item.bytes > 0 ? `${item.bytes} B` : '0 B'}
                    </span>
                    {resetTarget && (
                      <button
                        type="button"
                        disabled={!item.hasCustomValue}
                        onClick={() => handleSelectiveReset(resetTarget)}
                        className="h-7 px-2.5 rounded-lg border border-[var(--fv-border)] text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              SMB credentials and Instagram cookies stay in volatile memory only and are never saved to browser storage.
            </p>
            {confirmResetAll ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmResetAll(false)}
                  className="h-8 px-3 rounded-lg border border-[var(--fv-border)] text-xs font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectiveReset('all')}
                  className="h-8 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Reset All Settings
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmResetAll(true)}
                className="h-8 px-3.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
              >
                Reset All Settings to Default
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
