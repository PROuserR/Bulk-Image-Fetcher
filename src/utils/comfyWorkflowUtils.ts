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
  ggufModels: string[];
  clipModels: string[];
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

export interface QuickEditPreset {
  id: string;
  label: string;
  prompt: string;
}

export const SAVED_COMFY_WORKFLOWS_KEY = 'uip_saved_comfy_workflows_v1';

export const COMFY_PROBE_NODE_NAMES = [
  'CheckpointLoaderSimple',
  'KSampler',
  'UNETLoader',
  'UnetLoaderGGUF',
  'DiffusionModelLoader',
  'CLIPLoader',
  'DualCLIPLoader',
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

export const QUICK_EDIT_PRESETS: QuickEditPreset[] = [
  {
    id: 'relight-golden',
    label: 'Golden Hour Relight',
    prompt:
      'Relight the scene with warm golden hour sunlight from the side, natural soft shadows, preserve subject identity and framing.',
  },
  {
    id: 'clean-backdrop',
    label: 'Clean Studio Backdrop',
    prompt:
      'Place the main subject against a clean seamless neutral studio backdrop with soft rim lighting, keep subject completely unchanged.',
  },
  {
    id: 'sharpen-restore',
    label: 'Restore & Enhance Detail',
    prompt:
      'Enhance fine textures, crisp micro-contrast, natural skin and fabric detail, remove compression artifacts while staying faithful to the original image.',
  },
  {
    id: 'cinematic-grade',
    label: 'Cinematic Film Still',
    prompt:
      'Transform lighting and atmosphere into a moody 35mm cinema still with rich shadow roll-off and subtle halation, maintain exact composition.',
  },
  {
    id: 'night-neon',
    label: 'Night Neon Atmosphere',
    prompt:
      'Convert the environment to an atmospheric night scene illuminated by soft cyan and amber reflections, preserve the subject pose and details.',
  },
];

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

export function parseComfyServerCapabilities(objectInfo: unknown): {
  capabilities: ComfyServerCapabilities;
  models: DiscoveredImageGenModel[];
} {
  const root =
    objectInfo && typeof objectInfo === 'object' ? (objectInfo as Record<string, any>) : {};

  const checkpointModels = extractStringOptions(root.CheckpointLoaderSimple, 'ckpt_name');
  const unetModels = [
    ...extractStringOptions(root.UNETLoader, 'unet_name'),
    ...extractStringOptions(root.DiffusionModelLoader, 'model_name'),
  ];
  const ggufModels = extractStringOptions(root.UnetLoaderGGUF, 'unet_name');
  const clipModels = [
    ...extractStringOptions(root.CLIPLoader, 'clip_name'),
    ...extractStringOptions(root.DualCLIPLoader, 'clip_name1'),
    ...extractStringOptions(root.DualCLIPLoader, 'clip_name2'),
  ].filter((v, idx, arr) => arr.indexOf(v) === idx);
  const vaeModels = extractStringOptions(root.VAELoader, 'vae_name');
  const samplers = extractStringOptions(root.KSampler, 'sampler_name');
  const schedulers = extractStringOptions(root.KSampler, 'scheduler');
  const supportedClipTypes = extractStringOptions(root.CLIPLoader, 'type');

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
      ggufModels,
      clipModels,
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

export function detectComfyPipelineFromModel(
  modelName: string,
  capabilities?: Partial<ComfyServerCapabilities> | null
): Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'> {
  const clean = String(modelName || '').trim();
  const lower = clean.toLowerCase();

  if (lower.includes('qwen')) {
    return 'qwen-image';
  }
  if (lower.includes('flux')) {
    return 'flux-unet';
  }

  if (capabilities?.unetModels?.includes(clean) || capabilities?.ggufModels?.includes(clean)) {
    if (lower.includes('qwen')) return 'qwen-image';
    return 'flux-unet';
  }

  if (capabilities?.checkpointModels?.includes(clean)) {
    return 'checkpoint';
  }

  if (
    !clean &&
    capabilities &&
    capabilities.unetModels?.some((m) => /qwen/i.test(m)) &&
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
  if (cleanCurrent && (clipModels.length === 0 || clipModels.includes(cleanCurrent))) {
    return cleanCurrent;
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
  if (cleanCurrent && (vaeModels.length === 0 || vaeModels.includes(cleanCurrent))) {
    return cleanCurrent;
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

export function buildSmartComfyGraph(options: {
  pipeline: Exclude<ComfyPipelinePreset, 'auto' | 'custom-json'>;
  params: ImageGenRequestParams;
  model: string;
  resolvedSeed: number;
  clipModel?: string;
  vaeModel?: string;
  capabilities?: Partial<ComfyServerCapabilities> | null;
  uploadedInitFilename?: string;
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
  } = options;

  const width = clampDimForPipeline(params.width);
  const height = clampDimForPipeline(params.height);
  const steps = Math.max(1, Math.min(150, Math.round(params.steps || 20)));
  const cfg = Math.max(1, Math.min(30, Number(params.cfgScale ?? 4)));
  const batchSize = Math.max(1, Math.min(4, Math.round(params.batchCount || 1)));
  const samplerName = params.sampler || 'euler';
  const isImg2Img = params.mode === 'img2img' && Boolean(uploadedInitFilename);
  const denoise = isImg2Img
    ? Math.max(0.01, Math.min(1, Number(params.denoisingStrength ?? 0.75)))
    : 1.0;

  if (pipeline === 'qwen-image') {
    const cleanModel =
      model.trim() ||
      capabilities?.unetModels?.find((m) => /qwen/i.test(m)) ||
      capabilities?.ggufModels?.find((m) => /qwen/i.test(m)) ||
      'qwen_image_edit_fp8_e4m3fn.safetensors';
    const isGguf =
      /\.gguf$/i.test(cleanModel) &&
      (capabilities?.ggufModels?.includes(cleanModel) ||
        !capabilities?.unetModels?.includes(cleanModel));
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

    const useAuraFlow = capabilities?.hasAuraFlow !== false;
    const modelSourceRef: [string, number] = useAuraFlow ? ['4', 0] : ['1', 0];

    const graph: Record<string, unknown> = {
      '1': isGguf
        ? {
            class_type: 'UnetLoaderGGUF',
            inputs: {
              unet_name: cleanModel,
            },
          }
        : {
            class_type: 'UNETLoader',
            inputs: {
              unet_name: cleanModel,
              weight_dtype: 'default',
            },
          },
      '2': {
        class_type: 'CLIPLoader',
        inputs: {
          clip_name: chosenClip,
          type: clipType,
          device: 'default',
        },
      },
      '3': {
        class_type: 'VAELoader',
        inputs: {
          vae_name: chosenVae,
        },
      },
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
          vae: ['3', 0],
        },
      };

      if (qwenEditClass === 'TextEncodeQwenImageEditPlus') {
        graph['7'] = {
          class_type: 'TextEncodeQwenImageEditPlus',
          inputs: {
            clip: ['2', 0],
            vae: ['3', 0],
            image1: ['5', 0],
            prompt: params.prompt,
          },
        };
        graph['8'] = {
          class_type: 'TextEncodeQwenImageEditPlus',
          inputs: {
            clip: ['2', 0],
            vae: ['3', 0],
            image1: ['5', 0],
            prompt: params.negativePrompt,
          },
        };
      } else if (qwenEditClass === 'TextEncodeQwenImageEdit') {
        graph['7'] = {
          class_type: 'TextEncodeQwenImageEdit',
          inputs: {
            clip: ['2', 0],
            vae: ['3', 0],
            image: ['5', 0],
            prompt: params.prompt,
          },
        };
        graph['8'] = {
          class_type: 'TextEncodeQwenImageEdit',
          inputs: {
            clip: ['2', 0],
            vae: ['3', 0],
            image: ['5', 0],
            prompt: params.negativePrompt,
          },
        };
      } else {
        graph['7'] = {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: params.prompt,
            clip: ['2', 0],
          },
        };
        graph['8'] = {
          class_type: 'CLIPTextEncode',
          inputs: {
            text: params.negativePrompt,
            clip: ['2', 0],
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

      graph['10'] = {
        class_type: 'KSampler',
        inputs: {
          seed: resolvedSeed,
          steps,
          cfg,
          sampler_name: samplerName,
          scheduler: capabilities?.schedulers?.includes('simple') ? 'simple' : 'normal',
          denoise: qwenEditClass ? 1.0 : denoise,
          model: modelSourceRef,
          positive: positiveRef,
          negative: ['8', 0],
          latent_image: ['6', 0],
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
          clip: ['2', 0],
        },
      };
      graph['8'] = {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.negativePrompt,
          clip: ['2', 0],
        },
      };
      graph['10'] = {
        class_type: 'KSampler',
        inputs: {
          seed: resolvedSeed,
          steps,
          cfg,
          sampler_name: samplerName,
          scheduler: capabilities?.schedulers?.includes('simple') ? 'simple' : 'normal',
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
        vae: ['3', 0],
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
    const cleanModel =
      model.trim() || capabilities?.unetModels?.[0] || 'flux1-dev.safetensors';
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

    const graph: Record<string, unknown> = {
      '1': {
        class_type: 'UNETLoader',
        inputs: {
          unet_name: cleanModel,
          weight_dtype: 'default',
        },
      },
      '2': {
        class_type: 'CLIPLoader',
        inputs: {
          clip_name: chosenClip,
          type: clipType,
          device: 'default',
        },
      },
      '3': {
        class_type: 'VAELoader',
        inputs: {
          vae_name: chosenVae,
        },
      },
      '4': {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.prompt,
          clip: ['2', 0],
        },
      },
      '5': {
        class_type: 'CLIPTextEncode',
        inputs: {
          text: params.negativePrompt,
          clip: ['2', 0],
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
          vae: ['3', 0],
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

    graph['9'] = {
      class_type: 'KSampler',
      inputs: {
        seed: resolvedSeed,
        steps,
        cfg: 1.0,
        sampler_name: samplerName,
        scheduler: capabilities?.schedulers?.includes('simple') ? 'simple' : 'normal',
        denoise,
        model: ['1', 0],
        positive: useGuidance ? ['6', 0] : ['4', 0],
        negative: ['5', 0],
        latent_image: ['8', 0],
      },
    };
    graph['10'] = {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['9', 0],
        vae: ['3', 0],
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
  const ckptName =
    model.trim() || capabilities?.checkpointModels?.[0] || 'v1-5-pruned-emaonly.safetensors';

  return {
    '1': {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: ckptName,
      },
    },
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
        }
      : {}),
    '6': {
      class_type: 'KSampler',
      inputs: {
        seed: resolvedSeed,
        steps,
        cfg,
        sampler_name: samplerName,
        scheduler: 'normal',
        denoise,
        model: ['1', 0],
        positive: ['2', 0],
        negative: ['3', 0],
        latent_image: isImg2Img ? ['5', 0] : ['4', 0],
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
  bindOptions?: Partial<ComfyAutoBindOptions>;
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

  const width = clampDimForPipeline(options.params.width);
  const height = clampDimForPipeline(options.params.height);
  const steps = Math.max(1, Math.round(options.params.steps || 24));
  const cfg = Number(options.params.cfgScale ?? 7);
  const batchSize = Math.max(1, Math.min(4, Math.round(options.params.batchCount || 1)));
  const sampler = options.params.sampler || 'euler';
  const denoise =
    options.params.mode === 'img2img'
      ? Math.max(0.01, Math.min(1, Number(options.params.denoisingStrength ?? 0.65)))
      : 1.0;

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
      for (const ref of analysis.loadImageNodes) {
        const node = hydrated[ref.nodeId];
        if (node?.inputs && 'image' in node.inputs) {
          node.inputs.image = options.uploadedInitFilename;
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

    if (bind.bindModel && options.model.trim()) {
      for (const ref of analysis.modelNodes) {
        const node = hydrated[ref.nodeId];
        if (node?.inputs && ref.field in node.inputs) {
          node.inputs[ref.field] = options.model.trim();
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
