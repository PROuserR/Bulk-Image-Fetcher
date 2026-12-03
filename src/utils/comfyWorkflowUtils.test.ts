import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildQuickEditPresetPromptUpdate,
  buildSmartComfyGraph,
  computeMatchedAspectDimensions,
  deleteComfyWorkflowPreset,
  detectComfyPipelineFromModel,
  filterQuickEditPresets,
  formatComfyErrorResponse,
  injectUiControlsIntoComfyGraph,
  inspectComfyWorkflow,
  loadSavedComfyWorkflows,
  parseComfyServerCapabilities,
  pickBestClipForPipeline,
  pickBestVaeForPipeline,
  QUICK_EDIT_CATEGORIES,
  QUICK_EDIT_PRESETS,
  resolveComfyModelAndLoader,
  SAVED_COMFY_WORKFLOWS_KEY,
  saveComfyWorkflowPreset,
} from './comfyWorkflowUtils';

const BASE_PARAMS = {
  mode: 'txt2img' as const,
  prompt: 'architectural sunlit atrium with travertine stairs',
  negativePrompt: 'blurry, distorted',
  width: 1024,
  height: 1024,
  steps: 20,
  cfgScale: 4,
  sampler: 'euler',
  seed: 123456,
  batchCount: 1,
  denoisingStrength: 0.75,
};

test('parseComfyServerCapabilities discovers UNET, GGUF, CLIP, VAE, Checkpoints, and Qwen Edit nodes', () => {
  const { capabilities, models } = parseComfyServerCapabilities({
    CheckpointLoaderSimple: {
      input: { required: { ckpt_name: [['sdxl_base_1.0.safetensors']] } },
    },
    UNETLoader: {
      input: {
        required: {
          unet_name: [['qwen_image_edit_fp8_e4m3fn.safetensors', 'flux1-dev.safetensors']],
        },
      },
    },
    UnetLoaderGGUF: {
      input: { required: { unet_name: [['qwen_image_Q4_K_M.gguf']] } },
    },
    CLIPLoader: {
      input: {
        required: {
          clip_name: [['qwen_2.5_vl_7b_fp8_scaled.safetensors', 't5xxl_fp8_e4m3fn.safetensors']],
          type: [['qwen_image', 'flux', 'sd3']],
        },
      },
    },
    VAELoader: {
      input: {
        required: {
          vae_name: [['qwen_image_vae.safetensors', 'ae.safetensors']],
        },
      },
    },
    KSampler: {
      input: {
        required: {
          sampler_name: [['euler', 'dpmpp_2m']],
          scheduler: [['simple', 'normal']],
        },
      },
    },
    TextEncodeQwenImageEditPlus: { input: { required: {} } },
    ModelSamplingAuraFlow: { input: { required: {} } },
    EmptySD3LatentImage: { input: { required: {} } },
  });

  assert.equal(models.length, 4);
  assert.equal(models[0].id, 'qwen_image_edit_fp8_e4m3fn.safetensors');
  assert.equal(models[0].label, 'qwen_image_edit_fp8_e4m3fn.safetensors (Qwen / UNET)');
  assert.equal(models[2].label, 'qwen_image_Q4_K_M.gguf (GGUF)');
  assert.equal(capabilities.qwenEditNode, 'TextEncodeQwenImageEditPlus');
  assert.equal(capabilities.hasAuraFlow, true);
  assert.equal(capabilities.hasEmptySd3Latent, true);
  assert.deepEqual(capabilities.supportedClipTypes, ['qwen_image', 'flux', 'sd3']);
});

