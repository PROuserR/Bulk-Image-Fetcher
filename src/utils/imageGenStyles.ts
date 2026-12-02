/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ImageGenStyleCategory =
  | 'all'
  | 'cinema-photo'
  | 'illustration'
  | '3d-tactile'
  | 'print-graphic';

export type ImageGenStyleIntensity = 'subtle' | 'balanced' | 'bold';

export interface ImageGenStylePreset {
  id: string;
  name: string;
  category: Exclude<ImageGenStyleCategory, 'all'>;
  tagline: string;
  swatches: [string, string, string];
  subtleLead: string;
  boldLead: string;
  promptDescriptors: string[];
  negativeAdditions: string[];
}

export interface ImageGenStyleCategoryMeta {
  id: ImageGenStyleCategory;
  label: string;
}

export const MAX_ACTIVE_IMAGE_STYLES = 3;

export const IMAGE_GEN_STYLE_CATEGORIES: ImageGenStyleCategoryMeta[] = [
  { id: 'all', label: 'All' },
  { id: 'cinema-photo', label: 'Cinema' },
  { id: 'illustration', label: 'Illustration' },
  { id: '3d-tactile', label: '3D Craft' },
  { id: 'print-graphic', label: 'Print' },
];

export const IMAGE_GEN_STYLE_INTENSITIES: Array<{
  id: ImageGenStyleIntensity;
  label: string;
  hint: string;
}> = [
  { id: 'subtle', label: 'Subtle', hint: 'Light color & mood influence' },
  { id: 'balanced', label: 'Balanced', hint: 'Clear artistic direction' },
  { id: 'bold', label: 'Bold', hint: 'Dominant stylistic treatment' },
];

