/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CustomLlmSettings,
  getActiveEngineDisplayName,
  isOnlineLlmProvider,
  usesCustomEndpointLlm,
} from './customLlmConfig';
import {
  fetchOnlineGeminiVisionStatus,
  runCustomLlmCompletion,
} from './customLlmClient';
import {
  type GeneratedImageArtifact,
  type ImageGenEndpointSettings,
  type ImageGenRequestParams,
  isOnlineImageGenBackend,
  mapDimensionsToGeminiAspectRatio,
  type ReferenceImageSlot,
  selectGeminiTierForDimensions,
} from './localImageGenConfig';
import { getDimensionsForAspectRatio } from './promptArchitectLogic';

export type AiWorkflowConsistencyMode =
  | 'prompt-only'
  | 'reference-edit'
  | 'chain-first-output';

export type AiWorkflowStageOperation = 'generate' | 'edit';

export type AiWorkflowAspectRatio = '1:1' | '3:4' | '4:3' | '16:9' | '9:16';

export type AiWorkflowItemStatus = 'pending' | 'processing' | 'done' | 'error';

export const MAX_WORKFLOW_TOTAL_IMAGES = 100;
export const DEFAULT_WORKFLOW_TOTAL_IMAGES = 12;

export interface AiWorkflowStage {
  id: string;
  title: string;
  folderSlug: string;
  count: number;
  operation: AiWorkflowStageOperation;
  promptTemplate: string;
  negativePrompt: string;
  aspectRatio: AiWorkflowAspectRatio;
  variationHints: string[];
}

export interface AiGalleryWorkflowPlan {
  id: string;
  briefPrompt: string;
  galleryTitle: string;
  subjectAnchor: string;
  totalTargetImages: number;
  consistencyMode: AiWorkflowConsistencyMode;
  stages: AiWorkflowStage[];
  plannerSource: string;
  createdAt: number;
}

export interface AiWorkflowStepItem {
  id: string;
  index: number;
  globalNumber: number;
  stageId: string;
  stageTitle: string;
  stageIndex: number;
  itemIndexInStage: number;
  filename: string;
  zipPath: string;
  operation: AiWorkflowStageOperation;
  prompt: string;
  variationLabel?: string;
  negativePrompt: string;
  aspectRatio: AiWorkflowAspectRatio;
  width: number;
  height: number;
  status: AiWorkflowItemStatus;
  error?: string;
  outputArtifact?: GeneratedImageArtifact;
  startedAt?: number;
  finishedAt?: number;
}

export interface AiWorkflowSummary {
  total: number;
  pending: number;
  processing: number;
  done: number;
  error: number;
  completedPercent: number;
}

export interface AiWorkflowTemplate {
  id: string;
  label: string;
  badge: string;
  consistencyMode: AiWorkflowConsistencyMode;
  prompt: string;
}

export const AI_WORKFLOW_TEMPLATES: ReadonlyArray<AiWorkflowTemplate> = [
  {
    id: 'blonde-character-50',
    label: '50-Image Character Dataset',
    badge: '50 imgs · Generate',
    consistencyMode: 'chain-first-output',
    prompt:
      'Generate 50 images about a blonde woman character: first 10 images are illustration concepts of the character, next 10 images are front view studio turnaround portraits, next 10 are three-quarter and side profile views, next 10 are expressive close-up portraits, and final 10 are full-body daylight lifestyle scenes.',
  },
  {
    id: 'wardrobe-edit-12',
    label: '12-Shot AI Edit Wardrobe',
    badge: '12 imgs · AI Edit',
    consistencyMode: 'reference-edit',
    prompt:
      'Edit 12 consistent photos from the reference subject: first 4 tailored dark blazer studio shots, next 4 casual linen weekend outfits, and last 4 warm golden-hour street fashion looks while preserving face identity.',
  },
  {
    id: 'product-lookbook-12',
    label: '12-Shot Product Catalog',
    badge: '12 imgs · Commercial',
    consistencyMode: 'prompt-only',
    prompt:
      'Generate 12 commercial photos of a matte titanium headphones product: first 4 clean white-cyclorama studio angles, next 4 macro detail close-ups on brushed metal and leather cushions, and final 4 sunlit desk lifestyle scenes.',
  },
  {
    id: 'env-concept-16',
    label: '16-Shot Architectural Deck',
    badge: '16 imgs · Concept',
    consistencyMode: 'prompt-only',
    prompt:
      'Generate 16 architectural concept renders of a Nordic cedar cabin by a misty fjord: first 4 wide aerial exteriors, next 4 dusk blue-hour facade views, next 4 cozy timber interior living shots, and last 4 rain-washed moody details.',
  },
];

export const AI_WORKFLOW_CONSISTENCY_OPTIONS: ReadonlyArray<{
  id: AiWorkflowConsistencyMode;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'prompt-only',
    label: 'Prompt Only',
    shortDesc: 'Every stage runs as fresh Text-to-Image generation.',
  },
  {
    id: 'chain-first-output',
    label: 'Lock Anchor from #1',
    shortDesc: 'Generates Image #1 first, then anchors edits & consistency to it.',
  },
  {
    id: 'reference-edit',
    label: 'Edit Reference Photo',
    shortDesc: 'Uses your uploaded portrait or product photo for AI Edit workflows.',
  },
];

function slugifySegment(raw: string, fallback: string = 'stage'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return cleaned || fallback;
}

