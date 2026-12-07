/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ComfyPipelinePreset, ComfyServerCapabilities } from './comfyWorkflowUtils';
import {
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  DEFAULT_SAMPLERS_BY_BACKEND,
  type ImageGenBackendType,
} from './localImageGenConfig';

export interface RecommendedModelProfile {
  profileId: string;
  label: string;
  steps: number;
  cfgScale: number;
  sampler: string;
  scheduler: string;
  denoisingStrength: number;
  recommendedWidth: number;
  recommendedHeight: number;
  comfyPipeline?: Exclude<ComfyPipelinePreset, 'custom-json'>;
  rationale: string;
  isExplicitMatch: boolean;
}

export interface ResolveModelPresetInput {
  backend: ImageGenBackendType;
  model?: string;
  comfyPipeline?: ComfyPipelinePreset;
  availableSamplers?: string[];
  comfyCapabilities?: Partial<ComfyServerCapabilities> | null;
}

export const QUICK_LOCAL_MODEL_SUGGESTIONS: ReadonlyArray<{
  id: string;
  label: string;
  backends: readonly ImageGenBackendType[];
}> = [
  {
    id: 'qwen-image-2.1-turbo.safetensors',
    label: 'Qwen Image 2.1 Turbo (8 steps · CFG 2.0)',
    backends: ['comfyui', 'custom-rest'],
  },
  {
    id: 'qwen_image_edit_fp8_e4m3fn.safetensors',
    label: 'Qwen Image 2.1 Edit FP8 (24 steps · CFG 4.0)',
    backends: ['comfyui', 'custom-rest'],
  },
  {
    id: 'flux1-schnell.safetensors',
    label: 'Flux.1 Schnell (4 steps · CFG 1.0)',
    backends: ['comfyui', 'a1111', 'custom-rest'],
  },
  {
    id: 'flux1-dev.safetensors',
    label: 'Flux.1 Dev (20 steps · CFG 3.5)',
    backends: ['comfyui', 'a1111', 'custom-rest'],
  },
  {
    id: 'sd_xl_turbo_1.0.safetensors',
    label: 'SDXL Turbo (4 steps · CFG 1.5)',
    backends: ['a1111', 'comfyui'],
  },
  {
    id: 'sdxl_lightning_4step.safetensors',
    label: 'SDXL Lightning (6 steps · CFG 2.0)',
    backends: ['a1111', 'comfyui'],
  },
  {
    id: 'juggernautXL_v9.safetensors',
    label: 'SDXL Checkpoint (28 steps · CFG 6.5)',
    backends: ['a1111', 'comfyui'],
  },
  {
    id: 'v1-5-pruned-emaonly.safetensors',
    label: 'SD 1.5 Checkpoint (25 steps · CFG 7.0)',
    backends: ['a1111', 'comfyui'],
  },
];

const SAMPLER_ALIAS_GROUPS: readonly string[][] = [
  ['euler', 'Euler'],
  ['euler_ancestral', 'Euler a'],
  ['dpmpp_2m', 'DPM++ 2M', 'DPM++ 2M Karras'],
  ['dpmpp_2m_sde', 'DPM++ 2M SDE', 'DPM++ 2M SDE Karras'],
  ['dpmpp_3m_sde', 'DPM++ 3M SDE'],
  ['ddim', 'DDIM'],
  ['uni_pc', 'UniPC'],
  ['lcm', 'LCM'],
];

/**
 * Matches a preferred sampler name against a backend's discovered sampler list.
 */
export function pickCompatibleSampler(
  preferredSampler: string,
  availableSamplers: readonly string[] = [],
  backend: ImageGenBackendType = 'comfyui'
): string {
  const pool =
    availableSamplers.length > 0 ? availableSamplers : DEFAULT_SAMPLERS_BY_BACKEND[backend] || [];
  if (pool.length === 0) return preferredSampler;

  const trimmed = preferredSampler.trim();
  if (pool.includes(trimmed)) return trimmed;

  const lower = trimmed.toLowerCase();
  const ciHit = pool.find((item) => item.toLowerCase() === lower);
  if (ciHit) return ciHit;

  const normalized = lower.replace(/[^a-z0-9]+/g, '');
  const normHit = pool.find(
    (item) => item.toLowerCase().replace(/[^a-z0-9]+/g, '') === normalized
  );
  if (normHit) return normHit;

  for (const group of SAMPLER_ALIAS_GROUPS) {
    const matchesPreferred = group.some(
      (alias) =>
        alias.toLowerCase() === lower ||
        alias.toLowerCase().replace(/[^a-z0-9]+/g, '') === normalized
    );
    if (!matchesPreferred) continue;
    for (const candidate of group) {
      const hit = pool.find((item) => item.toLowerCase() === candidate.toLowerCase());
      if (hit) return hit;
    }
  }

  return backend === 'a1111'
    ? pool.find((s) => /dpm\+\+\s*2m/i.test(s)) || pool.find((s) => /euler/i.test(s)) || pool[0]
    : pool.find((s) => /^euler$/i.test(s)) || pool[0];
}

