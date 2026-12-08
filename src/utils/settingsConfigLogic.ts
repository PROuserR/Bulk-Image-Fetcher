/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DEFAULT_STUDIO_THEME_CONFIG,
  STUDIO_THEME_STORAGE_KEY,
  writeStudioThemeConfig,
} from './studioThemes';
import {
  CUSTOM_LLM_STORAGE_KEY,
  DEFAULT_CUSTOM_LLM_SETTINGS,
  saveCustomLlmSettings,
} from './customLlmConfig';
import {
  DEFAULT_IMAGE_GEN_SETTINGS,
  LOCAL_IMAGE_GEN_STORAGE_KEY,
  saveImageGenSettings,
} from './localImageGenConfig';
import {
  ACTIVE_EXPORT_PRESET_STORAGE_KEY,
  BATCH_EXPORT_PRESETS_EVENT,
  BATCH_EXPORT_PRESETS_STORAGE_KEY,
  DEFAULT_EXPORT_PRESETS,
  BatchExportPresetsEventDetail,
} from './batchExportPresets';
import {
  IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY,
  IMAGE_GEN_UI_MODE_STORAGE_KEY,
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  writeImageGenUiMode,
  writeSidebarCollapsedPreference,
} from './imageGenUxLogic';
import {
  CAPTURE_SHOW_PREVIEWS_STORAGE_KEY,
  PAUSED_ARCHIVE_STORAGE_KEY,
  PAUSED_DIRECT_STORAGE_KEY,
  clearPausedArchiveStorage,
  clearPausedDirectSaveStorage,
  writeCaptureShowPreviewsPreference,
} from './workspaceTransferHelpers';

export type SettingsSectionId =
  | 'appearance'
  | 'ai-engines'
  | 'export-presets'
  | 'workspace-capture'
  | 'storage-reset';

export type SettingsFilterTab = 'all' | SettingsSectionId;

export const CAPTURE_RELAY_URL_STORAGE_KEY = 'fv_capture_relay_url_v1';

export interface SettingsSectionMeta {
  id: SettingsSectionId;
  title: string;
  subtitle: string;
  keywords: string[];
}

export const SETTINGS_SECTIONS: ReadonlyArray<SettingsSectionMeta> = [
  {
    id: 'appearance',
    title: 'Appearance & Themes',
    subtitle: 'Studio presets, light/dark mode, accent colors, typography, corners & density',
    keywords: [
      'theme',
      'themes',
      'dark',
      'light',
      'accent',
      'color',
      'font',
      'typography',
      'serif',
      'radius',
      'corners',
      'density',
      'spacing',
      'obsidian',
      'monograph',
    ],
  },
  {
    id: 'ai-engines',
    title: 'AI Engines & Vision',
    subtitle: 'Online Gemini, Ollama, OpenAI-compatible LLMs, ComfyUI & SD WebUI endpoints',
    keywords: [
      'ai',
      'llm',
      'gemini',
      'gemma',
      'ollama',
      'openai',
      'comfy',
      'comfyui',
      'webui',
      'a1111',
      'forge',
      'checkpoint',
      'model',
      'endpoint',
      'api',
      'qwen',
      'flux',
      'vision',
      'system prompt',
    ],
  },
  {
    id: 'export-presets',
    title: 'Batch Export Presets',
    subtitle: 'Output formats, resize rules, naming tokens & active studio export defaults',
    keywords: [
      'export',
      'preset',
      'presets',
      'webp',
      'jpeg',
      'png',
      'quality',
      'resize',
      'naming',
      'template',
      'zip',
      'folder',
      'subfolders',
    ],
  },
  {
    id: 'workspace-capture',
    title: 'Workspace & Capture Defaults',
    subtitle: 'Sidebar rail layout, Capture Data Saver previews, AI Gen UI mode, CORS relay & Instagram',
    keywords: [
      'sidebar',
      'collapse',
      'rail',
      'preview',
      'previews',
      'data saver',
      'bandwidth',
      'prompt only',
      'advanced',
      'relay',
      'proxy',
      'cors',
      'instagram',
      'cookie',
      'sessionid',
      'max posts',
    ],
  },
  {
    id: 'storage-reset',
    title: 'Storage & Maintenance',
    subtitle: 'Local browser preference footprint, prompt history, paused downloads & resets',
    keywords: [
      'storage',
      'reset',
      'clear',
      'history',
      'cache',
      'backup',
      'zip',
      'archive',
      'downloads',
      'defaults',
    ],
  },
];

