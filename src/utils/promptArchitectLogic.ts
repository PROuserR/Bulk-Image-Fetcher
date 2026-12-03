/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { stripModelThoughtBlocks } from './gemmaCaptionLogic';
import {
  getSelectedStylePresets,
  IMAGE_GEN_STYLES,
  type ImageGenStyleIntensity,
  MAX_ACTIVE_IMAGE_STYLES,
} from './imageGenStyles';
import type { ImageGenGenerationMode } from './localImageGenConfig';

export type PromptArchitectAction = 'expand' | 'variations' | 'img2img-brief';
export type PromptAspectRatio = '1:1' | '4:3' | '3:4' | '16:9' | '9:16';

export interface PromptVariationItem {
  title: string;
  prompt: string;
  negativePrompt: string;
  styleIds: string[];
  intensity: ImageGenStyleIntensity;
  aspectRatio?: PromptAspectRatio;
}

export interface PromptDirectorResult {
  prompt: string;
  negativePrompt: string;
  styleIds: string[];
  intensity: ImageGenStyleIntensity;
  aspectRatio?: PromptAspectRatio;
  rationale?: string;
  variations?: PromptVariationItem[];
}

export interface ImageGenPromptDraft {
  id: string;
  prompt: string;
  negativePrompt?: string;
  styleIds?: string[];
  intensity?: ImageGenStyleIntensity;
  aspectRatio?: PromptAspectRatio;
  initImageDataUrl?: string;
  mode?: ImageGenGenerationMode;
  rationale?: string;
  sourceLabel: string;
}

const VALID_STYLE_IDS = new Set(IMAGE_GEN_STYLES.map((s) => s.id));
const VALID_ASPECT_RATIOS = new Set<PromptAspectRatio>(['1:1', '4:3', '3:4', '16:9', '9:16']);

const ASPECT_RATIO_DIMENSIONS: Record<PromptAspectRatio, { width: number; height: number }> = {
  '1:1': { width: 1024, height: 1024 },
  '4:3': { width: 1152, height: 896 },
  '3:4': { width: 896, height: 1152 },
  '16:9': { width: 1344, height: 768 },
  '9:16': { width: 768, height: 1344 },
};

export function getDimensionsForAspectRatio(
  ratio: PromptAspectRatio
): { width: number; height: number } {
  return ASPECT_RATIO_DIMENSIONS[ratio] || ASPECT_RATIO_DIMENSIONS['1:1'];
}

export function normalizeStyleIdsList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const id = String(item || '').trim().toLowerCase();
    if (!id || !VALID_STYLE_IDS.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_ACTIVE_IMAGE_STYLES) break;
  }
  return out;
}

export function normalizeIntensity(
  raw: unknown,
  fallback: ImageGenStyleIntensity = 'balanced'
): ImageGenStyleIntensity {
  if (raw === 'subtle' || raw === 'balanced' || raw === 'bold') {
    return raw;
  }
  return fallback;
}

export function normalizeAspectRatio(raw: unknown): PromptAspectRatio | undefined {
  const clean = String(raw || '').trim() as PromptAspectRatio;
  return VALID_ASPECT_RATIOS.has(clean) ? clean : undefined;
}

/**
 * Detects whether a user message in Chat is asking the LLM to write, brainstorm,
 * expand, or translate an image idea/photo into an AI image generation prompt
 * (so offline App Guide rules do not intercept creative prompt authoring).
 */
export function isCreativePromptRequest(text: string): boolean {
  const q = text.trim();
  if (!q) return false;
  return (
    /\b(write|create|craft|generate|improve|enhance|upgrade|expand|rewrite|draft|suggest|give me|make me|turn .* into|brainstorm)\b[\s\S]{0,40}\b(prompts?|ideas?|concepts?)\b/i.test(
      q
    ) ||
    /\b(image prompt|prompt for|midjourney prompt|diffusion prompt|img2img prompt|gemini image prompt)\b/i.test(
      q
    )
  );
}

/**
 * Builds the system instruction for the Chat LLM when acting as the Image Gen Prompt Director.
 */