test('detectComfyPipelineFromModel, pickBestClipForPipeline, and pickBestVaeForPipeline resolve Qwen, Flux, and Checkpoint cleanly', () => {
  const caps = {
    unetModels: ['qwen_image_2.1.safetensors', 'custom_unet.safetensors'],
    ggufModels: ['qwen_edit.gguf'],
    checkpointModels: ['juggernautXL.safetensors'],
    clipModels: ['clip_l.safetensors', 'qwen_2.5_vl_7b_fp8_scaled.safetensors', 't5xxl_fp8_e4m3fn.safetensors'],
    vaeModels: ['ae.safetensors', 'qwen_image_vae.safetensors'],
  };

  assert.equal(detectComfyPipelineFromModel('qwen_image_2.1.safetensors', caps), 'qwen-image');
  assert.equal(detectComfyPipelineFromModel('flux1-dev.safetensors', caps), 'flux-unet');
  assert.equal(detectComfyPipelineFromModel('custom_unet.safetensors', caps), 'flux-unet');
  assert.equal(detectComfyPipelineFromModel('juggernautXL.safetensors', caps), 'checkpoint');

  assert.equal(
    pickBestClipForPipeline('qwen-image', caps.clipModels),
    'qwen_2.5_vl_7b_fp8_scaled.safetensors'
  );
  assert.equal(pickBestClipForPipeline('flux-unet', caps.clipModels), 't5xxl_fp8_e4m3fn.safetensors');
  assert.equal(pickBestVaeForPipeline('qwen-image', caps.vaeModels), 'qwen_image_vae.safetensors');
  assert.equal(pickBestVaeForPipeline('flux-unet', caps.vaeModels), 'ae.safetensors');
});

test('buildSmartComfyGraph builds zero-JSON Qwen 2.1 graphs for both Txt2Img and Edit modes', () => {
  const caps = {
    unetModels: ['qwen_image_2.1_fp8.safetensors'],
    ggufModels: ['qwen_image_edit.gguf'],
    clipModels: ['qwen_2.5_vl_7b_fp8_scaled.safetensors'],
    vaeModels: ['qwen_image_vae.safetensors'],
    supportedClipTypes: ['qwen_image'],
    schedulers: ['simple', 'normal'],
    hasAuraFlow: true,
    hasEmptySd3Latent: true,
    qwenEditNode: 'TextEncodeQwenImageEditPlus' as const,
  };

  const txtGraph = buildSmartComfyGraph({
    pipeline: 'qwen-image',
    params: BASE_PARAMS,
    model: 'qwen_image_2.1_fp8.safetensors',
    resolvedSeed: 42,
    capabilities: caps,
  }) as Record<string, any>;

  assert.equal(txtGraph['1'].class_type, 'UNETLoader');
  assert.equal(txtGraph['2'].class_type, 'CLIPLoader');
  assert.equal(txtGraph['2'].inputs.type, 'qwen_image');
  assert.equal(txtGraph['4'].class_type, 'ModelSamplingAuraFlow');
  assert.equal(txtGraph['5'].class_type, 'EmptySD3LatentImage');
  assert.equal(txtGraph['7'].class_type, 'CLIPTextEncode');
  assert.equal(txtGraph['7'].inputs.text, BASE_PARAMS.prompt);
  assert.equal(txtGraph['10'].inputs.scheduler, 'simple');

  const editGraph = buildSmartComfyGraph({
    pipeline: 'qwen-image',
    params: { ...BASE_PARAMS, mode: 'img2img', prompt: 'Make lighting golden hour' },
    model: 'qwen_image_edit.gguf',
    resolvedSeed: 99,
    capabilities: caps,
    uploadedInitFilename: 'uploaded_ref.png',
  }) as Record<string, any>;

  assert.equal(editGraph['1'].class_type, 'UnetLoaderGGUF');
  assert.equal(editGraph['5'].class_type, 'LoadImage');
  assert.equal(editGraph['5'].inputs.image, 'uploaded_ref.png');
  assert.equal(editGraph['6'].class_type, 'VAEEncode');
  assert.equal(editGraph['7'].class_type, 'TextEncodeQwenImageEditPlus');
  assert.equal(editGraph['7'].inputs.prompt, 'Make lighting golden hour');
  assert.deepEqual(editGraph['7'].inputs.image1, ['5', 0]);
  assert.equal(editGraph['10'].inputs.denoise, 1.0);
});

