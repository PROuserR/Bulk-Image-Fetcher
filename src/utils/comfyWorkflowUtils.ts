/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { DiscoveredImageGenModel, ImageGenRequestParams } from './localImageGenConfig';

export type ComfyPipelinePreset =
  | 'auto'
  | 'qwen-image'
  | 'flux-unet'
  | 'checkpoint'
  | 'custom-json';

export interface ComfyAutoBindOptions {
  bindPrompts: boolean;
  bindInitImage: boolean;
  bindSamplerAndSeed: boolean;
  bindDimensions: boolean;
  bindModel: boolean;
}

export const DEFAULT_COMFY_AUTO_BIND: ComfyAutoBindOptions = {
  bindPrompts: true,
  bindInitImage: true,
  bindSamplerAndSeed: true,
  bindDimensions: true,
  bindModel: true,
};

export interface ComfyServerCapabilities {
  checkpointModels: string[];
  unetModels: string[];
  unetLoaderModels?: string[];
  diffusionModels?: string[];
  unetWeightDtypes?: string[];
  ggufModels: string[];
  clipModels: string[];
  ggufClipModels?: string[];
  clipHasDeviceInput?: boolean;
  vaeModels: string[];
  samplers: string[];
  schedulers: string[];
  qwenEditNode: 'TextEncodeQwenImageEditPlus' | 'TextEncodeQwenImageEdit' | null;
  hasAuraFlow: boolean;
  hasFluxGuidance: boolean;
  hasReferenceLatent: boolean;
  hasEmptySd3Latent: boolean;
  supportedClipTypes: string[];
}

export interface ComfyBoundNodeRef {
  nodeId: string;
  classType: string;
  field: string;
  title?: string;
}

export interface ComfyWorkflowAnalysis {
  valid: boolean;
  format: 'api' | 'ui-graph' | 'invalid';
  error?: string;
  nodeCount: number;
  hasPlaceholders: boolean;
  positiveNodes: ComfyBoundNodeRef[];
  negativeNodes: ComfyBoundNodeRef[];
  loadImageNodes: ComfyBoundNodeRef[];
  samplerNodes: ComfyBoundNodeRef[];
  latentNodes: ComfyBoundNodeRef[];
  modelNodes: ComfyBoundNodeRef[];
  seedNodes: ComfyBoundNodeRef[];
}

export interface SavedComfyWorkflowPreset {
  id: string;
  name: string;
  workflowJson: string;
  updatedAt: number;
}

export type QuickEditCategory = 'all' | 'cleanup' | 'cutout' | 'relight';

export interface QuickEditPreset {
  id: string;
  label: string;
  category: Exclude<QuickEditCategory, 'all'>;
  hint: string;
  prompt: string;
  negativePrompt?: string;
}

export const SAVED_COMFY_WORKFLOWS_KEY = 'uip_saved_comfy_workflows_v1';

export const COMFY_CAPS_CACHE_KEY = 'uip_comfy_capabilities_cache_v1';

export const COMFY_PROBE_NODE_NAMES = [
  'CheckpointLoaderSimple',
  'KSampler',
  'UNETLoader',
  'UnetLoaderGGUF',
  'DiffusionModelLoader',
  'CLIPLoader',
  'DualCLIPLoader',
  'CLIPLoaderGGUF',
  'DualCLIPLoaderGGUF',
  'VAELoader',
  'TextEncodeQwenImageEditPlus',
  'TextEncodeQwenImageEdit',
  'ModelSamplingAuraFlow',
  'FluxGuidance',
  'ReferenceLatent',
  'EmptySD3LatentImage',
] as const;

export const COMFY_PIPELINE_OPTIONS: Array<{
  id: ComfyPipelinePreset;
  label: string;
  hint: string;
}> = [
  {
    id: 'auto',
    label: 'Auto-Detect',
    hint: 'Picks Qwen, Flux, or Checkpoint from your selected model',
  },
  {
    id: 'qwen-image',
    label: 'Qwen 2.1 / Image',
    hint: 'UNET + Qwen CLIP + VAE · native Txt2Img & Edit without JSON',
  },
  {
    id: 'flux-unet',
    label: 'Flux / UNET',
    hint: 'UNET + CLIP + VAE + FluxGuidance',
  },
  {
    id: 'checkpoint',
    label: 'SD Checkpoint',
    hint: 'Standard CheckpointLoaderSimple (SD1.5 / SDXL)',
  },
  {
    id: 'custom-json',
    label: 'Custom JSON',
    hint: 'Drop any ComfyUI API workflow JSON & drive it from the UI',
  },
];

export const QUICK_EDIT_CATEGORIES: Array<{ id: QuickEditCategory; label: string }> = [
  { id: 'all', label: 'All Edits' },
  { id: 'cleanup', label: 'Cleanup & Restore' },
  { id: 'cutout', label: 'Subject & BG' },
  { id: 'relight', label: 'Relight & Swap' },
];