export function buildPromptDirectorSystemInstruction(): string {
  const styleCatalog = IMAGE_GEN_STYLES.map(
    (s) => `  - "${s.id}": ${s.name} (${s.tagline})`
  ).join('\n');

  return [
    'You are the FrameVault Image Prompt Director — an expert visual cinematographer, art director, and diffusion/Gemini prompt engineer.',
    'Transform the user idea (and optional reference image) into rich, concrete, visually cohesive generation prompts with clear subjects, lighting, materials, camera optics or medium, and atmosphere.',
    'Do not output buzzword filler like "8k, trending on artstation, masterpiece, ultra quality". Use tangible visual details instead.',
    'Available FrameVault styleIds (choose 1 or 2 complementary IDs ONLY from this exact list):',
    styleCatalog,
    'Respond ONLY with raw valid JSON matching this schema:',
    '{',
    '  "prompt": "detailed visual prompt focusing on subject, composition, lighting, color, and mood (do not repeat the exact style preset name if selecting styleIds)",',
    '  "negativePrompt": "comma-separated elements to avoid",',
    '  "styleIds": ["style-id-from-list"],',
    '  "intensity": "subtle" | "balanced" | "bold",',
    '  "aspectRatio": "1:1" | "4:3" | "3:4" | "16:9" | "9:16",',
    '  "rationale": "1 concise sentence explaining the visual direction",',
    '  "variations": [',
    '    { "title": "2-4 word direction name", "prompt": "...", "negativePrompt": "...", "styleIds": ["..."], "intensity": "balanced", "aspectRatio": "16:9" }',
    '  ]',
    '}',
  ].join('\n');
}

export function buildPromptDirectorUserPrompt(params: {
  action: PromptArchitectAction;
  seedPrompt: string;
  negativePrompt?: string;
  selectedStyleIds?: string[];
  mode: ImageGenGenerationMode;
  targetBackendLabel?: string;
  hasReferenceImage?: boolean;
  extraReferenceLabels?: string[];
}): string {
  const seed = params.seedPrompt.trim();
  const activeStyles = getSelectedStylePresets(params.selectedStyleIds || []);
  const styleNames = activeStyles.map((s) => `${s.name} (${s.id})`).join(', ');
  const extraLabels = (params.extraReferenceLabels || []).map((l) => l.trim()).filter(Boolean);

  const lines: string[] = [];
  if (params.action === 'variations') {
    lines.push(
      'Task: Create 1 primary upgraded prompt PLUS exactly 3 distinct creative "variations" offering contrasting lighting, framing, or stylistic directions. Keep each variation distinct and immediately usable.'
    );
  } else if (params.action === 'img2img-brief') {
    if (extraLabels.length > 0) {
      const mapping = [
        'image 1 = Primary Subject / Base Photo',
        ...extraLabels.map((lbl, idx) => `image ${idx + 2} = ${lbl} reference`),
      ].join('; ');
      lines.push(
        `Task: Inspect the attached reference images (${mapping}) and craft a precise multi-reference Image-to-Image / Qwen-Image-Edit 2.1 swap prompt. Explicitly reference "image 1", "image 2"${extraLabels.length > 1 ? ', "image 3"' : ''} so the swapped items transfer cleanly while ending with an explicit preservation lock keeping subject face, pose, hands, lighting, and background from image 1 unchanged.`
      );
    } else {
      lines.push(
        'Task: Inspect the attached reference image carefully and craft a precise Image-to-Image (Qwen-Image-Edit / Gemini Edit) work-order prompt: state the exact modification, how exposed background/details should be seamlessly reconstructed, and end with an explicit preservation lock (e.g. "Keep the unedited subject identity, lighting, and framing unchanged.").'
      );
    }
  } else {
    lines.push(
      'Task: Upgrade and supercharge the user idea into a vivid, art-directed image generation prompt with matching negativePrompt, recommended styleIds, intensity, and aspectRatio. Omit the "variations" array.'
    );
  }

  lines.push(`Generation Mode: ${params.mode === 'img2img' ? 'Image-to-Image' : 'Text-to-Image'}`);
  if (params.targetBackendLabel) {
    lines.push(`Target Renderer: ${params.targetBackendLabel}`);
  }
  if (extraLabels.length > 0) {
    lines.push(
      `Additional Attached Swap References: ${extraLabels.map((lbl, idx) => `Image ${idx + 2} (${lbl})`).join(', ')}`
    );
  }
  if (seed) {
    lines.push(`User Seed Idea: "${seed}"`);
  } else {
    lines.push(
      params.hasReferenceImage
        ? 'User Seed Idea: (empty — propose an inspired artistic transformation of the attached reference image)'
        : 'User Seed Idea: (empty — invent a striking, original visual scene from scratch)'
    );
  }

  if (styleNames) {
    lines.push(
      `User Currently Selected Styles: ${styleNames} (keep or refine these styleIds so your prompt complements them seamlessly)`
    );
  }
  if (params.negativePrompt?.trim()) {
    lines.push(`Current Negative Constraints: ${params.negativePrompt.trim()}`);
  }

  return lines.join('\n');
}

function tryExtractJsonObject(text: string): Record<string, any> | null {
  const clean = stripModelThoughtBlocks(text).trim();
  if (!clean) return null;

  const fenced = clean.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [fenced ? fenced[1].trim() : '', clean];

  for (const cand of candidates) {
    if (!cand) continue;
    const start = cand.indexOf('{');
    const end = cand.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(cand.slice(start, end + 1));
        if (parsed && typeof parsed === 'object') {
          return parsed as Record<string, any>;
        }
      } catch {
        // continue trying fallback extraction
      }
    }
  }
  return null;
}