export interface StorageLikeFull {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export interface StorageFootprintEntry {
  scope: 'theme' | 'ai-llm' | 'ai-image' | 'presets' | 'workspace' | 'history' | 'downloads';
  label: string;
  detail: string;
  bytes: number;
  hasCustomValue: boolean;
}

export function filterSettingsSections(
  activeFilter: SettingsFilterTab,
  query: string
): SettingsSectionMeta[] {
  const q = query.trim().toLowerCase();
  return SETTINGS_SECTIONS.filter((sec) => {
    if (activeFilter !== 'all' && sec.id !== activeFilter) {
      return false;
    }
    if (!q) return true;
    const hay = `${sec.title} ${sec.subtitle} ${sec.keywords.join(' ')}`.toLowerCase();
    return hay.includes(q);
  });
}

export function readCaptureRelayUrlPreference(
  storage?: Pick<Storage, 'getItem'> | null
): string {
  if (!storage) return '';
  try {
    return (storage.getItem(CAPTURE_RELAY_URL_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function writeCaptureRelayUrlPreference(
  storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined,
  relayUrl: string
): string {
  const clean = relayUrl.trim();
  if (!storage) return clean;
  try {
    if (clean) {
      storage.setItem(CAPTURE_RELAY_URL_STORAGE_KEY, clean);
    } else if (typeof storage.removeItem === 'function') {
      storage.removeItem(CAPTURE_RELAY_URL_STORAGE_KEY);
    } else {
      storage.setItem(CAPTURE_RELAY_URL_STORAGE_KEY, '');
    }
  } catch {
    // ignore quota errors
  }
  return clean;
}

function safeItemLength(
  storage: Pick<Storage, 'getItem'> | null | undefined,
  key: string
): { raw: string | null; bytes: number } {
  if (!storage) return { raw: null, bytes: 0 };
  try {
    const raw = storage.getItem(key);
    return { raw, bytes: raw ? raw.length : 0 };
  } catch {
    return { raw: null, bytes: 0 };
  }
}

export function getStorageFootprintSummary(
  storage?: Pick<Storage, 'getItem'> | null
): StorageFootprintEntry[] {
  const theme = safeItemLength(storage, STUDIO_THEME_STORAGE_KEY);
  const llm = safeItemLength(storage, CUSTOM_LLM_STORAGE_KEY);
  const img = safeItemLength(storage, LOCAL_IMAGE_GEN_STORAGE_KEY);
  const presetsRaw = safeItemLength(storage, BATCH_EXPORT_PRESETS_STORAGE_KEY);
  const activePresetRaw = safeItemLength(storage, ACTIVE_EXPORT_PRESET_STORAGE_KEY);
  const uiModeRaw = safeItemLength(storage, IMAGE_GEN_UI_MODE_STORAGE_KEY);
  const sidebarRaw = safeItemLength(storage, SIDEBAR_COLLAPSED_STORAGE_KEY);
  const previewsRaw = safeItemLength(storage, CAPTURE_SHOW_PREVIEWS_STORAGE_KEY);
  const relayRaw = safeItemLength(storage, CAPTURE_RELAY_URL_STORAGE_KEY);
  const historyRaw = safeItemLength(storage, IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY);
  const directPaused = safeItemLength(storage, PAUSED_DIRECT_STORAGE_KEY);
  const zipPaused = safeItemLength(storage, PAUSED_ARCHIVE_STORAGE_KEY);

  let customPresetCount = 0;
  if (presetsRaw.raw) {
    try {
      const parsed = JSON.parse(presetsRaw.raw);
      if (Array.isArray(parsed)) {
        customPresetCount = parsed.filter((p) => p && !p.isBuiltIn).length;
      }
    } catch {
      customPresetCount = 0;
    }
  }

  let promptCount = 0;
  if (historyRaw.raw) {
    try {
      const parsed = JSON.parse(historyRaw.raw);
      if (Array.isArray(parsed)) promptCount = parsed.length;
    } catch {
      promptCount = 0;
    }
  }

  return [
    {
      scope: 'theme',
      label: 'Look & Feel Theme',
      detail: theme.raw ? 'Custom studio palette, font & density saved' : 'Default (Obsidian Atelier)',
      bytes: theme.bytes,
      hasCustomValue: Boolean(theme.raw),
    },
    {
      scope: 'ai-llm',
      label: 'AI Assistant & Vision Engine',
      detail: llm.raw ? 'Saved provider, model & endpoint settings' : 'Default (Local Gemma 4 E2B)',
      bytes: llm.bytes,
      hasCustomValue: Boolean(llm.raw),
    },
    {
      scope: 'ai-image',
      label: 'Image Generation Backend',
      detail: img.raw ? 'Saved backend URL, model & pipeline preferences' : 'Default (A1111 / Forge)',
      bytes: img.bytes,
      hasCustomValue: Boolean(img.raw),
    },
    {
      scope: 'presets',
      label: 'Batch Export Presets',
      detail:
        customPresetCount > 0 || activePresetRaw.raw
          ? `${customPresetCount} custom preset${customPresetCount === 1 ? '' : 's'}${activePresetRaw.raw ? ' · 1 active' : ''}`
          : 'Built-in studio defaults only',
      bytes: presetsRaw.bytes + activePresetRaw.bytes,
      hasCustomValue: Boolean(presetsRaw.raw || activePresetRaw.raw),
    },
    {
      scope: 'workspace',
      label: 'Workspace & Capture Preferences',
      detail:
        uiModeRaw.raw || sidebarRaw.raw || previewsRaw.raw || relayRaw.raw
          ? 'Custom rail, preview, AI mode, or relay defaults saved'
          : 'Default workspace layout',
      bytes: uiModeRaw.bytes + sidebarRaw.bytes + previewsRaw.bytes + relayRaw.bytes,
      hasCustomValue: Boolean(
        uiModeRaw.raw || sidebarRaw.raw || previewsRaw.raw || relayRaw.raw
      ),
    },
    {
      scope: 'history',
      label: 'AI Image Gen Prompt History',
      detail: promptCount > 0 ? `${promptCount} recent prompt${promptCount === 1 ? '' : 's'} saved` : 'Empty',
      bytes: historyRaw.bytes,
      hasCustomValue: promptCount > 0 || Boolean(historyRaw.raw),
    },
    {
      scope: 'downloads',
      label: 'Paused Download Checkpoints',
      detail:
        directPaused.raw || zipPaused.raw
          ? 'Resumable download checkpoint stored'
          : 'No paused transfers',
      bytes: directPaused.bytes + zipPaused.bytes,
      hasCustomValue: Boolean(directPaused.raw || zipPaused.raw),
    },
  ];
}

export type ResetSettingsScope =
  | 'theme'
  | 'ai'
  | 'presets'
  | 'workspace'
  | 'history'
  | 'downloads'
  | 'all';

export function resetSettingsScope(
  storage: StorageLikeFull | null | undefined,
  scope: ResetSettingsScope
): void {
  if (!storage) return;

  const remove = (key: string) => {
    try {
      if (typeof storage.removeItem === 'function') {
        storage.removeItem(key);
      } else {
        storage.setItem(key, '');
      }
    } catch {
      // ignore storage errors
    }
  };

  if (scope === 'theme' || scope === 'all') {
    writeStudioThemeConfig(storage, DEFAULT_STUDIO_THEME_CONFIG);
  }

  if (scope === 'ai' || scope === 'all') {
    saveCustomLlmSettings({ ...DEFAULT_CUSTOM_LLM_SETTINGS });
    saveImageGenSettings({ ...DEFAULT_IMAGE_GEN_SETTINGS });
  }

  if (scope === 'presets' || scope === 'all') {
    const defaults = DEFAULT_EXPORT_PRESETS.map((p) => ({ ...p, resize: { ...p.resize } }));
    try {
      storage.setItem(BATCH_EXPORT_PRESETS_STORAGE_KEY, JSON.stringify(defaults));
      remove(ACTIVE_EXPORT_PRESET_STORAGE_KEY);
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent<BatchExportPresetsEventDetail>(BATCH_EXPORT_PRESETS_EVENT, {
          detail: { presets: defaults, activePreset: null },
        })
      );
    }
  }

  if (scope === 'workspace' || scope === 'all') {
    writeImageGenUiMode(storage, 'simple');
    writeSidebarCollapsedPreference(storage as unknown as Storage, false);
    writeCaptureShowPreviewsPreference(storage as unknown as Storage, true);
    writeCaptureRelayUrlPreference(
      storage as Pick<Storage, 'setItem' | 'removeItem'>,
      ''
    );
  }

  if (scope === 'history' || scope === 'all') {
    remove(IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY);
  }

  if (scope === 'downloads' || scope === 'all') {
    clearPausedDirectSaveStorage(storage as unknown as Storage);
    clearPausedArchiveStorage(storage as unknown as Storage);
  }
}