export const IMAGE_GEN_STYLES: ImageGenStylePreset[] = [
  // ---------------- Cinema & Photo ----------------
  {
    id: 'kodachrome-64',
    name: 'Kodachrome 64',
    category: 'cinema-photo',
    tagline: 'Warm 35mm analog grain & golden highlights',
    swatches: ['#D97736', '#2A4D69', '#F2C572'],
    subtleLead: 'subtle Kodachrome 64 color palette',
    boldLead: 'authentic Kodachrome 64 reversal film photograph',
    promptDescriptors: [
      '35mm analog film photography',
      'rich Kodachrome 64 color rendition',
      'warm golden highlights and deep shadows',
      'fine organic film grain',
      'natural vintage lens vignette',
    ],
    negativeAdditions: ['cgi', 'digital plastic skin', 'oversharpened HDR'],
  },
  {
    id: 'anamorphic-noir',
    name: 'Anamorphic Noir',
    category: 'cinema-photo',
    tagline: 'Rain-slick chiaroscuro, practical tungsten light',
    swatches: ['#0F172A', '#1E6091', '#E07A2F'],
    subtleLead: 'moody anamorphic film lighting accents',
    boldLead: 'dramatic 35mm anamorphic neo-noir cinema still',
    promptDescriptors: [
      'anamorphic 40mm cinema still',
      'chiaroscuro high-contrast shadows',
      'warm tungsten practicals against cool rain-slick mist',
      'subtle horizontal optical flare',
      'shallow cinema depth of field',
    ],
    negativeAdditions: ['flat daylight lighting', 'cartoon outline', 'washed out'],
  },
  {
    id: 'medium-format',
    name: 'Medium Format',
    category: 'cinema-photo',
    tagline: 'Crisp studio editorial light & micro-texture',
    swatches: ['#EAE6DF', '#8C7A6B', '#23272F'],
    subtleLead: 'clean medium-format editorial clarity',
    boldLead: 'ultra-crisp Hasselblad medium-format editorial photograph',
    promptDescriptors: [
      'medium format studio editorial photography',
      'soft directional window key light',
      'true-to-life surface micro-textures',
      'balanced natural tonal range',
      '80mm portrait lens compression',
    ],
    negativeAdditions: ['heavy film grain', 'neon glow', 'low-res smudge'],
  },
  {
    id: 'infrared-aerochrome',
    name: 'Infrared Aerochrome',
    category: 'cinema-photo',
    tagline: 'Surreal crimson foliage & deep cobalt sky',
    swatches: ['#C92A42', '#1D3557', '#F4D35E'],
    subtleLead: 'infrared Aerochrome color shift hints',
    boldLead: 'striking Kodak Aerochrome false-color infrared photograph',
    promptDescriptors: [
      'Kodak Aerochrome false-color infrared photography',
      'luminous crimson and magenta foliage tones',
      'deep cobalt filtered sky',
      'high-contrast botanical reflections',
    ],
    negativeAdditions: ['ordinary green grass palette', 'muted sepia'],
  },

  // ---------------- Illustration ----------------
  {
    id: 'ukiyo-e-woodblock',
    name: 'Ukiyo-e Woodblock',
    category: 'illustration',
    tagline: 'Mineral pigments & crisp keyblock ink lines',
    swatches: ['#1B4965', '#E07A5F', '#F4F1DE'],
    subtleLead: 'Japanese woodblock print composition influence',
    boldLead: 'traditional hand-carved Ukiyo-e woodblock print',
    promptDescriptors: [
      'traditional Edo-period Ukiyo-e woodblock print',
      'crisp carved sumi-e keyblock outlines',
      'layered mineral pigments on mulberry washi paper',
      'bokashi atmospheric color gradients',
    ],
    negativeAdditions: ['photorealistic', '3d render', 'glossy airbrush'],
  },
  {
    id: 'botanical-watercolor',
    name: 'Cotton Watercolor',
    category: 'illustration',
    tagline: 'Cold-press paper tooth & translucent washes',
    swatches: ['#588157', '#DDB892', '#FBF8F1'],
    subtleLead: 'delicate watercolor wash accents',
    boldLead: 'expressive hand-painted watercolor on cold-press cotton paper',
    promptDescriptors: [
      'hand-painted watercolor illustration',
      'visible cold-press cotton paper texture',
      'translucent layered pigment washes and soft blooms',
      'delicate wet-on-wet color bleeding',
      'subtle pencil underdrawing',
    ],
    negativeAdditions: ['3d octane render', 'photographic lens', 'neon vector'],
  },
  {
    id: 'impasto-oil',
    name: 'Impasto Oil',
    category: 'illustration',
    tagline: 'Thick palette-knife brushwork & sculptural relief',
    swatches: ['#7F4F24', '#C1121F', '#EDF2F4'],
    subtleLead: 'painterly oil brushwork texture',
    boldLead: 'thick expressive impasto oil painting with bold palette-knife relief',
    promptDescriptors: [
      'alla prima impasto oil painting on linen canvas',
      'thick tactile palette-knife paint ridges',
      'rich directional brushstrokes',
      'luminous glazing and painterly chiaroscuro',
    ],
    negativeAdditions: ['smooth vector art', 'photorealistic camera', 'plastic'],
  },
  {
    id: 'ligne-claire',
    name: 'Ligne Claire Ink',
    category: 'illustration',
    tagline: 'Monoline technical ink & crisp cel color fills',
    swatches: ['#2B2D42', '#EF476F', '#FFD166'],
    subtleLead: 'clean Franco-Belgian ink linework accents',
    boldLead: 'classic Ligne Claire ink and flat cel-color illustration',
    promptDescriptors: [
      'Franco-Belgian Ligne Claire comic illustration',
      'uniform crisp black monoline ink contours',
      'clean unshaded architectural perspective',
      'harmonious flat mid-century cel color palette',
    ],
    negativeAdditions: ['soft painterly blur', 'photorealism', '3d shading'],
  },

  // ---------------- 3D & Tactile ----------------
  {
    id: 'stop-motion-felt',
    name: 'Stop-Motion Felt',
    category: '3d-tactile',
    tagline: 'Handcrafted wool & clay set, tilt-shift lens',
    swatches: ['#E76F51', '#264653', '#E9C46A'],
    subtleLead: 'tactile miniature craft set atmosphere',
    boldLead: 'handcrafted stop-motion felt and clay miniature studio diorama',
    promptDescriptors: [
      'handcrafted stop-motion animation miniature set',
      'tactile needle-felted wool and sculpted matte clay textures',
      'macro tilt-shift photography',
      'warm miniature practical spotlights',
    ],
    negativeAdditions: ['flat 2d drawing', 'glossy CGI chrome'],
  },
  {
    id: 'brushed-industrial',
    name: 'Industrial CAD',
    category: '3d-tactile',
    tagline: 'Machined anodized aluminum & cyclorama sweep',
    swatches: ['#495057', '#ADB5BD', '#3A86FF'],
    subtleLead: 'precision industrial product design finish',
    boldLead: 'ultra-clean industrial design studio render on cyclorama',
    promptDescriptors: [
      'precision industrial product design visualization',
      'brushed anodized aluminum and soft-touch matte polymer',
      'crisp chamfered edges',
      'soft studio cyclorama sweep lighting',
    ],
    negativeAdditions: ['messy sketch', 'grunge rust', 'hand-drawn wobble'],
  },
  {
    id: 'luminous-porcelain',
    name: 'Glazed Porcelain',
    category: '3d-tactile',
    tagline: 'Subsurface ceramic sheen & museum gallery light',
    swatches: ['#F8F9FA', '#90E0EF', '#5E60CE'],
    subtleLead: 'translucent ceramic surface luster',
    boldLead: 'sculptural translucent glazed porcelain artwork with subsurface glow',
    promptDescriptors: [
      'sculptural glazed porcelain ceramic finish',
      'delicate subsurface light scattering',
      'hairline celadon crackle glaze details',
      'quiet museum gallery plinth lighting',
    ],
    negativeAdditions: ['rough cardboard', 'noisy film grain', 'muddy shadows'],
  },
  {
    id: 'isometric-diorama',
    name: 'Isometric Diorama',
    category: '3d-tactile',
    tagline: 'Orthographic cutaway room with warm micro-LEDs',
    swatches: ['#14213D', '#FCA311', '#00B4D8'],
    subtleLead: 'clean isometric miniature diorama framing',
    boldLead: 'detailed orthographic isometric 3D diorama cutaway scene',
    promptDescriptors: [
      'orthographic isometric 3D diorama cutaway',
      'intricate miniature props and clean architectural cross-section',
      'soft global illumination with cozy warm practical LEDs',
      'crisp tactile matte materials',
    ],
    negativeAdditions: ['fisheye perspective distortion', 'messy sketch'],
  },

  // ---------------- Print & Graphic ----------------
  {
    id: 'risograph-duotone',
    name: 'Risograph Print',
    category: 'print-graphic',
    tagline: 'Soy-ink halftone grain & offset color plates',
    swatches: ['#FF006E', '#0081A7', '#FDF0D5'],
    subtleLead: 'subtle risograph halftone texture overlay',
    boldLead: 'authentic two-color soy-ink risograph zine print',
    promptDescriptors: [
      'soy-ink risograph art print on warm uncoated paper',
      'coarse halftone dot screen',
      'slightly misaligned duotone ink registration',
      'tactile paper fibers and bold negative space',
    ],
    negativeAdditions: ['photorealistic gloss', '3d raytracing', 'smooth gradients'],
  },
  {
    id: 'swiss-brutalist',
    name: 'Swiss Litho Poster',
    category: 'print-graphic',
    tagline: 'Geometric grid framing & high-contrast ink',
    swatches: ['#D90429', '#111111', '#EDF2F4'],
    subtleLead: 'Swiss modernist graphic composition',
    boldLead: 'bold Swiss modernist screenprint poster aesthetic',
    promptDescriptors: [
      'mid-century Swiss International Style lithograph poster',
      'asymmetric geometric framing and stark tonal contrast',
      'matte screenprint ink texture on heavy cream stock',
      'disciplined focal silhouette',
    ],
    negativeAdditions: ['cluttered ornament', 'soft pastel blur'],
  },
  {
    id: 'architectural-axon',
    name: 'Sunlit Draft',
    category: 'print-graphic',
    tagline: 'Ink drafting elevation & sun-washed stone shadow',
    swatches: ['#E5E5E5', '#B08968', '#2B2D42'],
    subtleLead: 'clean architectural illustration precision',
    boldLead: 'architectural presentation drawing with ink lines and crisp sun shadows',
    promptDescriptors: [
      'fine architectural presentation rendering',
      'razor-sharp technical drafting lines blended with sun-washed stone tones',
      'crisp 45-degree cast shadows',
      'minimalist gallery restraint',
    ],
    negativeAdditions: ['messy charcoal smudge', 'lens bokeh flare'],
  },
  {
    id: 'stained-glass-deco',
    name: 'Art Deco Glass',
    category: 'print-graphic',
    tagline: 'Brass filigree framing & backlit jewel glass',
    swatches: ['#2A9D8F', '#E9C46A', '#264653'],
    subtleLead: 'Art Deco geometric brass accents',
    boldLead: 'ornate Art Deco backlit stained-glass illustration framed in brass',
    promptDescriptors: [
      'Art Deco backlit stained glass composition',
      'radiant emerald, amber, and sapphire glass panes',
      'crisp brushed brass filigree leading',
      'symmetrical sunburst ornamental framing',
    ],
    negativeAdditions: ['plain concrete', 'desaturated gray', 'blurry edges'],
  },
];