const STYLE_KEYWORD_ALIASES: Array<{ id: string; keywords: string[] }> = [
  { id: 'cyberpunk-neon', keywords: ['cyberpunk', 'cyber-neon', 'holographic', 'megacity'] },
  { id: 'synthwave-vapor', keywords: ['synthwave', 'retrowave', 'vaporwave', '80s chrome'] },
  { id: 'cel-anime', keywords: ['anime', 'manga', 'cel-shaded', 'cel shading'] },
  { id: 'painterly-anime', keywords: ['ghibli', 'makoto', 'storybook anime', 'painted anime'] },
  { id: 'pixar-stylized-3d', keywords: ['pixar', '3d animated', 'animated film', 'disney 3d'] },
  { id: 'pixel-art-16bit', keywords: ['pixel art', '16-bit', '8-bit', 'retro sprite'] },
  { id: 'polaroid-instant', keywords: ['polaroid', 'instant film', 'sx-70'] },
  { id: 'bw-silver-gelatin', keywords: ['black and white', 'monochrome', 'silver gelatin', 'b&w', 'leica'] },
  { id: 'golden-hour-portrait', keywords: ['golden hour', '85mm', 'bokeh portrait'] },
  { id: 'charcoal-sketch', keywords: ['charcoal', 'graphite', 'pencil sketch', 'cross-hatching'] },
  { id: 'dark-fantasy-oil', keywords: ['dark fantasy', 'gothic concept', 'eldritch'] },
  { id: 'solarpunk-utopia', keywords: ['solarpunk', 'eco-architecture'] },
  { id: 'low-poly-stylized', keywords: ['low poly', 'low-poly', 'faceted'] },
  { id: 'origami-papercraft', keywords: ['origami', 'papercraft', 'papercut', 'cardstock'] },
  { id: 'minimalist-vector', keywords: ['flat vector', 'minimalist vector', 'bauhaus'] },
  { id: 'vintage-linocut', keywords: ['linocut', 'woodcut', 'block print'] },
];

export function matchStyleIdsFromText(text: string): string[] {
  const lower = text.toLowerCase();
  const matches: string[] = [];
  const push = (id: string) => {
    if (!VALID_STYLE_IDS.has(id) || matches.includes(id)) return;
    matches.push(id);
  };

  for (const style of IMAGE_GEN_STYLES) {
    const tokens = [
      style.id.replace(/-/g, ' '),
      style.name.toLowerCase(),
      style.id.toLowerCase(),
    ];
    if (tokens.some((tok) => lower.includes(tok))) {
      push(style.id);
      if (matches.length >= 2) return matches;
    }
  }

  for (const alias of STYLE_KEYWORD_ALIASES) {
    if (alias.keywords.some((kw) => lower.includes(kw))) {
      push(alias.id);
      if (matches.length >= 2) break;
    }
  }
  return matches;
}

export function parsePromptDirectorOutput(
  rawText: string,
  options: {
    fallbackPrompt?: string;
    fallbackNegative?: string;
    fallbackStyleIds?: string[];
    fallbackIntensity?: ImageGenStyleIntensity;
  } = {}
): PromptDirectorResult {
  const cleaned = stripModelThoughtBlocks(rawText).trim();
  const json = tryExtractJsonObject(cleaned);

  const fallbackPrompt = (options.fallbackPrompt || '').trim();
  const fallbackNegative = (options.fallbackNegative || '').trim();
  const fallbackStyles = normalizeStyleIdsList(options.fallbackStyleIds || []);
  const fallbackIntensity = options.fallbackIntensity || 'balanced';

  if (json) {
    const parsedVariations: PromptVariationItem[] = [];
    if (Array.isArray(json.variations)) {
      for (let i = 0; i < Math.min(4, json.variations.length); i++) {
        const v = json.variations[i];
        if (!v || typeof v !== 'object') continue;
        const vPrompt = String(v.prompt || '').trim();
        if (!vPrompt) continue;
        const vStyles = normalizeStyleIdsList(v.styleIds);
        parsedVariations.push({
          title: String(v.title || `Concept ${i + 1}`).trim().slice(0, 48),
          prompt: vPrompt,
          negativePrompt: String(v.negativePrompt ?? fallbackNegative).trim(),
          styleIds: vStyles.length > 0 ? vStyles : matchStyleIdsFromText(vPrompt),
          intensity: normalizeIntensity(v.intensity, fallbackIntensity),
          aspectRatio: normalizeAspectRatio(v.aspectRatio),
        });
      }
    }

    const mainPrompt =
      String(json.prompt || '').trim() ||
      parsedVariations[0]?.prompt ||
      fallbackPrompt;
    const styleIds = normalizeStyleIdsList(json.styleIds);

    return {
      prompt: mainPrompt,
      negativePrompt: String(json.negativePrompt ?? fallbackNegative).trim(),
      styleIds:
        styleIds.length > 0
          ? styleIds
          : fallbackStyles.length > 0
            ? fallbackStyles
            : matchStyleIdsFromText(mainPrompt),
      intensity: normalizeIntensity(json.intensity, fallbackIntensity),
      aspectRatio: normalizeAspectRatio(json.aspectRatio),
      rationale: typeof json.rationale === 'string' ? json.rationale.trim() : undefined,
      ...(parsedVariations.length > 0 ? { variations: parsedVariations } : {}),
    };
  }

  // Prose fallback for smaller local LLMs that return plain text instead of JSON
  const extracted = extractImagePromptFromChatMessage(cleaned, fallbackStyles);
  return {
    prompt: extracted.prompt || fallbackPrompt,
    negativePrompt: extracted.negativePrompt || fallbackNegative,
    styleIds:
      extracted.styleIds && extracted.styleIds.length > 0
        ? extracted.styleIds
        : fallbackStyles,
    intensity: extracted.intensity || fallbackIntensity,
    aspectRatio: extracted.aspectRatio,
  };
}