test('inspectComfyWorkflow detects raw Qwen Edit API graphs, placeholder graphs, and rejects UI layout JSON', () => {
  const rawQwenEditJson = JSON.stringify({
    '1': {
      class_type: 'UNETLoader',
      inputs: { unet_name: 'old_qwen.safetensors' },
    },
    '5': {
      class_type: 'LoadImage',
      inputs: { image: 'old_input.png' },
    },
    '7': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { clip: ['2', 0], vae: ['3', 0], image1: ['5', 0], prompt: 'Original edit' },
    },
    '8': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { clip: ['2', 0], vae: ['3', 0], image1: ['5', 0], prompt: 'Original neg' },
    },
    '10': {
      class_type: 'KSampler',
      inputs: {
        seed: 1,
        steps: 10,
        cfg: 7,
        sampler_name: 'euler',
        positive: ['7', 0],
        negative: ['8', 0],
      },
    },
  });

  const analysis = inspectComfyWorkflow(rawQwenEditJson);
  assert.equal(analysis.valid, true);
  assert.equal(analysis.format, 'api');
  assert.equal(analysis.hasPlaceholders, false);
  assert.equal(analysis.positiveNodes[0].nodeId, '7');
  assert.equal(analysis.positiveNodes[0].field, 'prompt');
  assert.equal(analysis.negativeNodes[0].nodeId, '8');
  assert.equal(analysis.loadImageNodes[0].nodeId, '5');
  assert.equal(analysis.samplerNodes[0].nodeId, '10');
  assert.equal(analysis.modelNodes[0].nodeId, '1');

  const uiLayout = inspectComfyWorkflow(JSON.stringify({ nodes: [{ id: 1 }], links: [] }));
  assert.equal(uiLayout.valid, false);
  assert.equal(uiLayout.format, 'ui-graph');
  assert.match(uiLayout.error || '', /Save \(API Format\)/);
});

test('injectUiControlsIntoComfyGraph injects UI controls cleanly and respects bind option overrides', () => {
  const rawQwenEditJson = JSON.stringify({
    '1': {
      class_type: 'UNETLoader',
      inputs: { unet_name: 'original_model.safetensors' },
    },
    '5': {
      class_type: 'LoadImage',
      inputs: { image: 'placeholder.png' },
    },
    '6': {
      class_type: 'EmptySD3LatentImage',
      inputs: { width: 512, height: 512, batch_size: 1 },
    },
    '7': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { prompt: 'Keep original prompt' },
    },
    '8': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { prompt: 'Keep original neg' },
    },
    '10': {
      class_type: 'KSampler',
      inputs: {
        seed: 1,
        steps: 12,
        cfg: 7,
        sampler_name: 'ddim',
        denoise: 0.5,
        positive: ['7', 0],
        negative: ['8', 0],
      },
    },
  });

  const injected = injectUiControlsIntoComfyGraph({
    rawJson: rawQwenEditJson,
    params: {
      ...BASE_PARAMS,
      mode: 'img2img',
      prompt: 'Change jacket to burgundy leather',
      negativePrompt: 'plastic, blurry',
      width: 1152,
      height: 896,
      steps: 24,
      cfgScale: 4.5,
      sampler: 'euler',
      denoisingStrength: 0.85,
    },
    model: 'qwen_image_edit_2.1.safetensors',
    resolvedSeed: 7777,
    uploadedInitFilename: 'pasted_ref.png',
  });

  const g = injected.prompt as Record<string, any>;
  assert.equal(g['1'].inputs.unet_name, 'qwen_image_edit_2.1.safetensors');
  assert.equal(g['5'].inputs.image, 'pasted_ref.png');
  assert.equal(g['6'].inputs.width, 1152);
  assert.equal(g['6'].inputs.height, 896);
  assert.equal(g['7'].inputs.prompt, 'Change jacket to burgundy leather');
  assert.equal(g['8'].inputs.prompt, 'plastic, blurry');
  assert.equal(g['10'].inputs.seed, 7777);
  assert.equal(g['10'].inputs.steps, 24);
  assert.equal(g['10'].inputs.cfg, 4.5);
  assert.equal(g['10'].inputs.sampler_name, 'euler');
  assert.equal(g['10'].inputs.denoise, 0.85);

  const partial = injectUiControlsIntoComfyGraph({
    rawJson: rawQwenEditJson,
    params: { ...BASE_PARAMS, prompt: 'Should not overwrite' },
    model: 'new_model.safetensors',
    resolvedSeed: 8888,
    bindOptions: { bindPrompts: false, bindModel: false },
  });
  const pg = partial.prompt as Record<string, any>;
  assert.equal(pg['7'].inputs.prompt, 'Keep original prompt');
  assert.equal(pg['1'].inputs.unet_name, 'original_model.safetensors');
  assert.equal(pg['10'].inputs.seed, 8888);
});