const STYLE_BY_ID = new Map<string, ImageGenStylePreset>(
  IMAGE_GEN_STYLES.map((style) => [style.id, style])
);

export function getImageGenStyleById(styleId: string): ImageGenStylePreset | undefined {
  return STYLE_BY_ID.get(styleId);
}

export function getSelectedStylePresets(styleIds: string[]): ImageGenStylePreset[] {
  const seen = new Set<string>();
  const presets: ImageGenStylePreset[] = [];
  for (const id of styleIds) {
    if (seen.has(id)) continue;
    const found = STYLE_BY_ID.get(id);
    if (found) {
      seen.add(id);
      presets.push(found);
    }
  }
  return presets;
}

/**
 * Toggles a style in the active stack while keeping at most `maxStyles` entries.
 * Selecting a new style when already at the cap replaces the oldest selection (FIFO)
 * so exploring combinations remains 1-click effortless.
 */
export function toggleStyleSelection(
  currentIds: string[],
  targetId: string,
  maxStyles: number = MAX_ACTIVE_IMAGE_STYLES
): string[] {
  if (!STYLE_BY_ID.has(targetId)) {
    return currentIds.filter((id) => STYLE_BY_ID.has(id));
  }

  const validCurrent: string[] = [];
  const seen = new Set<string>();
  for (const id of currentIds) {
    if (STYLE_BY_ID.has(id) && !seen.has(id)) {
      seen.add(id);
      validCurrent.push(id);
    }
  }

  if (seen.has(targetId)) {
    return validCurrent.filter((id) => id !== targetId);
  }

  const limit = Math.max(1, maxStyles);
  if (validCurrent.length >= limit) {
    return [...validCurrent.slice(validCurrent.length - (limit - 1)), targetId];
  }

  return [...validCurrent, targetId];
}