export const QUICK_EDIT_PRESETS: QuickEditPreset[] = [
  // ---------------- Cleanup & Restore (Qwen 2.1 Work-Order Structure) ----------------
  {
    id: 'remove-watermark',
    label: 'Remove Watermark',
    category: 'cleanup',
    hint: 'Surgically erases corner logos, text stamps, and watermarks while reconstructing background texture.',
    prompt:
      'Remove all text watermarks, corner logos, and semi-transparent watermark overlays from the image. Seamlessly reconstruct the underlying background texture, surface grain, and lighting where the watermark was located. Keep the subject identity, composition, and everything else strictly unchanged.',
    negativePrompt: 'watermark, text stamp, logo, blurry patch, smeared smudge',
  },
  {
    id: 'upscale-resolution',
    label: 'Upscale & Sharpen',
    category: 'cleanup',
    hint: 'Increases perceived resolution and refines micro-textures without altering identity or layout.',
    prompt:
      'Increase image clarity and refine high-frequency micro-details across skin, eyes, hair strands, fabric weaves, and architectural edges. Eliminate blur, compression blocks, and noise while strictly preserving the original composition, color balance, and facial identity with zero structural alterations.',
    negativePrompt: 'blurry, low-res, JPEG artifacts, plastic skin, altered face',
  },
  {
    id: 'remove-object',
    label: 'Remove Clutter',
    category: 'cleanup',
    hint: 'Removes distracting background passersby, cables, or clutter and inpaints seamless surroundings.',
    prompt:
      'Remove unwanted background people, stray power lines, and distracting clutter objects from the frame. Seamlessly reconstruct the clean background geometry, lighting, and surface textures behind them. Keep the main subject and foreground framing completely unchanged.',
    negativePrompt: 'ghosting, distorted background, smear, leftover shadow',
  },
  {
    id: 'restore-old-photo',
    label: 'Restore Old Photo',
    category: 'cleanup',
    hint: 'Repairs scratches, creases, stains, and faded focus on vintage prints.',
    prompt:
      'Restore this damaged vintage photograph by removing all scratches, dust specks, fold creases, and water stains. Recover natural crisp facial features and realistic tonal depth while keeping the subject identity, pose, and period composition strictly unchanged.',
    negativePrompt: 'scratches, creases, faded haze, plastic AI smoothing',
  },
  {
    id: 'remove-glare',
    label: 'Remove Glare',
    category: 'cleanup',
    hint: 'Eliminates harsh glass reflections, specular hotspots, and lens haze.',
    prompt:
      'Remove harsh glass glare, specular flash hotspots, and window reflections across the image while recovering crisp natural details underneath. Keep natural colors, contrast, and scene structure strictly unchanged.',
    negativePrompt: 'blown highlights, lens flare, hazy wash',
  },
  {
    id: 'colorize-photo',
    label: 'Colorize B&W',
    category: 'cleanup',
    hint: 'Adds true-to-life natural color to monochrome photographs while keeping grain and lighting.',
    prompt:
      'Colorize this black-and-white photograph with realistic, natural skin tones, authentic fabric hues, foliage, and balanced ambient daylight. Preserve original film grain, shadows, highlights, and every structural detail completely unchanged.',
    negativePrompt: 'washed out sepia, oversaturated neon, blotchy color bleed',
  },

  // ---------------- Subject & Background Isolation ----------------
  {
    id: 'extract-subject',
    label: 'Extract Main Subject',
    category: 'cutout',
    hint: 'Isolates the primary subject cleanly on pure solid white with crisp hair and edge preservation.',
    prompt:
      'Isolate the main foreground subject cleanly from the background and place it on a pure solid seamless white studio background, preserving fine edge details such as stray hair and fabric contours. Keep the subject appearance, lighting, and proportions completely unchanged.',
    negativePrompt: 'background clutter, jagged cutout halo, altered pose',
  },
  {
    id: 'alpha-cutout',
    label: 'Transparent Cutout',
    category: 'cutout',
    hint: 'Qwen 2.1 alpha-ready subject isolation removing background and cast shadows cleanly.',
    prompt:
      'Extract only the primary subject onto an isolated clean transparent-ready backdrop (alpha cutout style) with razor-sharp edge separation and intact fine hair detail. Remove the entire original environment and cast background shadows while keeping the subject strictly unchanged.',
    negativePrompt: 'drop shadow, patterned backdrop, edge fringing',
  },
  {
    id: 'clean-backdrop',
    label: 'Clean Studio Backdrop',
    category: 'cutout',
    hint: 'Places the subject in front of a seamless soft-lit studio sweep with grounded shadow.',
    prompt:
      'Place the main subject against a clean seamless neutral studio cyclorama backdrop with soft directional rim lighting and a subtle grounded contact shadow. Keep the subject identity, clothing, and pose completely unchanged.',
    negativePrompt: 'cluttered background, harsh cutout border',
  },
  {
    id: 'shallow-bokeh',
    label: 'DSLR f/1.4 Bokeh',
    category: 'cutout',
    hint: 'Keeps the subject tack-sharp and melts the background into smooth optical lens blur.',
    prompt:
      'Keep the main foreground subject tack-sharp and transform the background into smooth optical 85mm f/1.4 shallow depth-of-field lens bokeh with gentle circular highlights. Keep subject identity, colors, and composition strictly unchanged.',
    negativePrompt: 'blurry foreground subject, artificial halo',
  },

  // ---------------- Relight, Text & Wardrobe Transform ----------------
  {
    id: 'relight-golden',
    label: 'Golden Hour Relight',
    category: 'relight',
    hint: 'Bathes the scene in warm golden hour sunlight while locking subject pose and framing.',
    prompt:
      'Relight the scene with warm golden hour sunlight entering from the side, casting natural soft shadows and amber rim highlights. Keep the subject identity, expression, clothing, and camera framing completely unchanged.',
  },
  {
    id: 'night-neon',
    label: 'Night Neon Scene',
    category: 'relight',
    hint: 'Shifts ambience to evening rain-lit neon cyan and amber reflections.',
    prompt:
      'Convert the environment lighting into an atmospheric night scene illuminated by soft cyan and warm amber practical neon reflections. Preserve the subject pose, facial identity, and key structural details strictly unchanged.',
  },
  {
    id: 'cinematic-grade',
    label: '35mm Film Look',
    category: 'relight',
    hint: 'Applies moody 35mm cinema shadow roll-off and rich filmic contrast.',
    prompt:
      'Transform the lighting and tonal atmosphere into a moody 35mm cinema still with deep shadow roll-off, warm highlights, and fine organic grain. Maintain the exact subject identity and composition unchanged.',
  },
  {
    id: 'replace-text',
    label: 'Edit / Replace Text',
    category: 'relight',
    hint: 'Bilingual typography swap matching original surface texture and 3D perspective.',
    prompt:
      "Replace the visible text '[OLD TEXT]' with '[NEW TEXT]', matching the exact original font style, color, material texture, and perspective alignment. Keep the rest of the image strictly unchanged.",
  },
  {
    id: 'swap-outfit',
    label: 'Swap Outfit',
    category: 'relight',
    hint: 'Changes attire cleanly while locking face, hair, posture, and background.',
    prompt:
      'Change the subject clothing into a tailored charcoal wool blazer over a crisp white shirt that drapes naturally to their pose and ambient lighting. Keep face, hair, hands, body pose, and background completely unchanged.',
  },
  {
    id: 'swap-outfit-shoes-refs',
    label: 'Swap Outfit & Shoes (Multi-Ref)',
    category: 'relight',
    hint: 'Dresses the person in Image 1 with the outfit from Image 2 and shoes from Image 3.',
    prompt:
      "Dress the person from image 1 in the complete outfit shown in image 2 and the shoes shown in image 3, fitting garment drape, seams, and footwear perspective naturally to their body pose and ground contact. Keep the person's face, hair, skin tone, hands, body proportions, lighting, and background from image 1 strictly unchanged.",
    negativePrompt: 'mismatched shoes, distorted hands, altered face, floating footwear, blurry fabric',
  },
  {
    id: 'swap-outfit-ref',
    label: 'Transfer Outfit (Ref 2)',
    category: 'relight',
    hint: 'Transfers the garment shown in Reference Image 2 onto the person in Image 1.',
    prompt:
      "Dress the person from image 1 in the outfit shown in image 2, matching natural fabric folds, collar fit, and scene lighting to their exact posture. Keep the subject's face, hair, hands, shoes, and original background from image 1 strictly unchanged.",
    negativePrompt: 'altered face, changed background, smeared clothing texture, extra fingers',
  },
  {
    id: 'swap-shoes-ref',
    label: 'Transfer Shoes (Ref 2)',
    category: 'relight',
    hint: 'Replaces footwear on the person in Image 1 with the shoes shown in Reference Image 2.',
    prompt:
      "Replace the shoes worn by the person in image 1 with the exact footwear design, material, and color shown in image 2, aligned naturally to their feet, ankle angle, and floor shadow. Keep the person's face, outfit, pose, and background from image 1 strictly unchanged.",
    negativePrompt: 'deformed feet, floating shoes, altered trousers or face, mismatched scale',
  },
  {
    id: 'swap-product-bg-refs',
    label: 'Place Subject in BG (Ref 2)',
    category: 'relight',
    hint: 'Composites the main subject from Image 1 cleanly into the background of Image 2.',
    prompt:
      "Place the main subject from image 1 naturally into the environment of image 2, matching directional shadows, color temperature, and scale to the new surroundings. Keep the subject's identity, wardrobe, and fine details from image 1 strictly unchanged.",
    negativePrompt: 'pasted sticker border, mismatched shadow direction, edge halo',
  },
];

export function filterQuickEditPresets(category: QuickEditCategory): QuickEditPreset[] {
  if (category === 'all') return QUICK_EDIT_PRESETS;
  return QUICK_EDIT_PRESETS.filter((preset) => preset.category === category);
}

export function buildQuickEditPresetPromptUpdate(preset: QuickEditPreset): {
  prompt: string;
  negativePrompt?: string;
} {
  return {
    prompt: preset.prompt,
    ...(preset.negativePrompt ? { negativePrompt: preset.negativePrompt } : {}),
  };
}