test('computeMatchedAspectDimensions snaps landscape, portrait, and square sizes cleanly to multiples of 64', () => {
  const landscape = computeMatchedAspectDimensions(1920, 1080);
  assert.equal(landscape.width % 64, 0);
  assert.equal(landscape.height % 64, 0);
  assert.ok(landscape.width > landscape.height);

  const portrait = computeMatchedAspectDimensions(600, 900);
  assert.equal(portrait.width % 64, 0);
  assert.equal(portrait.height % 64, 0);
  assert.ok(portrait.height > portrait.width);

  const square = computeMatchedAspectDimensions(1000, 1000);
  assert.equal(square.width, square.height);
});

test('saveComfyWorkflowPreset, loadSavedComfyWorkflows, and deleteComfyWorkflowPreset persist presets cleanly', () => {
  const prevWindow = (globalThis as any).window;
  const store = new Map<string, string>();
  try {
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };

    const first = saveComfyWorkflowPreset('Qwen 2.1 Edit', '{"1":{"class_type":"UNETLoader"}}');
    assert.equal(first.length, 1);
    assert.equal(first[0].name, 'Qwen 2.1 Edit');
    assert.ok(store.has(SAVED_COMFY_WORKFLOWS_KEY));

    const second = saveComfyWorkflowPreset('Qwen 2.1 Edit', '{"1":{"class_type":"KSampler"}}');
    assert.equal(second.length, 1);
    assert.equal(loadSavedComfyWorkflows()[0].workflowJson, '{"1":{"class_type":"KSampler"}}');

    const afterDelete = deleteComfyWorkflowPreset(second[0].id);
    assert.equal(afterDelete.length, 0);
    assert.equal(loadSavedComfyWorkflows().length, 0);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = prevWindow;
    }
  }
});

test('resolveComfyModelAndLoader handles DiffusionModelLoader, UNET weight_dtype, GGUF swap, and AIO checkpoints', () => {
  const { capabilities } = parseComfyServerCapabilities({
    CheckpointLoaderSimple: {
      input: { required: { ckpt_name: [['qwen_image_aio.safetensors']] } },
    },
    UNETLoader: {
      input: {
        required: {
          unet_name: [['Qwen\\qwen_image_2.1.safetensors']],
          weight_dtype: [['fp8_e4m3fn', 'default']],
        },
      },
    },
    DiffusionModelLoader: {
      input: {
        required: {
          model_name: [['qwen_diffusion_bf16.safetensors']],
        },
      },
    },
    UnetLoaderGGUF: {
      input: { required: { unet_name: [['qwen_image_edit_Q4.gguf']] } },
    },
    CLIPLoaderGGUF: {
      input: {
        required: {
          clip_name: [['qwen2.5-vl-7b-Q4_K_M.gguf']],
          type: [['qwen_image']],
        },
      },
    },
  });

  // Exact basename match preserves server's backslash path
  const byBasename = resolveComfyModelAndLoader('qwen_image_2.1.safetensors', 'qwen-image', capabilities);
  assert.equal(byBasename.loaderType, 'UNETLoader');
  assert.equal(byBasename.modelName, 'Qwen\\qwen_image_2.1.safetensors');

  // DiffusionModelLoader model resolves to DiffusionModelLoader
  const byDiff = resolveComfyModelAndLoader('qwen_diffusion_bf16.safetensors', 'qwen-image', capabilities);
  assert.equal(byDiff.loaderType, 'DiffusionModelLoader');

  // Checkpoint inside checkpointModels resolves to checkpoint pipeline even if name contains qwen
  assert.equal(detectComfyPipelineFromModel('qwen_image_aio.safetensors', capabilities), 'checkpoint');

  // buildSmartComfyGraph emits valid weight_dtype and swaps to CLIPLoaderGGUF when .gguf CLIP is picked
  const graph = buildSmartComfyGraph({
    pipeline: 'qwen-image',
    params: BASE_PARAMS,
    model: 'qwen_image_2.1.safetensors',
    resolvedSeed: 123,
    capabilities,
  }) as Record<string, any>;
  assert.equal(graph['1'].class_type, 'UNETLoader');
  assert.equal(graph['1'].inputs.unet_name, 'Qwen\\qwen_image_2.1.safetensors');
  assert.equal(graph['1'].inputs.weight_dtype, 'default');
  assert.equal(graph['2'].class_type, 'CLIPLoaderGGUF');
});