function splitAndDedupeClauses(clauses: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const rawClause of clauses) {
    const cleaned = rawClause.replace(/\s+/g, ' ').trim().replace(/^[,\s]+|[,\s]+$/g, '');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
  }
  return out;
}

/**
 * Composes the user's subject prompt with 0..N selected visual styles and an intensity level.
 * Never invents a prompt when the user's subject is blank.
 */
export function composeStyledPrompt(
  subjectPrompt: string,
  styleIds: string[],
  intensity: ImageGenStyleIntensity = 'balanced'
): string {
  const base = subjectPrompt.replace(/\s+/g, ' ').trim().replace(/[,\s]+$/g, '');
  if (!base) return '';

  const presets = getSelectedStylePresets(styleIds);
  if (presets.length === 0) return base;

  const styleClauses: string[] = [];

  for (const preset of presets) {
    if (intensity === 'subtle') {
      styleClauses.push(preset.subtleLead, preset.promptDescriptors[0]);
    } else if (intensity === 'bold') {
      styleClauses.push(preset.boldLead, ...preset.promptDescriptors);
    } else {
      styleClauses.push(...preset.promptDescriptors.slice(0, 3));
    }
  }

  if (presets.length > 1) {
    const names = presets.map((p) => p.name).join(' blended with ');
    styleClauses.push(
      intensity === 'bold'
        ? `cohesive stylistic fusion of ${names}`
        : `visual blend of ${names}`
    );
  }

  // Filter out style clauses whose lowercase text already appears inside the user's base prompt
  const baseLower = base.toLowerCase();
  const deduped = splitAndDedupeClauses(styleClauses).filter(
    (clause) => !baseLower.includes(clause.toLowerCase())
  );

  if (deduped.length === 0) return base;
  return `${base}, ${deduped.join(', ')}`;
}

/**
 * Merges the user's negative prompt with anti-artifact tokens suggested by the active styles.
 */