function extractStringOptions(nodeInfo: any, fieldName: string): string[] {
  const options = nodeInfo?.input?.required?.[fieldName]?.[0];
  if (!Array.isArray(options)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of options) {
    const clean = String(item || '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

function extractOptionalFieldExists(nodeInfo: any, fieldName: string): boolean | undefined {
  if (!nodeInfo?.input) return undefined;
  if (nodeInfo.input.required && fieldName in nodeInfo.input.required) return true;
  if (nodeInfo.input.optional && fieldName in nodeInfo.input.optional) return true;
  return false;
}

export function parseComfyServerCapabilities(objectInfo: unknown): {
  capabilities: ComfyServerCapabilities;
  models: DiscoveredImageGenModel[];
} {
  const root =
    objectInfo && typeof objectInfo === 'object' ? (objectInfo as Record<string, any>) : {};

  const checkpointModels = extractStringOptions(root.CheckpointLoaderSimple, 'ckpt_name');
  const unetLoaderModels = extractStringOptions(root.UNETLoader, 'unet_name');
  const diffusionModels = extractStringOptions(root.DiffusionModelLoader, 'model_name');
  const unetModels = [...unetLoaderModels, ...diffusionModels].filter(
    (v, idx, arr) => arr.indexOf(v) === idx
  );
  const unetWeightDtypes = extractStringOptions(root.UNETLoader, 'weight_dtype');
  const ggufModels = extractStringOptions(root.UnetLoaderGGUF, 'unet_name');
  const ggufClipModels = [
    ...extractStringOptions(root.CLIPLoaderGGUF, 'clip_name'),
    ...extractStringOptions(root.DualCLIPLoaderGGUF, 'clip_name1'),
    ...extractStringOptions(root.DualCLIPLoaderGGUF, 'clip_name2'),
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);
  const clipModels = [
    ...extractStringOptions(root.CLIPLoader, 'clip_name'),
    ...extractStringOptions(root.DualCLIPLoader, 'clip_name1'),
    ...extractStringOptions(root.DualCLIPLoader, 'clip_name2'),
    ...ggufClipModels,
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);
  const clipHasDeviceInput = extractOptionalFieldExists(root.CLIPLoader, 'device');
  const vaeModels = extractStringOptions(root.VAELoader, 'vae_name');
  const samplers = extractStringOptions(root.KSampler, 'sampler_name');
  const schedulers = extractStringOptions(root.KSampler, 'scheduler');
  const supportedClipTypes = [
    ...extractStringOptions(root.CLIPLoader, 'type'),
    ...extractStringOptions(root.CLIPLoaderGGUF, 'type'),
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);

  const qwenEditNode: ComfyServerCapabilities['qwenEditNode'] =
    root.TextEncodeQwenImageEditPlus
      ? 'TextEncodeQwenImageEditPlus'
      : root.TextEncodeQwenImageEdit
        ? 'TextEncodeQwenImageEdit'
        : null;

  const models: DiscoveredImageGenModel[] = [];
  const seenModelIds = new Set<string>();

  const pushModel = (id: string, badge?: string) => {
    const clean = id.trim();
    if (!clean || seenModelIds.has(clean)) return;
    seenModelIds.add(clean);
    models.push({
      id: clean,
      label: badge ? `${clean} (${badge})` : clean,
    });
  };

  for (const id of unetModels) {
    pushModel(id, /qwen/i.test(id) ? 'Qwen / UNET' : /flux/i.test(id) ? 'Flux / UNET' : 'UNET');
  }
  for (const id of ggufModels) {
    pushModel(id, 'GGUF');
  }
  for (const id of checkpointModels) {
    pushModel(id, unetModels.length > 0 || ggufModels.length > 0 ? 'Checkpoint' : undefined);
  }

  return {
    capabilities: {
      checkpointModels,
      unetModels,
      unetLoaderModels,
      diffusionModels,
      unetWeightDtypes,
      ggufModels,
      clipModels,
      ggufClipModels,
      clipHasDeviceInput,
      vaeModels,
      samplers,
      schedulers,
      qwenEditNode,
      hasAuraFlow: Boolean(root.ModelSamplingAuraFlow),
      hasFluxGuidance: Boolean(root.FluxGuidance),
      hasReferenceLatent: Boolean(root.ReferenceLatent),
      hasEmptySd3Latent: Boolean(root.EmptySD3LatentImage),
      supportedClipTypes,
    },
    models,
  };
}

function getComfyBasename(value: string): string {
  const normalized = String(value || '').trim().replace(/\\/g, '/');
  const parts = normalized.split('/');
  return (parts[parts.length - 1] || normalized).toLowerCase();
}

export function matchComfyOption(requested: string, validList?: string[] | null): string | null {
  if (!Array.isArray(validList) || validList.length === 0) return null;
  const clean = String(requested || '').trim();
  if (!clean) return null;
  if (validList.includes(clean)) return clean;

  const lower = clean.toLowerCase();
  const caseMatch = validList.find((item) => item.toLowerCase() === lower);
  if (caseMatch) return caseMatch;

  const normalized = clean.replace(/\\/g, '/').toLowerCase();
  const slashMatch = validList.find((item) => item.replace(/\\/g, '/').toLowerCase() === normalized);
  if (slashMatch) return slashMatch;

  const reqBase = getComfyBasename(clean);
  if (reqBase) {
    const baseMatch = validList.find((item) => getComfyBasename(item) === reqBase);
    if (baseMatch) return baseMatch;
  }
  return null;
}

export function resolveValidComfyOption(
  requested: string,
  validList?: string[] | null,
  fallbackPredicates?: Array<(item: string) => boolean>
): string {
  const clean = String(requested || '').trim();
  if (!Array.isArray(validList) || validList.length === 0) {
    return clean;
  }
  const matched = matchComfyOption(clean, validList);
  if (matched) return matched;

  if (fallbackPredicates) {
    for (const pred of fallbackPredicates) {
      const hit = validList.find(pred);
      if (hit) return hit;
    }
  }
  return validList[0];
}

export type ComfyModelLoaderType =
  | 'UNETLoader'
  | 'UnetLoaderGGUF'
  | 'DiffusionModelLoader'
  | 'CheckpointLoaderSimple';

export function resolveComfyModelAndLoader(
  requestedModel: string,
  pipeline: Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'> | 'auto',
  capabilities?: Partial<ComfyServerCapabilities> | null
): { modelName: string; loaderType: ComfyModelLoaderType } {
  const clean = String(requestedModel || '').trim();
  const unetLoaderList = capabilities?.unetLoaderModels ?? capabilities?.unetModels ?? [];
  const diffusionList = capabilities?.diffusionModels ?? [];
  const ggufList = capabilities?.ggufModels ?? [];
  const ckptList = capabilities?.checkpointModels ?? [];

  const hasAnyDiscovered =
    unetLoaderList.length > 0 ||
    diffusionList.length > 0 ||
    ggufList.length > 0 ||
    ckptList.length > 0;

  if (!hasAnyDiscovered) {
    if (pipeline === 'checkpoint') {
      return {
        modelName: clean || 'v1-5-pruned-emaonly.safetensors',
        loaderType: 'CheckpointLoaderSimple',
      };
    }
    if (/\.gguf$/i.test(clean)) {
      return { modelName: clean, loaderType: 'UnetLoaderGGUF' };
    }
    return {
      modelName:
        clean ||
        (pipeline === 'qwen-image'
          ? 'qwen_image_edit_fp8_e4m3fn.safetensors'
          : 'flux1-dev.safetensors'),
      loaderType: 'UNETLoader',
    };
  }

  // 1. Try matching requestedModel cleanly against each discovered ComfyUI loader list
  if (clean) {
    if (pipeline === 'checkpoint') {
      const ckptHit = matchComfyOption(clean, ckptList);
      if (ckptHit) return { modelName: ckptHit, loaderType: 'CheckpointLoaderSimple' };
    }

    if (/\.gguf$/i.test(clean)) {
      const ggufHit = matchComfyOption(clean, ggufList);
      if (ggufHit) return { modelName: ggufHit, loaderType: 'UnetLoaderGGUF' };
    }

    const unetHit = matchComfyOption(clean, unetLoaderList);
    if (unetHit) return { modelName: unetHit, loaderType: 'UNETLoader' };

    const diffHit = matchComfyOption(clean, diffusionList);
    if (diffHit) return { modelName: diffHit, loaderType: 'DiffusionModelLoader' };

    const ggufHit = matchComfyOption(clean, ggufList);
    if (ggufHit) return { modelName: ggufHit, loaderType: 'UnetLoaderGGUF' };

    const ckptHit = matchComfyOption(clean, ckptList);
    if (ckptHit) return { modelName: ckptHit, loaderType: 'CheckpointLoaderSimple' };
  }

  // 2. Requested model was empty or missing from server: pick best valid model from server
  const pickMatchingFromBuckets = (pattern: RegExp) => {
    const u = unetLoaderList.find((m) => pattern.test(m));
    if (u) return { modelName: u, loaderType: 'UNETLoader' as const };
    const g = ggufList.find((m) => pattern.test(m));
    if (g) return { modelName: g, loaderType: 'UnetLoaderGGUF' as const };
    const d = diffusionList.find((m) => pattern.test(m));
    if (d) return { modelName: d, loaderType: 'DiffusionModelLoader' as const };
    const c = ckptList.find((m) => pattern.test(m));
    if (c) return { modelName: c, loaderType: 'CheckpointLoaderSimple' as const };
    return null;
  };

  if (pipeline === 'qwen-image') {
    const qwenHit = pickMatchingFromBuckets(/qwen/i);
    if (qwenHit) return qwenHit;
  } else if (pipeline === 'flux-unet') {
    const fluxHit = pickMatchingFromBuckets(/flux/i);
    if (fluxHit) return fluxHit;
  } else if (pipeline === 'checkpoint' && ckptList.length > 0) {
    return { modelName: ckptList[0], loaderType: 'CheckpointLoaderSimple' };
  }

  if (unetLoaderList.length > 0) {
    return { modelName: unetLoaderList[0], loaderType: 'UNETLoader' };
  }
  if (ggufList.length > 0) {
    return { modelName: ggufList[0], loaderType: 'UnetLoaderGGUF' };
  }
  if (diffusionList.length > 0) {
    return { modelName: diffusionList[0], loaderType: 'DiffusionModelLoader' };
  }
  return { modelName: ckptList[0], loaderType: 'CheckpointLoaderSimple' };
}

export function detectComfyPipelineFromModel(
  modelName: string,
  capabilities?: Partial<ComfyServerCapabilities> | null
): Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'> {
  const clean = String(modelName || '').trim();
  const lower = clean.toLowerCase();

  const inUnetOrGguf =
    Boolean(matchComfyOption(clean, capabilities?.unetLoaderModels)) ||
    Boolean(matchComfyOption(clean, capabilities?.unetModels)) ||
    Boolean(matchComfyOption(clean, capabilities?.diffusionModels)) ||
    Boolean(matchComfyOption(clean, capabilities?.ggufModels));
  const inCheckpoint = Boolean(matchComfyOption(clean, capabilities?.checkpointModels));

  if (inCheckpoint && !inUnetOrGguf) {
    return 'checkpoint';
  }

  if (lower.includes('qwen')) {
    return 'qwen-image';
  }
  if (lower.includes('flux')) {
    return 'flux-unet';
  }

  if (inUnetOrGguf) {
    return 'flux-unet';
  }

  if (inCheckpoint) {
    return 'checkpoint';
  }

  if (
    !clean &&
    capabilities &&
    (capabilities.unetModels?.some((m) => /qwen/i.test(m)) ||
      capabilities.ggufModels?.some((m) => /qwen/i.test(m))) &&
    (capabilities.checkpointModels?.length ?? 0) === 0
  ) {
    return 'qwen-image';
  }

  return 'checkpoint';
}

export function pickBestClipForPipeline(
  pipeline: 'qwen-image' | 'flux-unet',
  clipModels: string[],
  currentClip?: string
): string {
  const cleanCurrent = (currentClip || '').trim();
  if (cleanCurrent) {
    if (clipModels.length === 0) return cleanCurrent;
    const matched = matchComfyOption(cleanCurrent, clipModels);
    if (matched) return matched;
  }
  if (pipeline === 'qwen-image') {
    const match =
      clipModels.find((c) => /qwen.*vl|qwen_2\.5/i.test(c)) ||
      clipModels.find((c) => /qwen/i.test(c)) ||
      clipModels[0];
    return match || cleanCurrent || 'qwen_2.5_vl_7b_fp8_scaled.safetensors';
  }
  const fluxMatch =
    clipModels.find((c) => /t5xxl/i.test(c)) ||
    clipModels.find((c) => /clip_l/i.test(c)) ||
    clipModels[0];
  return fluxMatch || cleanCurrent || 't5xxl_fp8_e4m3fn.safetensors';
}

export function pickBestVaeForPipeline(
  pipeline: 'qwen-image' | 'flux-unet',
  vaeModels: string[],
  currentVae?: string
): string {
  const cleanCurrent = (currentVae || '').trim();
  if (cleanCurrent) {
    if (vaeModels.length === 0) return cleanCurrent;
    const matched = matchComfyOption(cleanCurrent, vaeModels);
    if (matched) return matched;
  }
  if (pipeline === 'qwen-image') {
    const match =
      vaeModels.find((v) => /qwen/i.test(v)) ||
      vaeModels.find((v) => /wan/i.test(v)) ||
      vaeModels[0];
    return match || cleanCurrent || 'qwen_image_vae.safetensors';
  }
  const fluxMatch =
    vaeModels.find((v) => /(^|\/|_)ae\.safetensors/i.test(v)) ||
    vaeModels.find((v) => /flux/i.test(v)) ||
    vaeModels[0];
  return fluxMatch || cleanCurrent || 'ae.safetensors';
}

function clampDimForPipeline(value: number, fallback = 1024): number {
  if (!Number.isFinite(value) || value < 64) return fallback;
  const clamped = Math.min(4096, Math.max(64, Math.round(value)));
  return Math.max(64, Math.round(clamped / 8) * 8);
}

function buildComfyModelLoaderNode(
  loaderType: ComfyModelLoaderType,
  modelName: string,
  capabilities?: Partial<ComfyServerCapabilities> | null
): Record<string, unknown> {
  if (loaderType === 'UnetLoaderGGUF') {
    return {
      class_type: 'UnetLoaderGGUF',
      inputs: {
        unet_name: modelName,
      },
    };
  }
  if (loaderType === 'DiffusionModelLoader') {
    return {
      class_type: 'DiffusionModelLoader',
      inputs: {
        model_name: modelName,
      },
    };
  }
  if (loaderType === 'CheckpointLoaderSimple') {
    return {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: modelName,
      },
    };
  }
  const weightDtype =
    resolveValidComfyOption('default', capabilities?.unetWeightDtypes, [
      (d) => d === 'default',
    ]) || 'default';
  return {
    class_type: 'UNETLoader',
    inputs: {
      unet_name: modelName,
      weight_dtype: weightDtype,
    },
  };
}

function buildComfyClipLoaderNode(
  clipName: string,
  clipType: string,
  capabilities?: Partial<ComfyServerCapabilities> | null
): Record<string, unknown> {
  const isGgufClip =
    /\.gguf$/i.test(clipName) &&
    (Boolean(matchComfyOption(clipName, capabilities?.ggufClipModels)) ||
      (capabilities?.ggufClipModels?.length ?? 0) > 0);
  if (isGgufClip) {
    return {
      class_type: 'CLIPLoaderGGUF',
      inputs: {
        clip_name: clipName,
        type: clipType,
      },
    };
  }
  const inputs: Record<string, unknown> = {
    clip_name: clipName,
    type: clipType,
  };
  if (capabilities?.clipHasDeviceInput !== false) {
    inputs.device = 'default';
  }
  return {
    class_type: 'CLIPLoader',
    inputs,
  };
}

export function buildSmartComfyGraph(options: {
  pipeline: Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'>;
  params: ImageGenRequestParams;
  model: string;
  resolvedSeed: number;
  clipModel?: string;
  vaeModel?: string;
  capabilities?: Partial<ComfyServerCapabilities> | null;
  uploadedInitFilename?: string;
  uploadedMaskFilename?: string;
  uploadedExtraFilenames?: string[];
}): Record<string, unknown> {
  const {
    pipeline,
    params,
    model,
    resolvedSeed,
    clipModel,
    vaeModel,
    capabilities,
    uploadedInitFilename,
    uploadedMaskFilename,
    uploadedExtraFilenames,
  } = options;

  const width = clampDimForPipeline(params.width);
  const height = clampDimForPipeline(params.height);
  const steps = Math.max(1, Math.min(150, Math.round(params.steps || 20)));
  const cfg = Math.max(1, Math.min(30, Number(params.cfgScale ?? 4)));
  const batchSize = Math.max(1, Math.min(4, Math.round(params.batchCount || 1)));
  const samplerName =
    resolveValidComfyOption(params.sampler || 'euler', capabilities?.samplers, [
      (s) => s === 'euler',
    ]) || 'euler';
  const schedulerName =
    resolveValidComfyOption('simple', capabilities?.schedulers, [
      (s) => s === 'simple',
      (s) => s === 'normal',
    ]) || 'normal';
  const isImg2Img = params.mode === 'img2img' && Boolean(uploadedInitFilename);
  const denoise = isImg2Img
    ? Math.max(0.01, Math.min(1, Number(params.denoisingStrength ?? 0.75)))
    : 1.0;

  if (pipeline === 'qwen-image') {
    const resolvedLoader = resolveComfyModelAndLoader(model, 'qwen-image', capabilities);
    const usesAioCheckpoint = resolvedLoader.loaderType === 'CheckpointLoaderSimple';
    const hasDedicatedQwenClip = Boolean(
      capabilities?.clipModels?.some((c) => /qwen/i.test(c))
    );
    const hasDedicatedQwenVae = Boolean(
      capabilities?.vaeModels?.some((v) => /qwen|wan/i.test(v))
    );

    const chosenClip = pickBestClipForPipeline(
      'qwen-image',
      capabilities?.clipModels || [],
      clipModel
    );
    const chosenVae = pickBestVaeForPipeline(
      'qwen-image',
      capabilities?.vaeModels || [],
      vaeModel
    );
    const clipType =
      capabilities?.supportedClipTypes?.includes('qwen_image') ||
      !capabilities?.supportedClipTypes?.length
        ? 'qwen_image'
        : capabilities.supportedClipTypes.includes('sd3')
          ? 'sd3'
          : capabilities.supportedClipTypes[0];

    const useExternalClip = !usesAioCheckpoint || hasDedicatedQwenClip;
    const useExternalVae = !usesAioCheckpoint || hasDedicatedQwenVae;
    const clipRef: [string, number] = useExternalClip ? ['2', 0] : ['1', 1];
    const vaeRef: [string, number] = useExternalVae ? ['3', 0] : ['1', 2];

    const useAuraFlow = capabilities?.hasAuraFlow !== false;
    const modelSourceRef: [string, number] = useAuraFlow ? ['4', 0] : ['1', 0];

    const graph: Record<string, unknown> = {
      '1': buildComfyModelLoaderNode(
        resolvedLoader.loaderType,
        resolvedLoader.modelName,
        capabilities
      ),
      ...(useExternalClip
        ? { '2': buildComfyClipLoaderNode(chosenClip, clipType, capabilities) }
        : {}),
      ...(useExternalVae
        ? {
            '3': {
              class_type: 'VAELoader',
              inputs: {
                vae_name: chosenVae,
              },
            },
          }
        : {}),
      ...(useAuraFlow
        ? {
            '4': {
              class_type: 'ModelSamplingAuraFlow',
              inputs: {
                model: ['1', 0],
                shift: 3.1,
              },
            },
          }
        : {}),
    };

    const qwenEditClass = capabilities?.qwenEditNode;

    if (isImg2Img && uploadedInitFilename) {
      graph['5'] = {
        class_type: 'LoadImage',
        inputs: {
          image: uploadedInitFilename,
        },
      };
      graph['6'] = {
        class_type: 'VAEEncode',
        inputs: {
          pixels: ['5', 0],
          vae: vaeRef,
        },
      };

      if (qwenEditClass === 'TextEncodeQwenImageEditPlus') {
        const extraFiles = (uploadedExtraFilenames || [])
          .map((f) => f.trim())
          .filter(Boolean)
          .slice(0, 2);

        if (extraFiles[0]) {
          graph['13'] = {
            class_type: 'LoadImage',
            inputs: {
              image: extraFiles[0],
            },
          };
        }
        if (extraFiles[1]) {
          graph['14'] = {
            class_type: 'LoadImage',
            inputs: {
              image: extraFiles[1],
            },
          };
        }

        graph['7'] = {
          class_type: 'TextEncodeQwenImageEditPlus',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image1: ['5', 0],
            ...(extraFiles[0] ? { image2: ['13', 0] } : {}),
            ...(extraFiles[1] ? { image3: ['14', 0] } : {}),
            prompt: params.prompt,
          },
        };
        graph['8'] = {
          class_type: 'TextEncodeQwenImageEditPlus',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image1: ['5', 0],
            ...(extraFiles[0] ? { image2: ['13', 0] } : {}),
            ...(extraFiles[1] ? { image3: ['14', 0] } : {}),
            prompt: params.negativePrompt,
          },
        };
      } else if (qwenEditClass === 'TextEncodeQwenImageEdit') {
        graph['7'] = {
          class_type: 'TextEncodeQwenImageEdit',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image: ['5', 0],
            prompt: params.prompt,
          },
        };
        graph['8'] = {
          class_type: 'TextEncodeQwenImageEdit',
          inputs: {
            clip: clipRef,
            vae: vaeRef,
            image: ['5', 0],
            prompt: params.negativePrompt,
          },
        };
      } else {
        graph['7'] = {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: params.prompt,
            clip: clipRef,
          },
        };
        graph['8'] = {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: params.negativePrompt,
            clip: clipRef,
          },
        };
      }

      const positiveRef: [string, number] =
        !qwenEditClass && capabilities?.hasReferenceLatent ? ['9', 0] : ['7', 0];
      if (!qwenEditClass && capabilities?.hasReferenceLatent) {
        graph['9'] = {
          class_type: 'ReferenceLatent',
          inputs: {
            conditioning: ['7', 0],
            latent: ['6', 0],
          },
        };
      }

      const hasMask = Boolean(uploadedMaskFilename);
      if (hasMask && uploadedMaskFilename) {
        graph['15'] = {
          class_type: 'LoadImage',
          inputs: {
            image: uploadedMaskFilename,
          },
        };
        graph['16'] = {
          class_type: 'ImageToMask',
          inputs: {
            image: ['15', 0],
            channel: 'red',
          },
        };
        if (params.inpaintInvertMask) {
          graph['17'] = {
            class_type: 'InvertMask',
            inputs: {
              mask: ['16', 0],
            },
          };
        }
        graph['18'] = {
          class_type: 'SetLatentNoiseMask',
          inputs: {
            samples: ['6', 0],
            mask: params.inpaintInvertMask ? ['17', 0] : ['16', 0],
          },
        };
      }

      graph['10'] = {
        class_type: 'KSampler',
        inputs: {
          seed: resolvedSeed,
          steps,
          cfg,
          sampler_name: samplerName,
          scheduler: schedulerName,
          denoise: hasMask ? Math.max(0.25, Math.min(1, denoise || 0.85)) : qwenEditClass ? 1.0 : denoise,
          model: modelSourceRef,
          positive: positiveRef,
          negative: ['8', 0],
          latent_image: hasMask ? ['18', 0] : ['6', 0],
        },
      };
    } else {
      const latentClass =
        capabilities?.hasEmptySd3Latent === false ? 'EmptyLatentImage' : 'EmptySD3LatentImage';
      graph['5'] = {
        class_type: latentClass,
        inputs: {
          width,
          height,
          batch_size: batchSize,
        },
      };
      graph['7'] = {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.prompt,
          clip: clipRef,
        },
      };
      graph['8'] = {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.negativePrompt,
          clip: clipRef,
        },
      };
      graph['10'] = {
        class_type: 'KSampler',
        inputs: {
          seed: resolvedSeed,
          steps,
          cfg,
          sampler_name: samplerName,
          scheduler: schedulerName,
          denoise: 1.0,
          model: modelSourceRef,
          positive: ['7', 0],
          negative: ['8', 0],
          latent_image: ['5', 0],
        },
      };
    }

    graph['11'] = {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['10', 0],
        vae: vaeRef,
      },
    };
    graph['12'] = {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'framevault_qwen',
        images: ['11', 0],
      },
    };

    return graph;
  }

  if (pipeline === 'flux-unet') {
    const resolvedLoader = resolveComfyModelAndLoader(model, 'flux-unet', capabilities);
    const usesAioCheckpoint = resolvedLoader.loaderType === 'CheckpointLoaderSimple';
    const hasDedicatedFluxClip = Boolean(
      capabilities?.clipModels?.some((c) => /t5xxl|clip_l|flux/i.test(c))
    );
    const hasDedicatedFluxVae = Boolean(
      capabilities?.vaeModels?.some((v) => /(^|\/|_)ae\.safetensors|flux/i.test(v))
    );

    const chosenClip = pickBestClipForPipeline(
      'flux-unet',
      capabilities?.clipModels || [],
      clipModel
    );
    const chosenVae = pickBestVaeForPipeline(
      'flux-unet',
      capabilities?.vaeModels || [],
      vaeModel
    );
    const clipType = capabilities?.supportedClipTypes?.includes('flux')
      ? 'flux'
      : capabilities?.supportedClipTypes?.[0] || 'flux';
    const useGuidance = capabilities?.hasFluxGuidance !== false;

    const useExternalClip = !usesAioCheckpoint || hasDedicatedFluxClip;
    const useExternalVae = !usesAioCheckpoint || hasDedicatedFluxVae;
    const clipRef: [string, number] = useExternalClip ? ['2', 0] : ['1', 1];
    const vaeRef: [string, number] = useExternalVae ? ['3', 0] : ['1', 2];

    const graph: Record<string, unknown> = {
      '1': buildComfyModelLoaderNode(
        resolvedLoader.loaderType,
        resolvedLoader.modelName,
        capabilities
      ),
      ...(useExternalClip
        ? { '2': buildComfyClipLoaderNode(chosenClip, clipType, capabilities) }
        : {}),
      ...(useExternalVae
        ? {
            '3': {
              class_type: 'VAELoader',
              inputs: {
                vae_name: chosenVae,
              },
            },
          }
        : {}),
      '4': {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.prompt,
          clip: clipRef,
        },
      },
      '5': {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.negativePrompt,
          clip: clipRef,
        },
      },
    };

    if (useGuidance) {
      graph['6'] = {
        class_type: 'FluxGuidance',
        inputs: {
          conditioning: ['4', 0],
          guidance: Math.max(1, Math.min(15, Number(params.cfgScale || 3.5))),
        },
      };
    }

    if (isImg2Img && uploadedInitFilename) {
      graph['7'] = {
        class_type: 'LoadImage',
        inputs: {
          image: uploadedInitFilename,
        },
      };
      graph['8'] = {
        class_type: 'VAEEncode',
        inputs: {
          pixels: ['7', 0],
          vae: vaeRef,
        },
      };
    } else {
      graph['8'] = {
        class_type:
          capabilities?.hasEmptySd3Latent === false ? 'EmptyLatentImage' : 'EmptySD3LatentImage',
        inputs: {
          width,
          height,
          batch_size: batchSize,
        },
      };
    }

    const hasMask = isImg2Img && Boolean(uploadedMaskFilename);
    if (hasMask && uploadedMaskFilename) {
      graph['12'] = {
        class_type: 'LoadImage',
        inputs: { image: uploadedMaskFilename },
      };
      graph['13'] = {
        class_type: 'ImageToMask',
        inputs: { image: ['12', 0], channel: 'red' },
      };
      if (params.inpaintInvertMask) {
        graph['14'] = {
          class_type: 'InvertMask',
          inputs: { mask: ['13', 0] },
        };
      }
      graph['15'] = {
        class_type: 'SetLatentNoiseMask',
        inputs: {
          samples: ['8', 0],
          mask: params.inpaintInvertMask ? ['14', 0] : ['13', 0],
        },
      };
    }

    graph['9'] = {
      class_type: 'KSampler',
      inputs: {
        seed: resolvedSeed,
        steps,
        cfg: 1.0,
        sampler_name: samplerName,
        scheduler: schedulerName,
        denoise,
        model: ['1', 0],
        positive: useGuidance ? ['6', 0] : ['4', 0],
        negative: ['5', 0],
        latent_image: hasMask ? ['15', 0] : ['8', 0],
      },
    };
    graph['10'] = {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['9', 0],
        vae: vaeRef,
      },
    };
    graph['11'] = {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'framevault_flux',
        images: ['10', 0],
      },
    };

    return graph;
  }

  // Standard SD / SDXL checkpoint fallback
  const resolvedLoader = resolveComfyModelAndLoader(model, 'checkpoint', capabilities);
  const ckptScheduler =
    resolveValidComfyOption('normal', capabilities?.schedulers, [(s) => s === 'normal']) ||
    'normal';

  const hasMask = isImg2Img && Boolean(uploadedMaskFilename);

  return {
    '1': buildComfyModelLoaderNode(
      resolvedLoader.loaderType,
      resolvedLoader.modelName,
      capabilities
    ),
    '2': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.prompt,
        clip: ['1', 1],
      },
    },
    '3': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: params.negativePrompt,
        clip: ['1', 1],
      },
    },
    '4': isImg2Img
      ? {
          class_type: 'LoadImage',
          inputs: {
            image: uploadedInitFilename,
          },
        }
      : {
          class_type: 'EmptyLatentImage',
          inputs: {
            width,
            height,
            batch_size: batchSize,
          },
        },
    ...(isImg2Img
      ? {
          '5': {
            class_type: 'VAEEncode',
            inputs: {
              pixels: ['4', 0],
              vae: ['1', 2],
            },
          },
          ...(hasMask && uploadedMaskFilename
            ? {
                '9': {
                  class_type: 'LoadImage',
                  inputs: {
                    image: uploadedMaskFilename,
                  },
                },
                '10': {
                  class_type: 'ImageToMask',
                  inputs: {
                    image: ['9', 0],
                    channel: 'red',
                  },
                },
                ...(params.inpaintInvertMask
                  ? {
                      '11': {
                        class_type: 'InvertMask',
                        inputs: { mask: ['10', 0] },
                      },
                    }
                  : {}),
                '12': {
                  class_type: 'SetLatentNoiseMask',
                  inputs: {
                    samples: ['5', 0],
                    mask: params.inpaintInvertMask ? ['11', 0] : ['10', 0],
                  },
                },
              }
            : {}),
        }
      : {}),
    '6': {
      class_type: 'KSampler',
      inputs: {
        seed: resolvedSeed,
        steps,
        cfg,
        sampler_name: samplerName,
        scheduler: ckptScheduler,
        denoise,
        model: ['1', 0],
        positive: ['2', 0],
        negative: ['3', 0],
        latent_image: hasMask ? ['12', 0] : isImg2Img ? ['5', 0] : ['4', 0],
      },
    },
    '7': {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['6', 0],
        vae: ['1', 2],
      },
    },
    '8': {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'uip_generated',
        images: ['7', 0],
      },
    },
  };
}