test('injectUiControlsIntoComfyGraph reconciles stale sample filenames and swaps loader against live capabilities', () => {
  const sampleWorkflow = JSON.stringify({
    '1': {
      class_type: 'UNETLoader',
      inputs: { unet_name: 'qwen_image_edit_fp8_e4m3fn.safetensors', weight_dtype: 'fp8_e8m0fnu' },
    },
    '2': {
      class_type: 'CLIPLoader',
      inputs: { clip_name: 'missing_clip.safetensors', type: 'qwen_image' },
    },
    '3': {
      class_type: 'VAELoader',
      inputs: { vae_name: 'missing_vae.safetensors' },
    },
    '5': { class_type: 'LoadImage', inputs: { image: 'placeholder.png' } },
    '7': { class_type: 'TextEncodeQwenImageEditPlus', inputs: { prompt: 'old', clip: ['2', 0], vae: ['3', 0], image1: ['5', 0] } },
    '8': { class_type: 'TextEncodeQwenImageEditPlus', inputs: { prompt: 'neg', clip: ['2', 0], vae: ['3', 0], image1: ['5', 0] } },
    '10': {
      class_type: 'KSampler',
      inputs: { seed: 1, steps: 20, cfg: 4, sampler_name: 'bogus_sampler', scheduler: 'bogus_sched', denoise: 1, positive: ['7', 0], negative: ['8', 0] },
    },
  });

  const caps = {
    unetLoaderModels: [],
    unetModels: [],
    diffusionModels: [],
    ggufModels: ['qwen-image-edit-Q4_K_M.gguf'],
    checkpointModels: [],
    clipModels: ['qwen2.5-vl-Q4_K_M.gguf'],
    ggufClipModels: ['qwen2.5-vl-Q4_K_M.gguf'],
    vaeModels: ['qwen_image_vae_fp16.safetensors'],
    supportedClipTypes: ['qwen_image'],
    samplers: ['euler'],
    schedulers: ['simple', 'normal'],
  };

  const out = injectUiControlsIntoComfyGraph({
    rawJson: sampleWorkflow,
    params: { ...BASE_PARAMS, mode: 'img2img', prompt: 'Clean studio light' },
    model: 'qwen-image-edit-Q4_K_M.gguf',
    resolvedSeed: 55,
    uploadedInitFilename: 'photo.png',
    capabilities: caps,
  });

  const g = out.prompt as Record<string, any>;
  assert.equal(g['1'].class_type, 'UnetLoaderGGUF');
  assert.equal(g['1'].inputs.unet_name, 'qwen-image-edit-Q4_K_M.gguf');
  assert.equal(g['2'].class_type, 'CLIPLoaderGGUF');
  assert.equal(g['2'].inputs.clip_name, 'qwen2.5-vl-Q4_K_M.gguf');
  assert.equal(g['3'].inputs.vae_name, 'qwen_image_vae_fp16.safetensors');
  assert.equal(g['10'].inputs.sampler_name, 'euler');
  assert.equal(g['10'].inputs.scheduler, 'simple');
});