export function clampWorkflowCount(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_WORKFLOW_TOTAL_IMAGES, Math.max(1, Math.round(value)));
}

const DEFAULT_ILLUSTRATION_VARIATIONS: readonly string[] = [
  'digital concept art character sheet pose, clean crisp ink lines and watercolor wash',
  'painterly stylized illustration with rim lighting and expressive brushwork',
  'editorial gouache illustration on warm textured paper grain',
  'dynamic three-quarter action sketch with clean silhouette clarity',
  'storybook ink-and-color illustration with soft ambient backlight',
  'cel-shaded anime-inspired character key art with sharp cel highlights',
  'charcoal and muted pastel concept study focusing on gesture',
  'clean vector-inspired flat color illustration with dramatic shadow shapes',
  'detailed costume and hair flow illustration study against neutral backdrop',
  'expressive vignette character illustration with moody contrast',
];

const DEFAULT_FRONT_VIEW_VARIATIONS: readonly string[] = [
  'strict front-facing eye-level portrait, symmetrical framing, neutral studio backdrop',
  'front view upper-body shot, 50mm lens, soft butterfly key light',
  'straight-on front view head-and-shoulders pose, calm natural gaze',
  'front view medium shot, balanced fill lighting, crisp fabric and skin detail',
  'centered front-facing turnaround pose, arms relaxed, even wrap-around light',
  'front view studio portrait with subtle silver reflector catchlights',
  'straight front view three-quarter length framing, soft warm neutral gray backdrop',
  'symmetrical front view headshot, natural daylight softness',
  'front-facing posture variation with confident slight chin tilt',
  'clean front turnaround frame ready for character reference matching',
];

const DEFAULT_PROFILE_VARIATIONS: readonly string[] = [
  'classic three-quarter left turn looking slightly off-camera',
  'clean side profile portrait tracing nose bridge, jawline, and hair flow',
  'three-quarter right angle with crisp hair rim light',
  'over-the-shoulder glance portrait with shallow depth of field',
  '45-degree turnaround pose showing natural silhouette balance',
  'low-angle three-quarter heroic framing, clean sky or studio sweep',
  'relaxed contrapposto three-quarter standing pose',
  'profile silhouette against soft sunlit studio backdrop',
  'walking mid-turn three-quarter angle with natural movement in hair',
  'right-facing studio turnaround study with balanced key and rim light',
];

const DEFAULT_CLOSEUP_VARIATIONS: readonly string[] = [
  'tight 85mm close-up portrait capturing subtle eye catchlights and genuine warmth',
  'serene contemplative close-up expression in soft north window light',
  'confident understated smile close-up with natural skin texture',
  'editorial beauty close-up with gentle golden side light across cheekbones',
  'candid laughing moment close-up framed slightly off-center',
  'focused determined gaze close-up with dramatic chiaroscuro falloff',
  'soft backlit hair-glow close-up framing shoulders and face',
  'curious tilted-head close-up portrait on muted stone tone',
  'crisp studio beauty macro close-up highlighting freckles and hair strands',
  'intimate twilight close-up with cool ambient fill and warm key tone',
];

const DEFAULT_SCENE_VARIATIONS: readonly string[] = [
  'golden-hour outdoor cafe terrace with gentle depth of field',
  'minimalist sunlit loft interior near floor-to-ceiling sheer windows',
  'breezy coastal boardwalk at late afternoon with natural movement',
  'quiet botanical conservatory bathed in dappled leaf shadows',
  'modern gallery hallway with clean architectural lines and soft skylight',
  'autumn tree-lined avenue with warm amber rim light',
  'clean minimalist studio cyclorama full-body editorial stance',
  'twilight city overlook with subtle warm bokeh in the distance',
  'cozy bookstore aisle with warm tungsten reading light',
  'open windy meadow under soft overcast afternoon sky',
];

const DEFAULT_GENERIC_VARIATIONS: readonly string[] = [
  'balanced eye-level hero framing, crisp directional key light',
  'subtle 30-degree left angle with rich micro-texture and clean shadows',
  'intimate close detail crop emphasizing surface craftsmanship',
  'elevated three-quarter perspective against clean studio tone',
  'dramatic moody side lighting with deep shadow contrast',
  'soft sunlit editorial environment with natural shallow depth of field',
  'minimalist high-key composition with generous breathing room',
  'warm golden-hour natural illumination with gentle atmospheric haze',
  'clean overhead flat-lay perspective with deliberate geometry',
  'crisp twilight ambiance balancing cool sky fill and warm accents',
];

function pickVariationPoolForClause(labelAndDesc: string): readonly string[] {
  const lower = labelAndDesc.toLowerCase();
  if (/(illustrat|sketch|concept\s*art|anime|comic|painting|draw|line\s*art|cartoon)/i.test(lower)) {
    return DEFAULT_ILLUSTRATION_VARIATIONS;
  }
  if (/(front\s*view|frontal|straight[\s-]*on|head[\s-]*on|turnaround)/i.test(lower)) {
    return DEFAULT_FRONT_VIEW_VARIATIONS;
  }
  if (/(profile|side\s*view|three[\s-]*quarter|3\/4|back\s*view|silhouette)/i.test(lower)) {
    return DEFAULT_PROFILE_VARIATIONS;
  }
  if (/(close[\s-]*up|headshot|macro|expression|emotion|beauty|face)/i.test(lower)) {
    return DEFAULT_CLOSEUP_VARIATIONS;
  }
  if (/(scene|lifestyle|full[\s-]*body|outdoor|street|interior|enviro|action|pose)/i.test(lower)) {
    return DEFAULT_SCENE_VARIATIONS;
  }
  return DEFAULT_GENERIC_VARIATIONS;
}