// (Rest of buildSmartComfyGraph replaced above)

function getLinkedNodeId(linkVal: unknown): string | null {
  if (Array.isArray(linkVal) && linkVal.length >= 1) {
    const id = String(linkVal[0] ?? '').trim();
    return id || null;
  }
  return null;
}

const PROMPT_TEXT_FIELDS = ['prompt', 'text', 'text_g', 'text_l', 't5xxl', 'clip_l', 'string'];

function detectPromptField(inputs: Record<string, unknown>): string | null {
  for (const candidate of PROMPT_TEXT_FIELDS) {
    if (typeof inputs[candidate] === 'string') {
      return candidate;
    }
  }
  return null;
}

const PASSTHROUGH_CONDITIONING_FIELDS = [
  'conditioning',
  'conditioning_1',
  'conditioning_to',
  'positive',
];

function traceConditioningTextNodes(
  graph: Record<string, any>,
  startNodeId: string | null,
  visited = new Set<string>()
): string[] {
  if (!startNodeId || visited.has(startNodeId)) return [];
  visited.add(startNodeId);
  const node = graph[startNodeId];
  if (!node || typeof node !== 'object') return [];

  const classType = String(node.class_type || '');
  const inputs = node.inputs && typeof node.inputs === 'object' ? node.inputs : {};

  if (
    /TextEncode|CLIPTextEncode|Prompt|String/i.test(classType) &&
    detectPromptField(inputs) !== null
  ) {
    return [startNodeId];
  }

  const found: string[] = [];
  for (const field of PASSTHROUGH_CONDITIONING_FIELDS) {
    const upstreamId = getLinkedNodeId(inputs[field]);
    if (upstreamId) {
      found.push(...traceConditioningTextNodes(graph, upstreamId, visited));
    }
  }
  return found;
}