/**
 * Resolves the optimal inference parameters (steps, CFG scale, sampler, denoise, Comfy pipeline)
 * for any recognized image generation/editing model family.
 */
export function resolveRecommendedModelSettings(
  input: ResolveModelPresetInput
): RecommendedModelProfile {
  const { backend, comfyPipeline, availableSamplers = [] } = input;
  const rawModel = String(input.model || '').trim();
  const lower = rawModel.toLowerCase();

  const resolveSampler = (preferred: string) =>
    pickCompatibleSampler(preferred, availableSamplers, backend);

  if (backend === 'gemini') {
    const isNanoBanana =
      lower.includes('nano-banana') || lower.includes('nano banana') || lower.includes('2.1');
    const resolvedId = rawModel || DEFAULT_ONLINE_GEMINI_IMAGE_MODEL;
    return {
      profileId: isNanoBanana ? 'gemini-nano-banana' : 'gemini-flash-image',
      label: isNanoBanana ? 'Nano Banana 2.1' : 'Gemini Flash Image',
      steps: 1,
      cfgScale: 1,
      sampler: 'auto',
      scheduler: 'auto',
      denoisingStrength: 0.7,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      rationale: isNanoBanana
        ? 'Cloud Auto · High-detail 1K/2K/4K synthesis'
        : 'Cloud Auto · Fast synthesis & AI Edit',
      isExplicitMatch: Boolean(resolvedId),
    };
  }

  // Qwen Image 2.1 Turbo / Qwen-Image-Turbo / Qwen Edit Turbo / Lightning
  const isQwen = /qwen/i.test(lower);
  const isFastDistilled =
    /(turbo|lightning|distill|lcm|(?:^|[^a-z0-9])(?:fast|4[-_ ]?step|8[-_ ]?step)(?:$|[^a-z0-9]))/i.test(
      lower
    );

  if (isQwen && isFastDistilled) {
    const turboSteps = /(?:^|[^a-z0-9])4[-_ ]?step(?:$|[^a-z0-9])/i.test(lower) ? 4 : 8;
    const sampler = resolveSampler(backend === 'a1111' ? 'Euler' : 'euler');
    return {
      profileId: 'qwen-image-2.1-turbo',
      label: 'Qwen Image 2.1 Turbo',
      steps: turboSteps,
      cfgScale: 2.0,
      sampler,
      scheduler: 'simple',
      denoisingStrength: 0.75,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'qwen-image',
      rationale: `${turboSteps} steps · CFG 2.0 · ${sampler} (distilled turbo)`,
      isExplicitMatch: true,
    };
  }

  // Standard Qwen Image 2.1 / Qwen-Image Edit
  if (isQwen || (backend === 'comfyui' && comfyPipeline === 'qwen-image')) {
    const sampler = resolveSampler(backend === 'a1111' ? 'Euler' : 'euler');
    return {
      profileId: 'qwen-image-2.1',
      label: 'Qwen Image 2.1',
      steps: 24,
      cfgScale: 4.0,
      sampler,
      scheduler: 'simple',
      denoisingStrength: 0.75,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'qwen-image',
      rationale: `24 steps · CFG 4.0 · ${sampler} · Simple flow`,
      isExplicitMatch: isQwen,
    };
  }

  // Flux Schnell / Flux Klein 4B / Flux Turbo
  if (
    /flux/i.test(lower) &&
    /(schnell|turbo|lightning|klein|(?:^|[^a-z0-9])4[-_ ]?step(?:$|[^a-z0-9]))/i.test(lower)
  ) {
    const sampler = resolveSampler(backend === 'a1111' ? 'Euler' : 'euler');
    return {
      profileId: 'flux-schnell',
      label: 'Flux Schnell',
      steps: 4,
      cfgScale: 1.0,
      sampler,
      scheduler: 'simple',
      denoisingStrength: 0.75,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'flux-unet',
      rationale: `4 steps · CFG 1.0 · ${sampler} (distilled)`,
      isExplicitMatch: true,
    };
  }

  // Flux.1 Dev / Pro / Flux UNET pipeline
  if (/flux/i.test(lower) || (backend === 'comfyui' && comfyPipeline === 'flux-unet')) {
    const isFlux = /flux/i.test(lower);
    const sampler = resolveSampler(backend === 'a1111' ? 'Euler' : 'euler');
    return {
      profileId: 'flux-dev',
      label: 'Flux.1 Dev',
      steps: 20,
      cfgScale: 3.5,
      sampler,
      scheduler: 'simple',
      denoisingStrength: 0.75,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'flux-unet',
      rationale: `20 steps · Guidance 3.5 · ${sampler}`,
      isExplicitMatch: isFlux,
    };
  }

  // Z-Image Turbo / Z-Image
  if (/z[-_ ]?image/i.test(lower)) {
    const isTurbo = /turbo/i.test(lower);
    const sampler = resolveSampler(backend === 'a1111' ? 'Euler' : 'euler');
    const recSteps = isTurbo ? 8 : 24;
    const recCfg = isTurbo ? 1.5 : 4.0;
    return {
      profileId: isTurbo ? 'z-image-turbo' : 'z-image',
      label: isTurbo ? 'Z-Image Turbo' : 'Z-Image',
      steps: recSteps,
      cfgScale: recCfg,
      sampler,
      scheduler: 'simple',
      denoisingStrength: 0.75,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'flux-unet',
      rationale: `${recSteps} steps · CFG ${recCfg.toFixed(1)} · ${sampler}`,
      isExplicitMatch: true,
    };
  }

  // SDXL Turbo
  if (/(sdxl|sd[-_ ]?xl).*turbo|turbo.*(sdxl|\bxl\b)/i.test(lower)) {
    const sampler = resolveSampler(backend === 'a1111' ? 'Euler a' : 'euler_ancestral');
    return {
      profileId: 'sdxl-turbo',
      label: 'SDXL Turbo',
      steps: 4,
      cfgScale: 1.5,
      sampler,
      scheduler: 'normal',
      denoisingStrength: 0.65,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'checkpoint',
      rationale: `4 steps · CFG 1.5 · ${sampler}`,
      isExplicitMatch: true,
    };
  }

  // SDXL Lightning / Hyper-SD / DMD2
  if (/(lightning|hyper[-_ ]?sd|dmd2)/i.test(lower)) {
    const recSteps = /(?:^|[^a-z0-9])8[-_ ]?step(?:$|[^a-z0-9])/i.test(lower)
      ? 8
      : /(?:^|[^a-z0-9])4[-_ ]?step(?:$|[^a-z0-9])/i.test(lower)
        ? 4
        : 6;
    const sampler = resolveSampler(backend === 'a1111' ? 'DPM++ 2M' : 'dpmpp_2m');
    return {
      profileId: 'sdxl-lightning',
      label: 'SDXL Lightning',
      steps: recSteps,
      cfgScale: 2.0,
      sampler,
      scheduler: 'sgm_uniform',
      denoisingStrength: 0.65,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'checkpoint',
      rationale: `${recSteps} steps · CFG 2.0 · ${sampler}`,
      isExplicitMatch: true,
    };
  }

  // LCM
  if (/(?:^|[^a-z0-9])lcm(?:$|[^a-z0-9])|latent[-_ ]?consistency/i.test(lower)) {
    const sampler = resolveSampler(backend === 'a1111' ? 'Euler' : 'lcm');
    return {
      profileId: 'lcm',
      label: 'LCM Fast',
      steps: 6,
      cfgScale: 1.8,
      sampler,
      scheduler: 'simple',
      denoisingStrength: 0.6,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'checkpoint',
      rationale: `6 steps · CFG 1.8 · ${sampler}`,
      isExplicitMatch: true,
    };
  }

  // SD 3 / SD 3.5
  if (/(?:^|[^a-z0-9])sd[-_ ]?3(?:\.5)?(?:$|[^a-z0-9])/i.test(lower)) {
    const isTurbo = /turbo/i.test(lower);
    const recSteps = isTurbo ? 4 : 28;
    const recCfg = isTurbo ? 1.5 : 4.5;
    const sampler = resolveSampler(backend === 'a1111' ? 'DPM++ 2M' : 'dpmpp_2m');
    return {
      profileId: isTurbo ? 'sd3-turbo' : 'sd3',
      label: isTurbo ? 'SD 3.5 Turbo' : 'SD 3.5',
      steps: recSteps,
      cfgScale: recCfg,
      sampler,
      scheduler: 'sgm_uniform',
      denoisingStrength: 0.7,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'checkpoint',
      rationale: `${recSteps} steps · CFG ${recCfg.toFixed(1)} · ${sampler}`,
      isExplicitMatch: true,
    };
  }

  // SDXL / Pony / Illustrious / NoobAI / Juggernaut / RealVis
  if (
    /(sdxl|sd[-_ ]?xl|(?:^|[^a-z0-9])xl(?:$|[^a-z0-9])|pony|illustrious|noob|juggernaut|realvis|protovision|animagine)/i.test(
      lower
    )
  ) {
    const sampler = resolveSampler(backend === 'a1111' ? 'DPM++ 2M Karras' : 'dpmpp_2m');
    return {
      profileId: 'sdxl-standard',
      label: 'SDXL Checkpoint',
      steps: 28,
      cfgScale: 6.5,
      sampler,
      scheduler: 'karras',
      denoisingStrength: 0.65,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      comfyPipeline: 'checkpoint',
      rationale: `28 steps · CFG 6.5 · ${sampler}`,
      isExplicitMatch: true,
    };
  }

  // SD 1.5
  if (/(sd[-_ ]?1\.?5|v1[-_ ]?5|dreamshaper|deliberate|photon|realisticvision)/i.test(lower)) {
    const sampler = resolveSampler(backend === 'a1111' ? 'DPM++ 2M Karras' : 'dpmpp_2m');
    return {
      profileId: 'sd15-standard',
      label: 'SD 1.5 Checkpoint',
      steps: 25,
      cfgScale: 7.0,
      sampler,
      scheduler: 'karras',
      denoisingStrength: 0.65,
      recommendedWidth: 512,
      recommendedHeight: 512,
      comfyPipeline: 'checkpoint',
      rationale: `25 steps · CFG 7.0 · ${sampler}`,
      isExplicitMatch: true,
    };
  }

  // Generic local/custom backend defaults
  if (backend === 'openai-images' || backend === 'custom-rest') {
    const sampler = resolveSampler(backend === 'openai-images' ? 'default' : 'euler');
    return {
      profileId: 'custom-rest-default',
      label: rawModel || 'Custom Model',
      steps: 28,
      cfgScale: 5.0,
      sampler,
      scheduler: 'normal',
      denoisingStrength: 0.65,
      recommendedWidth: 1024,
      recommendedHeight: 1024,
      rationale:
        backend === 'openai-images'
          ? 'OpenAI Images standard · 28 steps · CFG 5.0'
          : `28 steps · CFG 5.0 · ${sampler}`,
      isExplicitMatch: false,
    };
  }

  const defaultSampler = resolveSampler(backend === 'a1111' ? 'DPM++ 2M' : 'euler');
  const defaultSteps = backend === 'comfyui' ? 24 : 28;
  return {
    profileId: `${backend}-default`,
    label: rawModel || (backend === 'comfyui' ? 'ComfyUI Default' : 'SD WebUI Default'),
    steps: defaultSteps,
    cfgScale: 7.0,
    sampler: defaultSampler,
    scheduler: 'normal',
    denoisingStrength: 0.65,
    recommendedWidth: 1024,
    recommendedHeight: 1024,
    comfyPipeline: backend === 'comfyui' ? 'checkpoint' : undefined,
    rationale: `${defaultSteps} steps · CFG 7.0 · ${defaultSampler}`,
    isExplicitMatch: false,
  };
}

export function formatAutoTunedSummary(
  profile: RecommendedModelProfile,
  backend: ImageGenBackendType
): string {
  if (backend === 'gemini') {
    return `${profile.label} · Auto cloud settings`;
  }
  return `${profile.label} · ${profile.steps} steps · CFG ${profile.cfgScale.toFixed(1)} · ${profile.sampler}`;
}