function inferAspectRatioFromText(text: string): AiWorkflowAspectRatio {
  const lower = text.toLowerCase();
  if (/(16:9|widescreen|landscape|cinematic|banner|wide\s+aerial|exterior|scenic)/i.test(lower)) {
    return '16:9';
  }
  if (/(9:16|vertical|reel|story|full[\s-]*body\s+standing)/i.test(lower)) {
    return '9:16';
  }
  if (/(portrait|close[\s-]*up|headshot|character|woman|man|person|model|fashion|lookbook)/i.test(lower)) {
    return '3:4';
  }
  if (/(4:3|editorial|catalog)/i.test(lower)) {
    return '4:3';
  }
  return '1:1';
}

function titleCaseLabel(raw: string): string {
  const cleaned = raw
    .replace(/\b(?:of|about|the|character|subject|images?|photos?|shots?|renders?|pictures?|frames?|are|is)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Visual Stage';
  return cleaned
    .split(/\s+/)
    .slice(0, 5)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function detectTotalTargetImages(prompt: string): number {
  const explicitMatch = prompt.match(
    /(?:generate|create|make|build|produce|render|edit|batch)\s+(?:a\s+(?:gallery|set|dataset|collection)\s+of\s+)?(\d{1,3})\s*(?:images?|photos?|shots?|renders?|pictures?|edits?|frames?)/i
  ) || prompt.match(/^(\d{1,3})\s*(?:images?|photos?|shots?|renders?|pictures?|edits?|frames?)\b/i);

  if (explicitMatch) {
    return clampWorkflowCount(Number(explicitMatch[1]));
  }

  const anyCountMatch = prompt.match(/\b(\d{1,3})\s*(?:images?|photos?|shots?|renders?|pictures?|edits?)\b/i);
  if (anyCountMatch) {
    return clampWorkflowCount(Number(anyCountMatch[1]));
  }

  return DEFAULT_WORKFLOW_TOTAL_IMAGES;
}

function extractSubjectAnchor(prompt: string): string {
  const trimmed = prompt.trim();
  if (!trimmed) return 'main subject';

  // Prefer clause between "about/of/featuring <subject>" and the first stage/clause delimiter
  const subjectMatch = trimmed.match(
    /(?:about|of|featuring|for|showing|starring)\s+([^,;:.]+?)(?=(?:\s+(?:the\s+)?(?:first|next|then|remaining|last|final|images?\s*\d|with\s+first|where\b)|[,;:.]|$))/i
  );

  let rawSubject = subjectMatch?.[1]?.trim() || '';
  if (!rawSubject) {
    rawSubject = trimmed
      .replace(
        /^(?:generate|create|make|build|produce|render|edit)\s+(?:\d+\s*)?(?:images?|photos?|shots?|renders?|pictures?|edits?)?\s*(?:of|about|for)?\s*/i,
        ''
      )
      .split(/[,;:.]|(?:\s+(?:the\s+)?first\s+\d+)/i)[0]
      .trim();
  }

  rawSubject = rawSubject
    .replace(/^(?:images?|photos?|shots?|consistent\s+photos?\s+from)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (rawSubject.length > 120) {
    rawSubject = rawSubject.slice(0, 120).trim();
  }

  return rawSubject || 'the primary subject';
}

interface ParsedRawStageClause {
  title: string;
  rawDescription: string;
  count: number;
  operation: AiWorkflowStageOperation;
  aspectRatio: AiWorkflowAspectRatio;
}

function parseExplicitStageClauses(
  prompt: string,
  defaultOperation: AiWorkflowStageOperation
): { clauses: ParsedRawStageClause[]; hasAndSoOn: boolean } {
  const hasAndSoOn = /\b(?:and\s+so\s+on|etc\.?|and\s+more|and\s+similar|remaining|rest\s+are)\b/i.test(
    prompt
  );

  // Match ordinal / range / count patterns cleanly in natural order:
  // Examples:
  // "the first 10 images are illustration images about the character"
  // "and the next 10 to 20 images are front view of the character"
  // "next 4 cozy timber interior living shots"
  // "final 10 are full-body daylight scenes"
  const clauseRegex =
    /(?:\b(?:the\s+)?(first|next|remaining|last|final)\s+(\d{1,3})(?:\s*(?:to|-|–)\s*(\d{1,3}))?|\b(?:images?|shots?|photos?|frames?)\s*(\d{1,3})\s*(?:to|-|–)\s*(\d{1,3}))\s*(?:images?|photos?|shots?|renders?|pictures?|edits?|frames?)?\s*(?:are|is|should\s+be|will\s+be|as|:|-)?\s*([^,;.]+?)(?=(?:\s*(?:[,;.]|\band\s+(?:the\s+)?(?:next|last|final|remaining|so\s+on)\b|\bthen\b|\bfollowed\s+by\b|\band\s+etc\b)|$))/gi;

  const clauses: ParsedRawStageClause[] = [];
  let runningEnd = 0;

  let match: RegExpExecArray | null;
  while ((match = clauseRegex.exec(prompt)) !== null) {
    const keyword = (match[1] || '').toLowerCase();
    const numA = Number(match[2] || match[4]);
    const numB = match[3] || match[5] ? Number(match[3] || match[5]) : null;
    let desc = (match[6] || '').trim();

    if (!desc || /^(?:and\s+)?so\s+on$/i.test(desc)) continue;

    // Strip any embedded trailing "and the next..." if sentence lacked comma
    desc = desc
      .replace(/\s*\band\s+(?:so\s+on|etc\.?)\s*$/i, '')
      .trim();
    if (!desc) continue;

    let count = numA;
    if (numB !== null && numB > numA) {
      // Handle both "images 11 to 20" (10 items) and "next 10 to 20" after "first 10" (10 items = slots 10..20)
      if (keyword === 'next' && runningEnd > 0 && Math.abs(numA - runningEnd) <= 2) {
        count = Math.max(1, numB - runningEnd);
      } else if (!keyword || numA === runningEnd + 1) {
        count = Math.max(1, numB - numA + 1);
      } else {
        // Range like "10 to 20 images" standalone -> midpoint or span
        count = Math.max(1, Math.round((numA + numB) / 2));
      }
    }

    count = clampWorkflowCount(count);
    runningEnd += count;

    const op: AiWorkflowStageOperation = /\b(?:edit|restyle|swap|modify|transform|retouch|change)\b/i.test(
      desc
    )
      ? 'edit'
      : defaultOperation;

    clauses.push({
      title: titleCaseLabel(desc),
      rawDescription: desc,
      count,
      operation: op,
      aspectRatio: inferAspectRatioFromText(desc),
    });
  }

  return { clauses, hasAndSoOn };
}

function buildComplementaryStagesForSubject(
  subjectAnchor: string,
  remainingCount: number,
  existingTitles: string[],
  defaultOperation: AiWorkflowStageOperation
): ParsedRawStageClause[] {
  if (remainingCount <= 0) return [];

  const lowerSubject = `${subjectAnchor} ${existingTitles.join(' ')}`.toLowerCase();
  const isCharacterSubject =
    /(woman|man|girl|boy|character|person|model|portrait|hero|heroine|fighter|princess|wizard|knight)/i.test(
      lowerSubject
    );
  const isProductSubject =
    /(product|headphone|bottle|watch|shoe|sneaker|bag|lamp|camera|gadget|chair|phone)/i.test(
      lowerSubject
    );

  const candidateStages: Array<{ title: string; desc: string; aspect: AiWorkflowAspectRatio }> =
    isCharacterSubject
      ? [
          {
            title: 'Illustration Concepts',
            desc: 'digital illustration concept art of the character showing silhouette, hair, and outfit personality',
            aspect: '3:4',
          },
          {
            title: 'Front View Turnaround',
            desc: 'clean front view turnaround portrait with balanced studio lighting and clear facial details',
            aspect: '3:4',
          },
          {
            title: '3/4 & Side Profiles',
            desc: 'three-quarter and side profile turnaround views preserving facial features and hair',
            aspect: '3:4',
          },
          {
            title: 'Expressive Close-Ups',
            desc: 'intimate close-up portrait expressions in varied soft daylight and editorial lighting',
            aspect: '3:4',
          },
          {
            title: 'Editorial Lifestyle Scenes',
            desc: 'full-body atmospheric lifestyle and candid scenes in natural environments',
            aspect: '3:4',
          },
        ]
      : isProductSubject
        ? [
            {
              title: 'Clean Studio Angles',
              desc: 'clean commercial studio cyclorama views from hero 3/4, front, and elevated angles',
              aspect: '1:1',
            },
            {
              title: 'Macro Texture Details',
              desc: 'sharp macro close-up details showcasing surface finishes, edges, and materials',
              aspect: '4:3',
            },
            {
              title: 'Daylight Lifestyle Scenes',
              desc: 'editorial daylight lifestyle compositions integrating the product naturally in real spaces',
              aspect: '4:3',
            },
            {
              title: 'Dramatic Mood Lighting',
              desc: 'dramatic twilight and dramatic rim-lit hero shots for banner campaigns',
              aspect: '16:9',
            },
          ]
        : [
            {
              title: 'Primary Establishing Views',
              desc: 'crisp establishing hero views capturing key identity and balanced composition',
              aspect: inferAspectRatioFromText(lowerSubject),
            },
            {
              title: 'Detail & Close Studies',
              desc: 'focused close-up framing highlighting surface textures and lighting falloff',
              aspect: inferAspectRatioFromText(lowerSubject),
            },
            {
              title: 'Alternate Angles & Mood',
              desc: 'alternate dynamic camera perspectives and subtle atmospheric time-of-day shifts',
              aspect: inferAspectRatioFromText(lowerSubject),
            },
            {
              title: 'Environmental Editorial Frames',
              desc: 'wide contextual scenes placing the subject inside rich cohesive surroundings',
              aspect: '16:9',
            },
          ];

  const existingJoined = existingTitles.join(' | ').toLowerCase();
  const unused = candidateStages.filter((cand) => {
    const key = cand.title.toLowerCase().split(/\s+/)[0];
    if (cand.title.toLowerCase().includes('illustration') && existingJoined.includes('illustrat')) {
      return false;
    }
    if (cand.title.toLowerCase().includes('front view') && existingJoined.includes('front')) {
      return false;
    }
    if (existingJoined.includes(key) && key.length > 4) {
      return false;
    }
    return true;
  });

  const pool = unused.length > 0 ? unused : candidateStages.slice(-3);

  // Split remainingCount cleanly into 1..3 stages depending on size
  const bucketCount = remainingCount >= 18 ? Math.min(3, pool.length) : remainingCount >= 8 ? Math.min(2, pool.length) : 1;
  const chosen = pool.slice(0, bucketCount);

  const baseEach = Math.floor(remainingCount / chosen.length);
  let remainder = remainingCount % chosen.length;

  return chosen.map((stageDef) => {
    const alloc = baseEach + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    return {
      title: stageDef.title,
      rawDescription: stageDef.desc,
      count: Math.max(1, alloc),
      operation: defaultOperation,
      aspectRatio: stageDef.aspect,
    };
  });
}

function finalizeWorkflowStages(
  rawStages: ParsedRawStageClause[],
  subjectAnchor: string,
  totalTarget: number
): AiWorkflowStage[] {
  const list = rawStages.slice(0, 12);
  let currentSum = list.reduce((acc, s) => acc + s.count, 0);

  if (currentSum > totalTarget && list.length > 0) {
    // Proportionally scale down while keeping at least 1 per stage
    const scaled = list.map((s) => Math.max(1, Math.round((s.count / currentSum) * totalTarget)));
    let scaledSum = scaled.reduce((a, b) => a + b, 0);
    let idx = scaled.length - 1;
    while (scaledSum > totalTarget && idx >= 0) {
      if (scaled[idx] > 1) {
        scaled[idx] -= 1;
        scaledSum -= 1;
      } else {
        idx -= 1;
      }
    }
    while (scaledSum < totalTarget && scaled.length > 0) {
      scaled[scaled.length - 1] += 1;
      scaledSum += 1;
    }
    list.forEach((s, i) => {
      s.count = scaled[i];
    });
    currentSum = scaledSum;
  }

  if (currentSum < totalTarget && list.length > 0) {
    list[list.length - 1].count += totalTarget - currentSum;
  }

  return list.map((stage, idx) => {
    const cleanSubject = subjectAnchor.trim();
    const hasSubjectInDesc = cleanSubject
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3)
      .some((token) => stage.rawDescription.toLowerCase().includes(token));

    const promptTemplate = hasSubjectInDesc
      ? stage.rawDescription
      : stage.operation === 'edit'
        ? `${stage.rawDescription} while preserving ${cleanSubject} identity and lighting consistency`
        : `${cleanSubject}, ${stage.rawDescription}`;

    const folderNum = String(idx + 1).padStart(2, '0');
    const folderSlug = `${folderNum}-${slugifySegment(stage.title, `stage-${idx + 1}`)}`;

    return {
      id: `wf-stage-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
      title: stage.title,
      folderSlug,
      count: clampWorkflowCount(stage.count),
      operation: stage.operation,
      promptTemplate: promptTemplate.trim(),
      negativePrompt: 'lowres, deformed, blurry, watermark, text, extra limbs, distorted face',
      aspectRatio: stage.aspectRatio,
      variationHints: [...pickVariationPoolForClause(`${stage.title} ${stage.rawDescription}`)],
    };
  });
}

export function compileWorkflowPromptFallback(
  briefPrompt: string,
  options?: {
    consistencyMode?: AiWorkflowConsistencyMode;
    hasReferenceImage?: boolean;
  }
): AiGalleryWorkflowPlan {
  const cleanPrompt = briefPrompt.trim();
  const hasRef = Boolean(options?.hasReferenceImage);
  const totalTargetImages = detectTotalTargetImages(cleanPrompt);
  const subjectAnchor = extractSubjectAnchor(cleanPrompt);

  const isEditPrompt =
    hasRef ||
    options?.consistencyMode === 'reference-edit' ||
    /\b(?:edit|transform|restyle|from\s+(?:the\s+)?reference|preserve\s+face|wardrobe\s+swap)\b/i.test(
      cleanPrompt
    );

  const consistencyMode: AiWorkflowConsistencyMode =
    options?.consistencyMode ??
    (hasRef
      ? 'reference-edit'
      : isEditPrompt
        ? 'reference-edit'
        : /(character|woman|man|person|model|turnaround|consistent)/i.test(cleanPrompt)
          ? 'chain-first-output'
          : 'prompt-only');

  const defaultOperation: AiWorkflowStageOperation =
    consistencyMode === 'reference-edit' ? 'edit' : 'generate';

  const { clauses } = parseExplicitStageClauses(cleanPrompt, defaultOperation);

  let rawStages: ParsedRawStageClause[] = [...clauses];

  const assignedCount = rawStages.reduce((sum, c) => sum + c.count, 0);

  if (rawStages.length === 0) {
    rawStages = buildComplementaryStagesForSubject(
      subjectAnchor,
      totalTargetImages,
      [],
      defaultOperation
    );
  } else if (assignedCount < totalTargetImages) {
    const remaining = totalTargetImages - assignedCount;
    const fillerStages = buildComplementaryStagesForSubject(
      subjectAnchor,
      remaining,
      rawStages.map((s) => s.title),
      defaultOperation
    );
    rawStages = [...rawStages, ...fillerStages];
  }

  const stages = finalizeWorkflowStages(rawStages, subjectAnchor, totalTargetImages);
  const resolvedTotal = stages.reduce((sum, s) => sum + s.count, 0);

  return {
    id: `wf-plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    briefPrompt: cleanPrompt,
    galleryTitle: `${titleCaseLabel(subjectAnchor)} (${resolvedTotal} Images)`,
    subjectAnchor,
    totalTargetImages: resolvedTotal,
    consistencyMode,
    stages,
    plannerSource: 'Offline Pattern Compiler',
    createdAt: Date.now(),
  };
}

export function buildWorkflowPlannerSystemInstruction(): string {
  return [
    'You are an automated visual production workflow planner.',
    'Convert the user gallery brief into a concrete JSON workflow plan of ordered stages whose counts sum EXACTLY to the requested total image count (capped at 100).',
    'Output STRICT JSON ONLY with this shape:',
    '{',
    '  "galleryTitle": "string",',
    '  "subjectAnchor": "concise visual DNA description of subject/character/product kept consistent across stages",',
    '  "totalTargetImages": number,',
    '  "stages": [',
    '    {',
    '      "title": "short stage name (2-5 words)",',
    '      "count": number,',
    '      "operation": "generate" | "edit",',
    '      "aspectRatio": "1:1" | "3:4" | "4:3" | "16:9" | "9:16",',
    '      "promptTemplate": "vivid visual prompt for this stage anchored to subjectAnchor",',
    '      "negativePrompt": "optional negative prompt",',
    '      "variationHints": ["distinct angle/lighting/mood cue 1", "...up to 10 cues"]',
    '    }',
    '  ]',
    '}',
    'If the user specifies "and so on" or fewer stage counts than the total target count, invent logical complementary stages so the stage counts sum strictly to totalTargetImages.',
  ].join('\n');
}

export function parseAiWorkflowPlanJson(
  rawText: string,
  briefPrompt: string,
  options?: {
    consistencyMode?: AiWorkflowConsistencyMode;
    hasReferenceImage?: boolean;
    plannerSource?: string;
  }
): AiGalleryWorkflowPlan {
  const fallback = compileWorkflowPromptFallback(briefPrompt, options);
  const trimmed = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as Record<string, any>;
    if (!Array.isArray(parsed.stages) || parsed.stages.length === 0) {
      return fallback;
    }

    const totalTarget = clampWorkflowCount(
      typeof parsed.totalTargetImages === 'number' && parsed.totalTargetImages > 0
        ? parsed.totalTargetImages
        : fallback.totalTargetImages
    );

    const subjectAnchor =
      typeof parsed.subjectAnchor === 'string' && parsed.subjectAnchor.trim()
        ? parsed.subjectAnchor.trim().slice(0, 140)
        : fallback.subjectAnchor;

    const rawStages: ParsedRawStageClause[] = parsed.stages
      .slice(0, 12)
      .map((entry: any, idx: number) => {
        const title =
          typeof entry?.title === 'string' && entry.title.trim()
            ? entry.title.trim().slice(0, 48)
            : `Stage ${idx + 1}`;
        const rawDescription =
          typeof entry?.promptTemplate === 'string' && entry.promptTemplate.trim()
            ? entry.promptTemplate.trim()
            : title;
        const aspect: AiWorkflowAspectRatio =
          entry?.aspectRatio === '1:1' ||
          entry?.aspectRatio === '3:4' ||
          entry?.aspectRatio === '4:3' ||
          entry?.aspectRatio === '16:9' ||
          entry?.aspectRatio === '9:16'
            ? entry.aspectRatio
            : inferAspectRatioFromText(`${title} ${rawDescription}`);
        const op: AiWorkflowStageOperation =
          entry?.operation === 'edit' ? 'edit' : fallback.consistencyMode === 'reference-edit' ? 'edit' : 'generate';

        return {
          title,
          rawDescription,
          count: clampWorkflowCount(Number(entry?.count) || 4),
          operation: op,
          aspectRatio: aspect,
        };
      });

    const stages = finalizeWorkflowStages(rawStages, subjectAnchor, totalTarget).map((stage, idx) => {
      const llmHints = Array.isArray(parsed.stages[idx]?.variationHints)
        ? parsed.stages[idx].variationHints
            .filter((h: unknown): h is string => typeof h === 'string' && h.trim().length > 0)
            .map((h: string) => h.trim())
            .slice(0, 12)
        : [];
      const llmNeg =
        typeof parsed.stages[idx]?.negativePrompt === 'string' &&
        parsed.stages[idx].negativePrompt.trim()
          ? parsed.stages[idx].negativePrompt.trim()
          : stage.negativePrompt;

      return {
        ...stage,
        negativePrompt: llmNeg,
        variationHints: llmHints.length > 0 ? llmHints : stage.variationHints,
      };
    });

    const resolvedTotal = stages.reduce((sum, s) => sum + s.count, 0);
    return {
      id: fallback.id,
      briefPrompt: briefPrompt.trim(),
      galleryTitle:
        typeof parsed.galleryTitle === 'string' && parsed.galleryTitle.trim()
          ? parsed.galleryTitle.trim().slice(0, 72)
          : fallback.galleryTitle,
      subjectAnchor,
      totalTargetImages: resolvedTotal,
      consistencyMode: fallback.consistencyMode,
      stages,
      plannerSource: options?.plannerSource || 'AI Planner',
      createdAt: Date.now(),
    };
  } catch {
    return fallback;
  }
}

export async function planGalleryWorkflowWithLlm(
  llmSettings: CustomLlmSettings,
  briefPrompt: string,
  options?: {
    consistencyMode?: AiWorkflowConsistencyMode;
    hasReferenceImage?: boolean;
    signal?: AbortSignal;
    onStatus?: (msg: string) => void;
  }
): Promise<AiGalleryWorkflowPlan> {
  const cleanBrief = briefPrompt.trim();
  const fallback = compileWorkflowPromptFallback(cleanBrief, {
    consistencyMode: options?.consistencyMode,
    hasReferenceImage: options?.hasReferenceImage,
  });

  if (!cleanBrief) return fallback;

  const systemPrompt = buildWorkflowPlannerSystemInstruction();
  const userMessage = [
    `User Workflow Brief: ${cleanBrief}`,
    `Consistency Mode: ${fallback.consistencyMode}`,
    options?.hasReferenceImage
      ? 'Reference photo is attached by the user: default stages to "edit" preserving the reference subject.'
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    if (isOnlineLlmProvider(llmSettings.provider)) {
      options?.onStatus?.(`Planning stages with ${getActiveEngineDisplayName(llmSettings)}...`);
      const resp = await fetch('/api/ai/gemini/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'chat',
          model: llmSettings.model || 'gemini-4-hydrogen',
          history: [],
          userText: userMessage,
          userImages: [],
          systemPrompt,
        }),
        signal: options?.signal ?? AbortSignal.timeout(15000),
      });
      if (!resp.ok || !resp.body) {
        return fallback;
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let assembled = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const cleanLine = line.trim();
          if (!cleanLine) continue;
          try {
            const ev = JSON.parse(cleanLine);
            if (ev.type === 'delta' && typeof ev.text === 'string') {
              assembled += ev.text;
            } else if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
              assembled = ev.reply;
            }
          } catch {
            // ignore partial NDJSON lines
          }
        }
      }
      return parseAiWorkflowPlanJson(assembled, cleanBrief, {
        ...options,
        plannerSource: `AI Planner · ${getActiveEngineDisplayName(llmSettings)}`,
      });
    }

    if (usesCustomEndpointLlm(llmSettings.provider)) {
      options?.onStatus?.(`Planning stages with ${getActiveEngineDisplayName(llmSettings)}...`);
      const raw = await runCustomLlmCompletion(llmSettings, {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        temperature: 0.35,
        maxTokens: 1600,
        signal: options?.signal ?? AbortSignal.timeout(15000),
      });
      return parseAiWorkflowPlanJson(raw, cleanBrief, {
        ...options,
        plannerSource: `AI Planner · ${getActiveEngineDisplayName(llmSettings)}`,
      });
    }

    // Built-in: try configured online Gemini briefly only if API key exists, otherwise deterministic instant compiler
    const onlineStatus = await fetchOnlineGeminiVisionStatus(options?.signal).catch(() => ({
      configured: false,
      models: [],
    }));
    if (onlineStatus.configured) {
      options?.onStatus?.('Planning stages with Gemini 4 Hydrogen...');
      const resp = await fetch('/api/ai/gemini/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'chat',
          model: 'gemini-4-hydrogen',
          history: [],
          userText: userMessage,
          userImages: [],
          systemPrompt,
        }),
        signal: options?.signal ?? AbortSignal.timeout(15000),
      });
      if (resp.ok && resp.body) {
        const text = await resp.text();
        let assembled = '';
        for (const line of text.split('\n')) {
          try {
            const ev = JSON.parse(line.trim());
            if (ev.type === 'delta' && typeof ev.text === 'string') assembled += ev.text;
            if (ev.type === 'done' && typeof ev.reply === 'string' && ev.reply.trim()) {
              assembled = ev.reply;
            }
          } catch {
            // ignore
          }
        }
        if (assembled.trim()) {
          return parseAiWorkflowPlanJson(assembled, cleanBrief, {
            ...options,
            plannerSource: 'AI Planner · Gemini 4 Hydrogen',
          });
        }
      }
    }
  } catch {
    // Graceful instant fallback
  }

  return fallback;
}