test('formatComfyErrorResponse extracts complete node_errors without dropping details', () => {
  const payload = JSON.stringify({
    error: {
      type: 'prompt_outputs_failed_validation',
      message: 'Prompt outputs failed validation',
      details: '',
    },
    node_errors: {
      '1': {
        class_type: 'UNETLoader',
        errors: [
          {
            type: 'value_not_in_list',
            message: 'Value not in list',
            details: "unet_name: 'qwen_missing.safetensors' not in ['qwen_real.safetensors']",
          },
        ],
      },
    },
  });

  const formatted = formatComfyErrorResponse(400, payload);
  assert.match(formatted, /HTTP 400/);
  assert.match(formatted, /Node #1 \(UNETLoader\): Value not in list/);
  assert.match(formatted, /qwen_missing\.safetensors/);
});

test('QUICK_EDIT_PRESETS provide categorized Qwen 2.1 prompt edits without overriding CFG or steps', () => {
  assert.ok(QUICK_EDIT_PRESETS.length >= 14);
  const seen = new Set<string>();
  const nonAllCategories = QUICK_EDIT_CATEGORIES.filter((c) => c.id !== 'all').map((c) => c.id);

  for (const preset of QUICK_EDIT_PRESETS) {
    assert.equal(seen.has(preset.id), false, `Duplicate preset id: ${preset.id}`);
    seen.add(preset.id);
    assert.ok(nonAllCategories.includes(preset.category));
    assert.ok(preset.hint.trim().length > 15);
    assert.match(preset.prompt, /(unchanged|preserving|preserve|keep)/i);
    assert.equal('recommendedCfg' in preset, false, `Preset ${preset.id} must not override CFG`);
    assert.equal('recommendedSteps' in preset, false, `Preset ${preset.id} must not override steps`);

    const update = buildQuickEditPresetPromptUpdate(preset);
    assert.equal(update.prompt, preset.prompt);
    assert.equal('cfgScale' in update, false);
    assert.equal('steps' in update, false);
  }

  for (const requiredId of [
    'remove-watermark',
    'upscale-resolution',
    'extract-subject',
    'alpha-cutout',
    'replace-text',
  ]) {
    assert.ok(seen.has(requiredId), `Missing expected Qwen edit preset: ${requiredId}`);
  }

  assert.equal(filterQuickEditPresets('all').length, QUICK_EDIT_PRESETS.length);
  assert.ok(filterQuickEditPresets('cleanup').some((p) => p.id === 'remove-watermark'));
  assert.ok(filterQuickEditPresets('cleanup').some((p) => p.id === 'upscale-resolution'));
  assert.ok(filterQuickEditPresets('cutout').some((p) => p.id === 'extract-subject'));
  assert.ok(filterQuickEditPresets('relight').some((p) => p.id === 'replace-text'));
  assert.ok(filterQuickEditPresets('relight').some((p) => p.id === 'swap-outfit-shoes-refs'));
});

test('buildSmartComfyGraph wires uploadedExtraFilenames into Qwen 2.1 TextEncodeQwenImageEditPlus image2/image3 nodes', () => {
  const caps = {
    unetModels: ['qwen_image_2.1_fp8.safetensors'],
    ggufModels: [],
    checkpointModels: [],
    clipModels: ['qwen_2.5_vl_7b_fp8_scaled.safetensors'],
    vaeModels: ['qwen_image_vae.safetensors'],
    supportedClipTypes: ['qwen_image'],
    schedulers: ['simple', 'normal'],
    hasAuraFlow: true,
    hasEmptySd3Latent: true,
    qwenEditNode: 'TextEncodeQwenImageEditPlus' as const,
  };

  const graph = buildSmartComfyGraph({
    pipeline: 'qwen-image',
    params: {
      ...BASE_PARAMS,
      mode: 'img2img',
      prompt: 'Dress the person from image 1 in the outfit from image 2 and shoes from image 3',
    },
    model: 'qwen_image_2.1_fp8.safetensors',
    resolvedSeed: 123,
    capabilities: caps,
    uploadedInitFilename: 'person_01.png',
    uploadedExtraFilenames: ['outfit_ref.png', 'shoes_ref.png'],
  }) as Record<string, any>;

  assert.equal(graph['5'].class_type, 'LoadImage');
  assert.equal(graph['5'].inputs.image, 'person_01.png');
  assert.equal(graph['13'].class_type, 'LoadImage');
  assert.equal(graph['13'].inputs.image, 'outfit_ref.png');
  assert.equal(graph['14'].class_type, 'LoadImage');
  assert.equal(graph['14'].inputs.image, 'shoes_ref.png');

  assert.deepEqual(graph['7'].inputs.image1, ['5', 0]);
  assert.deepEqual(graph['7'].inputs.image2, ['13', 0]);
  assert.deepEqual(graph['7'].inputs.image3, ['14', 0]);
  assert.deepEqual(graph['8'].inputs.image2, ['13', 0]);
  assert.deepEqual(graph['8'].inputs.image3, ['14', 0]);
});

test('injectUiControlsIntoComfyGraph binds multi-LoadImage workflows and synthesizes Qwen image2/image3 nodes when needed', () => {
  const multiNodeWorkflow = JSON.stringify({
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'qwen.safetensors' } },
    '5': { class_type: 'LoadImage', inputs: { image: 'slot1.png' } },
    '13': { class_type: 'LoadImage', inputs: { image: 'slot2.png' } },
    '14': { class_type: 'LoadImage', inputs: { image: 'slot3.png' } },
    '7': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { prompt: 'edit', image1: ['5', 0], image2: ['13', 0], image3: ['14', 0] },
    },
    '10': {
      class_type: 'KSampler',
      inputs: { seed: 1, steps: 20, cfg: 4, sampler_name: 'euler', positive: ['7', 0] },
    },
  });

  const boundMulti = injectUiControlsIntoComfyGraph({
    rawJson: multiNodeWorkflow,
    params: { ...BASE_PARAMS, mode: 'img2img', prompt: 'Swap shoes & jacket' },
    model: 'qwen.safetensors',
    resolvedSeed: 42,
    uploadedInitFilename: 'person.png',
    uploadedExtraFilenames: ['jacket.png', 'sneakers.png'],
  }).prompt as Record<string, any>;

  assert.equal(boundMulti['5'].inputs.image, 'person.png');
  assert.equal(boundMulti['13'].inputs.image, 'jacket.png');
  assert.equal(boundMulti['14'].inputs.image, 'sneakers.png');

  // Single LoadImage Qwen Edit template should synthesize uip_ref_2 / uip_ref_3 automatically
  const singleNodeWorkflow = JSON.stringify({
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'qwen.safetensors' } },
    '5': { class_type: 'LoadImage', inputs: { image: 'slot1.png' } },
    '7': {
      class_type: 'TextEncodeQwenImageEditPlus',
      inputs: { prompt: 'edit', image1: ['5', 0] },
    },
    '10': {
      class_type: 'KSampler',
      inputs: { seed: 1, steps: 20, cfg: 4, sampler_name: 'euler', positive: ['7', 0] },
    },
  });

  const injectedSingle = injectUiControlsIntoComfyGraph({
    rawJson: singleNodeWorkflow,
    params: { ...BASE_PARAMS, mode: 'img2img', prompt: 'Swap outfit' },
    model: 'qwen.safetensors',
    resolvedSeed: 99,
    uploadedInitFilename: 'person_b.png',
    uploadedExtraFilenames: ['outfit_b.png', 'shoes_b.png'],
  }).prompt as Record<string, any>;

  assert.equal(injectedSingle['5'].inputs.image, 'person_b.png');
  assert.equal(injectedSingle.uip_ref_2.class_type, 'LoadImage');
  assert.equal(injectedSingle.uip_ref_2.inputs.image, 'outfit_b.png');
  assert.equal(injectedSingle.uip_ref_3.inputs.image, 'shoes_b.png');
  assert.deepEqual(injectedSingle['7'].inputs.image2, ['uip_ref_2', 0]);
  assert.deepEqual(injectedSingle['7'].inputs.image3, ['uip_ref_3', 0]);
});

