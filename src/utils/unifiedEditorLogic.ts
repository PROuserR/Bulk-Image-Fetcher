/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { EditorToolMode } from './imageEditorLogic';
import type { ScrapedImage } from './scraperLogic';

export const WORKSPACE_TABS = [
  'scraper',
  'gallery',
  'smb',
  'editor',
  'gif',
  'classifier',
  'generate',
  'docs',
  'settings',
] as const;

export type WorkspaceTabId = (typeof WORKSPACE_TABS)[number];

export const SIDEBAR_PARTITION_GROUPS = [
  'Web Scrapper',
  'Gallery',
  'Tools',
  'Documentation',
  'Settings',
] as const;

export type SidebarPartitionGroup = (typeof SIDEBAR_PARTITION_GROUPS)[number];

export const WORKSPACE_SIDEBAR_GROUP_BY_TAB: Record<WorkspaceTabId, SidebarPartitionGroup> = {
  scraper: 'Web Scrapper',
  gallery: 'Gallery',
  smb: 'Gallery',
  editor: 'Tools',
  gif: 'Tools',
  classifier: 'Tools',
  generate: 'Tools',
  docs: 'Documentation',
  settings: 'Settings',
};

export type UnifiedEditorTool =
  | 'rotate'
  | 'paint'
  | 'text'
  | 'stickers'
  | 'crop'
  | 'filters'
  | 'convert';

export interface UnifiedEditorToolMeta {
  id: UnifiedEditorTool;
  label: string;
  shortLabel: string;
  description: string;
  engine: 'markup' | 'crop' | 'filters' | 'convert';
}

export const UNIFIED_EDITOR_TOOLS: UnifiedEditorToolMeta[] = [
  {
    id: 'rotate',
    label: 'Rotate & Flip',
    shortLabel: 'Rotate',
    description: 'Rotate 90°, mirror flip, select & arrange layers',
    engine: 'markup',
  },
  {
    id: 'paint',
    label: 'Paint & Erase',
    shortLabel: 'Paint',
    description: 'Freehand brush strokes, opacity, width & eraser',
    engine: 'markup',
  },
  {
    id: 'text',
    label: 'Text',
    shortLabel: 'Text',
    description: 'Add typography captions, color swatches & borders',
    engine: 'markup',
  },
  {
    id: 'stickers',
    label: 'Stickers & Images',
    shortLabel: 'Stickers',
    description: 'Insert vector badges or overlay cutout photos',
    engine: 'markup',
  },
  {
    id: 'crop',
    label: 'Crop & Resize',
    shortLabel: 'Crop',
    description: 'Interactive aspect crop frame & batch resizing',
    engine: 'crop',
  },
  {
    id: 'filters',
    label: 'Filters & Lenses',
    shortLabel: 'Filters',
    description: 'Color grading, presets, tonal sliders & AR lenses',
    engine: 'filters',
  },
  {
    id: 'convert',
    label: 'Convert Format',
    shortLabel: 'Convert',
    description: 'Convert images between PNG, JPEG, WebP, AVIF, ICO, BMP, TIFF & GIF',
    engine: 'convert',
  },
];

export function resolveWorkspaceTabFromUrlParam(
  urlTab: string | null
): { tab: WorkspaceTabId; editorTool?: UnifiedEditorTool; openAssistant?: boolean } {
  if (!urlTab) {
    return { tab: 'scraper' };
  }
  if (urlTab === 'crop') {
    return { tab: 'editor', editorTool: 'crop' };
  }
  if (urlTab === 'filters') {
    return { tab: 'editor', editorTool: 'filters' };
  }
  if (urlTab === 'convert') {
    return { tab: 'editor', editorTool: 'convert' };
  }
  if (urlTab === 'gemma' || urlTab === 'assistant') {
    return { tab: 'scraper', openAssistant: true };
  }
  if ((WORKSPACE_TABS as readonly string[]).includes(urlTab)) {
    return { tab: 'editor' === urlTab ? 'editor' : (urlTab as WorkspaceTabId) };
  }
  return { tab: 'scraper' };
}

export function isMarkupEditorTool(tool: UnifiedEditorTool): boolean {
  return tool === 'rotate' || tool === 'paint' || tool === 'text' || tool === 'stickers';
}

export function mapUnifiedToolToEditorMode(tool: UnifiedEditorTool): EditorToolMode {
  switch (tool) {
    case 'paint':
      return 'brush';
    case 'text':
      return 'text';
    case 'stickers':
      return 'sticker';
    case 'rotate':
    case 'crop':
    case 'filters':
    default:
      return 'select';
  }
}

export function mapEditorModeToUnifiedTool(
  mode: EditorToolMode,
  currentTool: UnifiedEditorTool = 'rotate'
): UnifiedEditorTool {
  if (mode === 'brush' || mode === 'eraser') {
    return 'paint';
  }
  if (mode === 'text') {
    return 'text';
  }
  if (mode === 'sticker') {
    return 'stickers';
  }
  return isMarkupEditorTool(currentTool) && currentTool !== 'rotate' ? currentTool : 'rotate';
}

export function mergeEditorPhotoQueues(
  existing: ScrapedImage[],
  incoming: ScrapedImage[]
): ScrapedImage[] {
  const result = [...existing];
  const seen = new Set(existing.map((img) => `${img.fullUrl}::${img.filename || ''}`));
  for (const item of incoming) {
    const key = `${item.fullUrl}::${item.filename || ''}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}