export function expandWorkflowPlanToItems(
  plan: AiGalleryWorkflowPlan,
  previousItems?: AiWorkflowStepItem[]
): AiWorkflowStepItem[] {
  const prevByKey = new Map<string, AiWorkflowStepItem>();
  if (previousItems) {
    for (const item of previousItems) {
      prevByKey.set(`${item.stageId}::${item.itemIndexInStage}`, item);
    }
  }

  const expanded: AiWorkflowStepItem[] = [];
  let globalIdx = 0;

  plan.stages.forEach((stage, stageIdx) => {
    const dims = getDimensionsForAspectRatio(stage.aspectRatio);
    const folderSlug = `${String(stageIdx + 1).padStart(2, '0')}-${slugifySegment(
      stage.title,
      `stage-${stageIdx + 1}`
    )}`;
    const hints =
      stage.variationHints.length > 0
        ? stage.variationHints
        : [...pickVariationPoolForClause(`${stage.title} ${stage.promptTemplate}`)];

    for (let i = 0; i < stage.count; i++) {
      if (expanded.length >= MAX_WORKFLOW_TOTAL_IMAGES) break;
      const hint = hints[i % hints.length];
      const shotNumberTag = stage.count > hints.length ? ` (variation ${i + 1})` : '';
      const craftedPrompt = `${stage.promptTemplate.trim()}, ${hint}${shotNumberTag}`
        .replace(/,\s*,+/g, ', ')
        .trim();

      const globalNum = globalIdx + 1;
      const stageShotNum = String(i + 1).padStart(2, '0');
      const paddedGlobal = String(globalNum).padStart(3, '0');
      const filename = `${paddedGlobal}_${folderSlug}_${stageShotNum}.png`;
      const zipPath = `${folderSlug}/${filename}`;

      const prevMatch = prevByKey.get(`${stage.id}::${i}`);
      const canPreserveDone =
        prevMatch &&
        prevMatch.status === 'done' &&
        prevMatch.outputArtifact &&
        prevMatch.prompt === craftedPrompt &&
        prevMatch.operation === stage.operation;

      expanded.push({
        id: `wf-item-${stage.id}-${i + 1}`,
        index: globalIdx,
        globalNumber: globalNum,
        stageId: stage.id,
        stageTitle: stage.title,
        stageIndex: stageIdx,
        itemIndexInStage: i,
        filename,
        zipPath,
        operation: stage.operation,
        prompt: craftedPrompt,
        variationLabel: hint,
        negativePrompt: stage.negativePrompt,
        aspectRatio: stage.aspectRatio,
        width: dims.width,
        height: dims.height,
        status: canPreserveDone ? 'done' : 'pending',
        outputArtifact: canPreserveDone ? prevMatch.outputArtifact : undefined,
        startedAt: canPreserveDone ? prevMatch.startedAt : undefined,
        finishedAt: canPreserveDone ? prevMatch.finishedAt : undefined,
      });

      globalIdx += 1;
    }
  });

  return expanded;
}