function extractApiPromptRoot(parsed: unknown): {
  format: 'api' | 'ui-graph' | 'invalid';
  root?: Record<string, any>;
  wrapperKey?: boolean;
  error?: string;
} {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      format: 'invalid',
      error: 'Workflow JSON must be a JSON object exported via ComfyUI "Save (API Format)".',
    };
  }

  const obj = parsed as Record<string, any>;
  if (Array.isArray(obj.nodes) && Array.isArray(obj.links)) {
    return {
      format: 'ui-graph',
      error:
        'This file is a ComfyUI UI layout workflow (nodes/links). In ComfyUI, enable Dev Mode and click "Save (API Format)" or "Export (API)" so FrameVault can execute and auto-bind it.',
    };
  }

  const hasPromptWrapper =
    'prompt' in obj &&
    typeof obj.prompt === 'object' &&
    obj.prompt !== null &&
    !Array.isArray(obj.prompt);
  const root = hasPromptWrapper ? (obj.prompt as Record<string, any>) : obj;

  const entries = Object.entries(root);
  if (entries.length === 0) {
    return { format: 'invalid', error: 'Workflow JSON object is empty.' };
  }

  const looksLikeApiGraph = entries.some(
    ([, v]) => v && typeof v === 'object' && typeof (v as any).class_type === 'string'
  );
  if (!looksLikeApiGraph) {
    return {
      format: 'invalid',
      error: 'No ComfyUI API nodes with class_type were found in this JSON.',
    };
  }

  return { format: 'api', root, wrapperKey: hasPromptWrapper };
}