/**
 * Extracts a clean image generation prompt (plus optional negative prompt & styles)
 * from any conversational reply in the floating Chat & Guide drawer.
 */
export function extractImagePromptFromChatMessage(
  messageText: string,
  fallbackStyleIds: string[] = []
): Omit<PromptDirectorResult, 'variations'> {
  const clean = stripModelThoughtBlocks(messageText).trim();
  const json = tryExtractJsonObject(clean);
  if (json && typeof json.prompt === 'string' && json.prompt.trim()) {
    const parsedStyles = normalizeStyleIdsList(json.styleIds);
    return {
      prompt: json.prompt.trim(),
      negativePrompt: typeof json.negativePrompt === 'string' ? json.negativePrompt.trim() : '',
      styleIds: parsedStyles.length > 0 ? parsedStyles : matchStyleIdsFromText(json.prompt),
      intensity: normalizeIntensity(json.intensity, 'balanced'),
      aspectRatio: normalizeAspectRatio(json.aspectRatio),
      rationale: typeof json.rationale === 'string' ? json.rationale.trim() : undefined,
    };
  }

  // Look for labeled "Prompt:" and "Negative Prompt:" / "Negative:" / "Avoid:" lines (including blockquoted '> **Prompt**:')
  const promptLabelMatch = clean.match(
    /(?:^|\n)\s*(?:>+\s*)?(?:\*\*|#+)?\s*(?:image\s+)?prompt(?:\*\*)?\s*:\s*([\s\S]+?)(?=\n\s*(?:>+\s*)?(?:\*\*|#+)?\s*(?:negative(?:\s+prompt)?|avoid|style|styles|aspect(?:\s+ratio)?|rationale|key\s+elements|option\s+\d+|---)(?:\*\*)?\s*[:\n]|$)/i
  );
  const negLabelMatch = clean.match(
    /(?:^|\n)\s*(?:>+\s*)?(?:\*\*|#+)?\s*(?:negative(?:\s+prompt)?|avoid)(?:\*\*)?\s*:\s*([^\n]+)/i
  );

  // Check fenced plain/prompt block if no explicit label matched
  const fencedPromptMatch = !promptLabelMatch
    ? clean.match(/```(?:prompt|text|txt)?\s*\n([\s\S]+?)```/i)
    : null;

  let extractedPrompt = (
    promptLabelMatch?.[1] ||
    fencedPromptMatch?.[1] ||
    clean
  )
    .replace(/(?:^|\n)\s*>+\s*/g, ' ')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip common conversational preambles like "Here is a prompt you can use:"
  extractedPrompt = extractedPrompt
    .replace(
      /^(?:here(?:'s| is)\s+(?:a|an|your)\s+(?:refined\s+|detailed\s+|cinematic\s+)?(?:image\s+)?prompt(?:\s+for[^:]+)?:\s*)/i,
      ''
    )
    .trim();

  const negativePrompt = negLabelMatch?.[1]
    ? negLabelMatch[1].replace(/^["'`>]+|["'`]+$/g, '').replace(/\*\*/g, '').trim()
    : '';

  const matchedStyles = matchStyleIdsFromText(clean);
  const styleIds =
    matchedStyles.length > 0 ? matchedStyles : normalizeStyleIdsList(fallbackStyleIds);

  return {
    prompt: extractedPrompt,
    negativePrompt,
    styleIds,
    intensity: 'balanced',
  };
}