export function summarizeWorkflowItems(items: AiWorkflowStepItem[]): AiWorkflowSummary {
  let pending = 0;
  let processing = 0;
  let done = 0;
  let error = 0;

  for (const item of items) {
    if (item.status === 'pending') pending += 1;
    else if (item.status === 'processing') processing += 1;
    else if (item.status === 'done') done += 1;
    else if (item.status === 'error') error += 1;
  }

  const total = items.length;
  const completedPercent = total > 0 ? Math.round(((done + error) / total) * 100) : 0;

  return {
    total,
    pending,
    processing,
    done,
    error,
    completedPercent,
  };
}

export function buildWorkflowStepRequestParams(params: {
  item: AiWorkflowStepItem;
  consistencyMode: AiWorkflowConsistencyMode;
  referenceImageDataUrl?: string;
  anchorOutputDataUrl?: string;
  extraReferences?: ReferenceImageSlot[];
  settings: ImageGenEndpointSettings;
  steps: number;
  cfgScale: number;
  sampler: string;
  denoisingStrength: number;
  baseSeed: number;
}): ImageGenRequestParams {
  const {
    item,
    consistencyMode,
    referenceImageDataUrl,
    anchorOutputDataUrl,
    extraReferences,
    settings,
    steps,
    cfgScale,
    sampler,
    denoisingStrength,
    baseSeed,
  } = params;

  const isOnline = isOnlineImageGenBackend(settings.backend);
  const resolvedSeed = baseSeed >= 0 ? baseSeed + item.index : -1;

  // Determine effective generation vs edit mode & reference image binding
  let effectiveMode: 'txt2img' | 'img2img' = item.operation === 'edit' ? 'img2img' : 'txt2img';
  let activeRefUrl: string | undefined = undefined;

  if (consistencyMode === 'reference-edit' && referenceImageDataUrl) {
    effectiveMode = 'img2img';
    activeRefUrl = referenceImageDataUrl;
  } else if (consistencyMode === 'chain-first-output') {
    if (item.index === 0) {
      effectiveMode = referenceImageDataUrl ? 'img2img' : 'txt2img';
      activeRefUrl = referenceImageDataUrl || undefined;
    } else if (anchorOutputDataUrl) {
      effectiveMode = 'img2img';
      activeRefUrl = anchorOutputDataUrl;
    }
  } else if (item.operation === 'edit' && (referenceImageDataUrl || anchorOutputDataUrl)) {
    effectiveMode = 'img2img';
    activeRefUrl = referenceImageDataUrl || anchorOutputDataUrl;
  }

  const safeExtraRefs: ReferenceImageSlot[] = [...(extraReferences || [])];
  if (
    effectiveMode === 'img2img' &&
    activeRefUrl &&
    consistencyMode === 'chain-first-output' &&
    safeExtraRefs.length === 0
  ) {
    // Anchor identity strength stays cohesive without overfitting background pose
  }

  return {
    mode: effectiveMode,
    img2imgSubMode: 'standard',
    prompt: item.prompt,
    negativePrompt: item.negativePrompt,
    width: item.width,
    height: item.height,
    steps,
    cfgScale,
    sampler,
    seed: resolvedSeed,
    batchCount: 1,
    denoisingStrength:
      consistencyMode === 'chain-first-output' && item.index > 0
        ? Math.max(0.55, Math.min(0.85, denoisingStrength || 0.72))
        : denoisingStrength,
    initImageDataUrl: activeRefUrl,
    ...(safeExtraRefs.length > 0 ? { extraReferences: safeExtraRefs } : {}),
    aspectRatio: isOnline
      ? mapDimensionsToGeminiAspectRatio(item.width, item.height)
      : undefined,
    imageSize: isOnline
      ? selectGeminiTierForDimensions(item.width, item.height, settings.geminiImageSize || '1K')
      : undefined,
    preserveExactResolution: false,
    targetPixelWidth: item.width,
    targetPixelHeight: item.height,
  };
}