export function inspectComfyWorkflow(rawJson: string): ComfyWorkflowAnalysis {
  const trimmed = (rawJson || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      format: 'invalid',
      error: 'Workflow JSON is empty.',
      nodeCount: 0,
      hasPlaceholders: false,
      positiveNodes: [],
      negativeNodes: [],
      loadImageNodes: [],
      samplerNodes: [],
      latentNodes: [],
      modelNodes: [],
      seedNodes: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      valid: false,
      format: 'invalid',
      error: 'Invalid JSON syntax.',
      nodeCount: 0,
      hasPlaceholders: false,
      positiveNodes: [],
      negativeNodes: [],
      loadImageNodes: [],
      samplerNodes: [],
      latentNodes: [],
      modelNodes: [],
      seedNodes: [],
    };
  }

  const extracted = extractApiPromptRoot(parsed);
  if (extracted.format !== 'api' || !extracted.root) {
    return {
      valid: false,
      format: extracted.format,
      error: extracted.error,
      nodeCount: 0,
      hasPlaceholders: false,
      positiveNodes: [],
      negativeNodes: [],
      loadImageNodes: [],
      samplerNodes: [],
      latentNodes: [],
      modelNodes: [],
      seedNodes: [],
    };
  }

  const graph = extracted.root;
  const hasPlaceholders = /\{\{\s*[a-zA-Z0-9_]+\s*\}\}/.test(trimmed);

  const positiveIds = new Set<string>();
  const negativeIds = new Set<string>();
  const loadImageNodes: ComfyBoundNodeRef[] = [];
  const samplerNodes: ComfyBoundNodeRef[] = [];
  const latentNodes: ComfyBoundNodeRef[] = [];
  const modelNodes: ComfyBoundNodeRef[] = [];
  const seedNodes: ComfyBoundNodeRef[] = [];

  for (const [nodeId, rawNode] of Object.entries(graph)) {
    if (!rawNode || typeof rawNode !== 'object') continue;
    const classType = String(rawNode.class_type || '');
    const inputs = rawNode.inputs && typeof rawNode.inputs === 'object' ? rawNode.inputs : {};
    const title = typeof rawNode._meta?.title === 'string' ? rawNode._meta.title : undefined;

    if (
      classType === 'KSampler' ||
      classType === 'KSamplerAdvanced' ||
      classType === 'SamplerCustom' ||
      classType === 'SamplerCustomAdvanced' ||
      classType === 'CFGGuider'
    ) {
      if (classType !== 'CFGGuider') {
        samplerNodes.push({ nodeId, classType, field: 'sampler', title });
      }
      if ('seed' in inputs || 'noise_seed' in inputs) {
        seedNodes.push({
          nodeId,
          classType,
          field: 'noise_seed' in inputs ? 'noise_seed' : 'seed',
          title,
        });
      }

      const posId = getLinkedNodeId(inputs.positive);
      const negId = getLinkedNodeId(inputs.negative);
      for (const id of traceConditioningTextNodes(graph, posId)) {
        positiveIds.add(id);
      }
      for (const id of traceConditioningTextNodes(graph, negId)) {
        negativeIds.add(id);
      }
    }

    if (classType === 'RandomNoise' && 'noise_seed' in inputs) {
      seedNodes.push({ nodeId, classType, field: 'noise_seed', title });
    }

    if (classType === 'LoadImage' || classType === 'LoadImageMask') {
      loadImageNodes.push({ nodeId, classType, field: 'image', title });
    }

    if (
      /Empty.*LatentImage/i.test(classType) ||
      classType === 'EmptyLatentImage' ||
      classType === 'EmptySD3LatentImage' ||
      classType === 'EmptyQwenImageLayeredLatentImage'
    ) {
      latentNodes.push({ nodeId, classType, field: 'width/height', title });
    }

    if (classType === 'CheckpointLoaderSimple' && 'ckpt_name' in inputs) {
      modelNodes.push({ nodeId, classType, field: 'ckpt_name', title });
    } else if (
      (classType === 'UNETLoader' || classType === 'UnetLoaderGGUF') &&
      'unet_name' in inputs
    ) {
      modelNodes.push({ nodeId, classType, field: 'unet_name', title });
    } else if (classType === 'DiffusionModelLoader' && 'model_name' in inputs) {
      modelNodes.push({ nodeId, classType, field: 'model_name', title });
    }
  }

  // Fallback heuristic for positive/negative text encoders if not traced from a KSampler
  if (positiveIds.size === 0 && negativeIds.size === 0) {
    for (const [nodeId, rawNode] of Object.entries(graph)) {
      if (!rawNode || typeof rawNode !== 'object') continue;
      const classType = String(rawNode.class_type || '');
      const inputs = rawNode.inputs && typeof rawNode.inputs === 'object' ? rawNode.inputs : {};
      const title = String(rawNode._meta?.title || '').toLowerCase();
      const field = detectPromptField(inputs);
      if (!field) continue;
      if (/TextEncode|CLIPTextEncode|Prompt/i.test(classType)) {
        if (title.includes('neg')) {
          negativeIds.add(nodeId);
        } else {
          positiveIds.add(nodeId);
        }
      }
    }
  }

  const toTextRefs = (ids: Set<string>): ComfyBoundNodeRef[] => {
    const refs: ComfyBoundNodeRef[] = [];
    for (const id of ids) {
      const n = graph[id];
      if (!n || typeof n !== 'object') continue;
      const inputs = n.inputs && typeof n.inputs === 'object' ? n.inputs : {};
      const field = detectPromptField(inputs);
      if (!field) continue;
      refs.push({
        nodeId: id,
        classType: String(n.class_type || ''),
        field,
        title: typeof n._meta?.title === 'string' ? n._meta.title : undefined,
      });
    }
    return refs;
  };

  return {
    valid: true,
    format: 'api',
    nodeCount: Object.keys(graph).length,
    hasPlaceholders,
    positiveNodes: toTextRefs(positiveIds),
    negativeNodes: toTextRefs(negativeIds),
    loadImageNodes,
    samplerNodes,
    latentNodes,
    modelNodes,
    seedNodes,
  };
}

