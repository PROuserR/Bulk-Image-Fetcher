/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ImageGenStyleIntensity } from './imageGenStyles';
import type { ImageGenBackendType, ImageGenGenerationMode, ImageGenRequestParams } from './localImageGenConfig';

export type ImageGenUiMode = 'simple' | 'pro';

export const IMAGE_GEN_UI_MODE_STORAGE_KEY = 'fv_image_gen_ui_mode_v2';
export const IMAGE_GEN_UI_MODE_EVENT = 'fv:image-gen-ui-mode-changed';
export const IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY = 'fv_image_gen_prompt_history_v1';
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'fv_sidebar_collapsed_v1';
export const MAX_PROMPT_HISTORY_ENTRIES = 20;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface PromptHistoryEntry {
  id: string;
  prompt: string;
  negativePrompt: string;
  styleIds: string[];
  styleIntensity: ImageGenStyleIntensity;
  seed: number;
  mode: ImageGenGenerationMode;
  backend: ImageGenBackendType;
  createdAt: number;
}

export interface QueuedGenJob {
  id: string;
  label: string;
  createdAt: number;
  reqParams: ImageGenRequestParams;
  rawPrompt: string;
  selectedStyleIds: string[];
  styleIntensity?: ImageGenStyleIntensity;
}

export interface ImageGenQuickRecipe {
  id: string;
  title: string;
  badge: string;
  description: string;
  mode: ImageGenGenerationMode;
  subMode?: 'standard' | 'inpaint' | 'outpaint';
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  styleIds: string[];
}

export const IMAGE_GEN_QUICK_RECIPES: ImageGenQuickRecipe[] = [
  {
    id: 'editorial-portrait',
    title: 'Editorial Portrait',
    badge: 'Text to Image',
    description: 'Studio rim light portrait with shallow lens depth and tactile skin grain.',
    mode: 'txt2img',
    prompt:
      'Editorial portrait in cool twilight studio lighting, crisp silver key light, natural skin texture, medium format 85mm depth of field',
    negativePrompt: 'plastic skin, oversaturated, blurry, extra fingers, watermark',
    width: 1024,
    height: 1280,
    styleIds: [],
  },
  {
    id: 'scene-cleanup-edit',
    title: 'Clean & Relight Photo',
    badge: 'AI Edit',
    description: 'Switch to AI Edit, preserve identity, and rebalance moody gallery light.',
    mode: 'img2img',
    subMode: 'standard',
    prompt:
      'Preserve the main subject and identity cleanly while removing background clutter and balancing crisp golden-hour lighting',
    negativePrompt: 'distorted face, muddy shadows, watermark, text overlay',
    width: 1024,
    height: 1024,
    styleIds: [],
  },
  {
    id: 'cinema-16x9-outpaint',
    title: '16:9 Cinema Extend',
    badge: 'Outpaint',
    description: 'Widen a cropped frame out into a theatrical 16:9 panoramic canvas.',
    mode: 'img2img',
    subMode: 'outpaint',
    prompt:
      'Seamlessly extend the surrounding environment in matching perspective, lens bokeh, and natural tonal continuity',
    negativePrompt: 'visible seam, hard border, mismatched lighting, blurry edges',
    width: 1280,
    height: 720,
    styleIds: [],
  },
];

export interface StudioWorkflowRecipe {
  id: string;
  title: string;
  subtitle: string;
  presetAction: 'sample-portraits' | 'sample-frames' | 'sample-crop';
}

export const PHOTO_EDITOR_RECIPES: StudioWorkflowRecipe[] = [
  {
    id: 'social-45-crop',
    title: 'Portrait & Markup Kit',
    subtitle: 'Load studio portraits ready for typography, rotation, or 4:5 crop.',
    presetAction: 'sample-portraits',
  },
  {
    id: 'clean-retouch',
    title: 'Paint & Stamp Polish',
    subtitle: 'Open sample photography in Brush / Text mode for fast non-destructive markup.',
    presetAction: 'sample-crop',
  },
];

export const GIF_MAKER_RECIPES: StudioWorkflowRecipe[] = [
  {
    id: 'boomerang-loop',
    title: 'Boomerang Motion Loop',
    badgeOrAction: undefined,
    subtitle: 'Load curated high-contrast frames tuned for smooth 12 fps palindrome playback.',
    presetAction: 'sample-frames',
  } as StudioWorkflowRecipe,
];

/** Reads Prompt-Only ('simple', default) vs. Advanced ('pro') UI rail preference cleanly. */
export function readImageGenUiMode(storage?: StorageLike | null): ImageGenUiMode {
  try {
    const val = storage?.getItem(IMAGE_GEN_UI_MODE_STORAGE_KEY);
    return val === 'pro' ? 'pro' : 'simple';
  } catch {
    return 'simple';
  }
}

export function writeImageGenUiMode(
  storage: StorageLike | null | undefined,
  mode: ImageGenUiMode
): void {
  try {
    storage?.setItem(IMAGE_GEN_UI_MODE_STORAGE_KEY, mode);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent<ImageGenUiMode>(IMAGE_GEN_UI_MODE_EVENT, { detail: mode }));
    }
  } catch {
    // ignore storage errors
  }
}

/** Reads persisted sidebar rail collapse state cleanly. */
export function readSidebarCollapsedPreference(storage?: StorageLike | null): boolean {
  try {
    return storage?.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function writeSidebarCollapsedPreference(
  storage: StorageLike | null | undefined,
  collapsed: boolean
): void {
  try {
    storage?.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

/** Deduplicates and prepends a recent prompt + seed configuration, capped at MAX_PROMPT_HISTORY_ENTRIES. */
export function pushPromptHistoryEntry(
  existing: PromptHistoryEntry[],
  entry: Omit<PromptHistoryEntry, 'id' | 'createdAt'>,
  now: number = Date.now()
): PromptHistoryEntry[] {
  const cleanPrompt = entry.prompt.trim();
  if (!cleanPrompt) return existing;

  const sig = [
    cleanPrompt.toLowerCase(),
    entry.negativePrompt.trim().toLowerCase(),
    [...entry.styleIds].sort().join(','),
    entry.mode,
    String(entry.seed),
  ].join('|');

  const filtered = existing.filter((item) => {
    const itemSig = [
      item.prompt.trim().toLowerCase(),
      item.negativePrompt.trim().toLowerCase(),
      [...item.styleIds].sort().join(','),
      item.mode,
      String(item.seed),
    ].join('|');
    return itemSig !== sig;
  });

  const next: PromptHistoryEntry = {
    ...entry,
    prompt: cleanPrompt,
    negativePrompt: entry.negativePrompt.trim(),
    styleIds: [...entry.styleIds],
    id: `ph-${now}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: now,
  };

  return [next, ...filtered].slice(0, MAX_PROMPT_HISTORY_ENTRIES);
}

export function readPromptHistory(storage?: StorageLike | null): PromptHistoryEntry[] {
  try {
    const raw = storage?.getItem(IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is PromptHistoryEntry =>
          Boolean(item) && typeof item.prompt === 'string' && item.prompt.trim().length > 0
      )
      .slice(0, MAX_PROMPT_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function writePromptHistory(
  storage: StorageLike | null | undefined,
  entries: PromptHistoryEntry[]
): void {
  try {
    storage?.setItem(
      IMAGE_GEN_PROMPT_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_PROMPT_HISTORY_ENTRIES))
    );
  } catch {
    // ignore storage errors
  }
}