export function composeStyledNegativePrompt(
  baseNegative: string,
  styleIds: string[]
): string {
  const presets = getSelectedStylePresets(styleIds);
  const existingTokens = baseNegative
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  const additions = presets.flatMap((preset) => preset.negativeAdditions);
  const merged = splitAndDedupeClauses([...existingTokens, ...additions]);
  return merged.join(', ');
}

export interface SurprisePromptMix {
  prompt: string;
  negativePrompt: string;
  styleIds: string[];
  intensity: ImageGenStyleIntensity;
  label: string;
}

export const CURATED_SURPRISE_MIXES: SurprisePromptMix[] = [
  {
    label: 'Rainy Ramen Alley',
    prompt: 'A quiet midnight ramen stall tucked into a narrow cobblestone alley with rising steam and lanterns',
    negativePrompt: 'blurry, distorted text, watermark, harsh noon sunlight',
    styleIds: ['anamorphic-noir', 'risograph-duotone'],
    intensity: 'balanced',
  },
  {
    label: 'Alpine Observatory',
    prompt: 'A brass astronomical dome perched above a sea of clouds at sunrise with pine silhouettes',
    negativePrompt: 'blurry, low contrast, modern skyscrapers, watermark',
    styleIds: ['ukiyo-e-woodblock', 'botanical-watercolor'],
    intensity: 'bold',
  },
  {
    label: 'Clockmaker Workshop',
    prompt: 'An elderly fox clockmaker repairing a tiny brass pocket watch at a cluttered wooden workbench',
    negativePrompt: 'blurry, extra fingers, harsh plastic, watermark',
    styleIds: ['stop-motion-felt'],
    intensity: 'bold',
  },
  {
    label: 'Desert Greenhouse',
    prompt: 'A glass botanical pavilion filled with sculptural cacti and agave inside a red rock canyon',
    negativePrompt: 'blurry, distorted perspective, overcast haze, watermark',
    styleIds: ['infrared-aerochrome', 'medium-format'],
    intensity: 'balanced',
  },
  {
    label: 'Harbor Lighthouse Study',
    prompt: 'A solitary white lighthouse standing against curling sea foam during an autumn squall',
    negativePrompt: 'blurry, neon lighting, cartoon artifacts, watermark',
    styleIds: ['impasto-oil', 'kodachrome-64'],
    intensity: 'balanced',
  },
  {
    label: 'Solarpunk Conservatory',
    prompt: 'An elevated glass library suspended between giant terracotta arches with hanging ferns and brass bridges',
    negativePrompt: 'blurry, dark murky shadows, watermark',
    styleIds: ['ligne-claire', 'stained-glass-deco'],
    intensity: 'bold',
  },
  {
    label: 'Vintage Synthesizer',
    prompt: 'A portable analog modular synthesizer with oak side panels and glowing amber VU meters on a studio desk',
    negativePrompt: 'blurry, warped knobs, gibberish labels, watermark',
    styleIds: ['brushed-industrial', 'kodachrome-64'],
    intensity: 'balanced',
  },
  {
    label: 'Moonlit Koi Pavilion',
    prompt: 'Three luminous koi swimming beneath a stepped stone garden bridge beside floating paper lanterns',
    negativePrompt: 'blurry, distorted anatomy, flat murky ink, watermark',
    styleIds: ['luminous-porcelain', 'ukiyo-e-woodblock'],
    intensity: 'bold',
  },
];

export function rollSurprisePromptAndStyles(
  avoidPrompt?: string,
  deterministicIndex?: number
): SurprisePromptMix {
  const pool =
    avoidPrompt && CURATED_SURPRISE_MIXES.length > 1
      ? CURATED_SURPRISE_MIXES.filter(
          (item) => item.prompt.trim().toLowerCase() !== avoidPrompt.trim().toLowerCase()
        )
      : CURATED_SURPRISE_MIXES;

  const list = pool.length > 0 ? pool : CURATED_SURPRISE_MIXES;
  const idx =
    typeof deterministicIndex === 'number' && Number.isFinite(deterministicIndex)
      ? Math.abs(Math.trunc(deterministicIndex)) % list.length
      : Math.floor(Math.random() * list.length);

  return {
    ...list[idx],
    styleIds: [...list[idx].styleIds],
  };
}