function replaceComfyTokensDeep(
  value: unknown,
  tokens: Record<string, string | number>
): unknown {
  if (typeof value === 'string') {
    const exactMatch = value.match(/^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/);
    if (exactMatch && exactMatch[1] in tokens) {
      return tokens[exactMatch[1]];
    }
    return value.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
      if (key in tokens) return String(tokens[key]);
      return full;
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceComfyTokensDeep(item, tokens));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = replaceComfyTokensDeep(v, tokens);
    }
    return out;
  }
  return value;
}

export function injectUiControlsIntoComfyGraph(options: {
  rawJson: string;
  params: ImageGenRequestParams;
  model: string;
  resolvedSeed: number;
  uploadedInitFilename?: string;
  uploadedMaskFilename?: string;
  uploadedExtraFilenames?: string[];
  bindOptions?: Partial<ComfyAutoBindOptions>;
  capabilities?: Partial<ComfyServerCapabilities> | null;
  clientId?: string;
}): {
  prompt: Record<string, unknown>;
  client_id: string;
  resolvedSeed: number;
  analysis: ComfyWorkflowAnalysis;
} {
  const analysis = inspectComfyWorkflow(options.rawJson);
  if (!analysis.valid) {
    throw new Error(analysis.error || 'Custom ComfyUI Workflow JSON is invalid.');
  }

  const parsed = JSON.parse(options.rawJson.trim());
  const extracted = extractApiPromptRoot(parsed);
  if (!extracted.root) {
    throw new Error('Custom ComfyUI Workflow JSON is invalid.');
  }

  const bind: ComfyAutoBindOptions = {
    ...DEFAULT_COMFY_AUTO_BIND,
    ...(options.bindOptions || {}),
  };

  const caps = options.capabilities;
  const width = clampDimForPipeline(options.params.width);
  const height = clampDimForPipeline(options.params.height);
  const steps = Math.max(1, Math.round(options.params.steps || 24));
  const cfg = Number(options.params.cfgScale ?? 7);
  const batchSize = Math.max(1, Math.min(4, Math.round(options.params.batchCount || 1)));
  const rawSampler = options.params.sampler || 'euler';
  const sampler =
    resolveValidComfyOption(rawSampler, caps?.samplers, [(s) => s === 'euler']) || rawSampler;
  const denoise =
    options.params.mode === 'img2img'
      ? Math.max(0.01, Math.min(1, Number(options.params.denoisingStrength ?? 0.65)))
      : 1.0;

  const extraFiles = (options.uploadedExtraFilenames || [])
    .map((f) => String(f || '').trim())
    .filter(Boolean);

  const tokens: Record<string, string | number> = {
    prompt: options.params.prompt,
    negative_prompt: options.params.negativePrompt,
    width,
    height,
    steps,
    cfg,
    seed: options.resolvedSeed,
    batch_size: batchSize,
    sampler,
    model: options.model.trim(),
    denoise,
    init_image: options.uploadedInitFilename || '',
    mask_image: options.uploadedMaskFilename || '',
    ref_image_2: extraFiles[0] || '',
    ref_image_3: extraFiles[1] || '',
    ref_image_4: extraFiles[2] || '',
  };

  // First run placeholder replacement if the user intentionally wrote {{...}} tokens
  const hydrated = replaceComfyTokensDeep(extracted.root, tokens) as Record<string, any>;

  // Then automatically inject UI controls into standard nodes (skipping if original had explicit placeholders)
  if (!analysis.hasPlaceholders) {
    if (bind.bindPrompts) {
      for (const ref of analysis.positiveNodes) {
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        if (ref.classType === 'CLIPTextEncodeFlux') {
          if ('clip_l' in node.inputs) node.inputs.clip_l = options.params.prompt;
          if ('t5xxl' in node.inputs) node.inputs.t5xxl = options.params.prompt;
        } else {
          node.inputs[ref.field] = options.params.prompt;
        }
      }
      for (const ref of analysis.negativeNodes) {
        if (analysis.positiveNodes.some((p) => p.nodeId === ref.nodeId)) continue;
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        node.inputs[ref.field] = options.params.negativePrompt;
      }
    }

    if (bind.bindInitImage && options.uploadedInitFilename) {
      const imageSequence = [options.uploadedInitFilename, ...extraFiles];
      analysis.loadImageNodes.forEach((ref, idx) => {
        const node = hydrated[ref.nodeId];
        if (node?.inputs && 'image' in node.inputs) {
          if (ref.classType === 'LoadImageMask' && options.uploadedMaskFilename) {
            node.inputs.image = options.uploadedMaskFilename;
          } else if (
            options.uploadedMaskFilename &&
            /mask/i.test(ref.title || '')
          ) {
            node.inputs.image = options.uploadedMaskFilename;
          } else {
            node.inputs.image =
              extraFiles.length > 0 && analysis.loadImageNodes.length > 1
                ? imageSequence[idx] || options.uploadedInitFilename
                : options.uploadedInitFilename;
          }
        }
      });

      // If user attached extra references while using a single-LoadImage TextEncodeQwenImageEditPlus JSON,
      // synthesize LoadImage nodes for image2/image3 automatically.
      if (extraFiles.length > 0 && analysis.loadImageNodes.length <= 1) {
        const qwenPlusNodes = Object.values(hydrated).filter(
          (n: any) => n && typeof n === 'object' && n.class_type === 'TextEncodeQwenImageEditPlus' && n.inputs
        );
        if (qwenPlusNodes.length > 0) {
          const refNodeIds: string[] = [];
          extraFiles.slice(0, 2).forEach((filename, idx) => {
            const nodeKey = `uip_ref_${idx + 2}`;
            hydrated[nodeKey] = {
              class_type: 'LoadImage',
              inputs: { image: filename },
            };
            refNodeIds.push(nodeKey);
          });
          for (const qn of qwenPlusNodes as Array<{ inputs: Record<string, unknown> }>) {
            if (refNodeIds[0] && !qn.inputs.image2) {
              qn.inputs.image2 = [refNodeIds[0], 0];
            }
            if (refNodeIds[1] && !qn.inputs.image3) {
              qn.inputs.image3 = [refNodeIds[1], 0];
            }
          }
        }
      }
    }

    if (bind.bindSamplerAndSeed) {
      for (const ref of analysis.seedNodes) {
        const node = hydrated[ref.nodeId];
        if (node?.inputs && ref.field in node.inputs) {
          node.inputs[ref.field] = options.resolvedSeed;
        }
      }
      for (const ref of analysis.samplerNodes) {
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        if ('steps' in node.inputs) node.inputs.steps = steps;
        if ('cfg' in node.inputs) node.inputs.cfg = cfg;
        if ('sampler_name' in node.inputs && sampler) {
          node.inputs.sampler_name = sampler;
        }
        if ('scheduler' in node.inputs && caps?.schedulers?.length) {
          node.inputs.scheduler = resolveValidComfyOption(
            String(node.inputs.scheduler || 'normal'),
            caps.schedulers,
            [(s) => s === 'simple', (s) => s === 'normal']
          );
        }
        if ('denoise' in node.inputs && options.params.mode === 'img2img') {
          node.inputs.denoise = denoise;
        }
      }
    }

    if (bind.bindDimensions) {
      for (const ref of analysis.latentNodes) {
        const node = hydrated[ref.nodeId];
        if (!node?.inputs) continue;
        if ('width' in node.inputs) node.inputs.width = width;
        if ('height' in node.inputs) node.inputs.height = height;
        if ('batch_size' in node.inputs) node.inputs.batch_size = batchSize;
      }
    }

    // Bind model AND reconcile model/clip/vae nodes against live ComfyUI capabilities
    for (const ref of analysis.modelNodes) {
      const node = hydrated[ref.nodeId];
      if (!node?.inputs || !(ref.field in node.inputs)) continue;
      const requestedModel = bind.bindModel && options.model.trim()
        ? options.model.trim()
        : String(node.inputs[ref.field] || '');

      if (caps) {
        if (ref.classType === 'CheckpointLoaderSimple') {
          const matched = resolveValidComfyOption(requestedModel, caps.checkpointModels);
          if (matched) node.inputs.ckpt_name = matched;
        } else {
          // Single-output model loaders (UNETLoader / UnetLoaderGGUF / DiffusionModelLoader)
          const resolved = resolveComfyModelAndLoader(requestedModel, 'auto', caps);
          if (
            resolved.loaderType === 'UNETLoader' ||
            resolved.loaderType === 'UnetLoaderGGUF' ||
            resolved.loaderType === 'DiffusionModelLoader'
          ) {
            hydrated[ref.nodeId] = {
              ...(node._meta ? { _meta: node._meta } : {}),
              ...buildComfyModelLoaderNode(resolved.loaderType, resolved.modelName, caps),
            };
          } else {
            // Best effort inside existing UNET loader class if resolved fell back to checkpoint
            const list =
              ref.classType === 'UnetLoaderGGUF'
                ? caps.ggufModels
                : ref.classType === 'DiffusionModelLoader'
                  ? caps.diffusionModels
                  : caps.unetLoaderModels ?? caps.unetModels;
            const matched = resolveValidComfyOption(requestedModel, list);
            if (matched) node.inputs[ref.field] = matched;
          }
        }
      } else if (bind.bindModel && options.model.trim()) {
        node.inputs[ref.field] = options.model.trim();
        if (
          ref.classType === 'UNETLoader' &&
          /\.gguf$/i.test(options.model.trim())
        ) {
          hydrated[ref.nodeId] = {
            ...(node._meta ? { _meta: node._meta } : {}),
            class_type: 'UnetLoaderGGUF',
            inputs: { unet_name: options.model.trim() },
          };
        }
      }
    }

    if (caps) {
      for (const [nodeId, rawNode] of Object.entries(hydrated)) {
        if (!rawNode || typeof rawNode !== 'object') continue;
        const ct = String(rawNode.class_type || '');
        const inputs = rawNode.inputs && typeof rawNode.inputs === 'object' ? rawNode.inputs : null;
        if (!inputs) continue;

        if (ct === 'UNETLoader' && 'weight_dtype' in inputs && caps.unetWeightDtypes?.length) {
          inputs.weight_dtype = resolveValidComfyOption(
            String(inputs.weight_dtype || 'default'),
            caps.unetWeightDtypes,
            [(d) => d === 'default']
          );
        }
        if ((ct === 'CLIPLoader' || ct === 'CLIPLoaderGGUF') && 'clip_name' in inputs) {
          const allClips = caps.clipModels || [];
          if (allClips.length > 0 && !matchComfyOption(String(inputs.clip_name || ''), allClips)) {
            const isQwenNodeGraph = analysis.positiveNodes.some((n) =>
              /Qwen/i.test(n.classType)
            );
            inputs.clip_name = pickBestClipForPipeline(
              isQwenNodeGraph ? 'qwen-image' : 'flux-unet',
              allClips
            );
          } else if (allClips.length > 0) {
            const exact = matchComfyOption(String(inputs.clip_name || ''), allClips);
            if (exact) inputs.clip_name = exact;
          }
          if ('type' in inputs && caps.supportedClipTypes?.length) {
            inputs.type = resolveValidComfyOption(
              String(inputs.type || 'qwen_image'),
              caps.supportedClipTypes,
              [(t) => t === 'qwen_image', (t) => t === 'flux', (t) => t === 'sd3']
            );
          }
          if (
            ct === 'CLIPLoader' &&
            /\.gguf$/i.test(String(inputs.clip_name || '')) &&
            caps.ggufClipModels?.length
          ) {
            hydrated[nodeId] = {
              ...(rawNode._meta ? { _meta: rawNode._meta } : {}),
              class_type: 'CLIPLoaderGGUF',
              inputs: {
                clip_name: inputs.clip_name,
                type: inputs.type || 'qwen_image',
              },
            };
          }
        }
        if (ct === 'VAELoader' && 'vae_name' in inputs && caps.vaeModels?.length) {
          if (!matchComfyOption(String(inputs.vae_name || ''), caps.vaeModels)) {
            const isQwenNodeGraph = analysis.positiveNodes.some((n) =>
              /Qwen/i.test(n.classType)
            );
            inputs.vae_name = pickBestVaeForPipeline(
              isQwenNodeGraph ? 'qwen-image' : 'flux-unet',
              caps.vaeModels
            );
          } else {
            const exact = matchComfyOption(String(inputs.vae_name || ''), caps.vaeModels);
            if (exact) inputs.vae_name = exact;
          }
        }
      }
    }
  }

  return {
    prompt: hydrated,
    client_id: options.clientId || `uip-${Date.now().toString(36)}`,
    resolvedSeed: options.resolvedSeed,
    analysis,
  };
}

export function formatComfyErrorResponse(
  status: number,
  rawBody: string,
  statusText?: string
): string {
  const trimmed = String(rawBody || '').trim();
  if (!trimmed) {
    return `ComfyUI rejected workflow (HTTP ${status}${statusText ? `: ${statusText}` : ''})`;
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, any>;
    const topMsg = String(parsed?.error?.message || '').trim();
    const topDetails = String(parsed?.error?.details || '').trim();
    const nodeErrorsObj =
      parsed?.node_errors && typeof parsed.node_errors === 'object'
        ? (parsed.node_errors as Record<string, any>)
        : null;

    const nodeMessages: string[] = [];
    if (nodeErrorsObj) {
      for (const [nodeId, nodeInfo] of Object.entries(nodeErrorsObj)) {
        const classType = String(nodeInfo?.class_type || 'Node');
        const errs = Array.isArray(nodeInfo?.errors) ? nodeInfo.errors : [];
        for (const e of errs) {
          const msg = String(e?.message || e?.type || 'validation error').trim();
          let details = String(e?.details || '').trim();
          // Trim huge array dumps in ComfyUI value_not_in_list details while preserving the field/value
          if (details.length > 260) {
            details = `${details.slice(0, 260)}...`;
          }
          nodeMessages.push(
            `Node #${nodeId} (${classType}): ${msg}${details ? ` — ${details}` : ''}`
          );
        }
      }
    }

    if (nodeMessages.length > 0) {
      return `ComfyUI rejected workflow (HTTP ${status}): ${nodeMessages.slice(0, 3).join(' | ')}`;
    }
    if (topMsg) {
      return `ComfyUI rejected workflow (HTTP ${status}): ${topMsg}${topDetails ? ` — ${topDetails.slice(0, 220)}` : ''}`;
    }
  } catch {
    // Not JSON — fall back to clean raw text
  }
  return `ComfyUI rejected workflow (HTTP ${status}): ${trimmed.slice(0, 480)}`;
}

export function loadCachedComfyCapabilities(baseUrl: string): ComfyServerCapabilities | null {
  if (typeof window === 'undefined' || !window.localStorage || !baseUrl) return null;
  try {
    const raw = window.localStorage.getItem(COMFY_CAPS_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, ComfyServerCapabilities>;
    const key = baseUrl.trim().replace(/\/+$/, '');
    return map?.[key] || null;
  } catch {
    return null;
  }
}

export function saveCachedComfyCapabilities(
  baseUrl: string,
  capabilities: ComfyServerCapabilities
): void {
  if (typeof window === 'undefined' || !window.localStorage || !baseUrl) return;
  try {
    const raw = window.localStorage.getItem(COMFY_CAPS_CACHE_KEY);
    const map: Record<string, ComfyServerCapabilities> = raw ? JSON.parse(raw) : {};
    const key = baseUrl.trim().replace(/\/+$/, '');
    map[key] = capabilities;
    window.localStorage.setItem(COMFY_CAPS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function computeMatchedAspectDimensions(
  naturalWidth: number,
  naturalHeight: number,
  targetMaxSide = 1280
): { width: number; height: number } {
  const safeW = Math.max(1, Number(naturalWidth) || 1024);
  const safeH = Math.max(1, Number(naturalHeight) || 1024);
  const maxSide = Math.max(safeW, safeH);
  const scale = maxSide > targetMaxSide || maxSide < 768 ? targetMaxSide / maxSide : 1;

  const snap64 = (n: number) =>
    Math.min(1536, Math.max(512, Math.round((n * scale) / 64) * 64));

  return {
    width: snap64(safeW),
    height: snap64(safeH),
  };
}

export function loadSavedComfyWorkflows(): SavedComfyWorkflowPreset[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(SAVED_COMFY_WORKFLOWS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(
        (item) =>
          item &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.workflowJson === 'string'
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

export function saveComfyWorkflowPreset(
  name: string,
  workflowJson: string
): SavedComfyWorkflowPreset[] {
  const cleanName = name.trim().slice(0, 60) || 'Saved Workflow';
  const existing = loadSavedComfyWorkflows().filter(
    (item) => item.name.toLowerCase() !== cleanName.toLowerCase()
  );
  const next: SavedComfyWorkflowPreset[] = [
    {
      id: `wf-${Date.now().toString(36)}`,
      name: cleanName,
      workflowJson,
      updatedAt: Date.now(),
    },
    ...existing,
  ].slice(0, 20);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SAVED_COMFY_WORKFLOWS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function deleteComfyWorkflowPreset(id: string): SavedComfyWorkflowPreset[] {
  const next = loadSavedComfyWorkflows().filter((item) => item.id !== id);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SAVED_COMFY_WORKFLOWS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}
