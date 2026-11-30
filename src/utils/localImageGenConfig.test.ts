import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildA1111Payload,
  buildComfyPromptPayload,
  buildCustomRestPayload,
  buildOpenAiImagesPayload,
  clampDimension,
  extractComfyHistoryImages,
  extractImagesFromA1111Response,
  extractImagesFromCustomRestResponse,
  extractImagesFromOpenAiResponse,
  generatedArtifactToScrapedImage,
  IMAGE_GEN_BACKEND_PRESETS,
  inspectModelFilename,
  isOnlineImageGenBackend,
  loadImageGenSettings,
  LOCAL_IMAGE_GEN_SETTINGS_EVENT,
  mapDimensionsToGeminiAspectRatio,
  normalizeImageGenBaseUrl,
  ONLINE_GEMINI_IMAGE_MODELS,
  pairCompanionModelFiles,
  parseA1111Models,
  parseA1111Samplers,
  parseComfyModels,
  parseOpenAiImageModels,
  resolveImageGenTransport,
  sanitizeCustomEndpointPath,
  sanitizeImageGenSettings,
  saveImageGenSettings,
  validateImageGenEndpointUrl,
} from './localImageGenConfig';

test('normalizeImageGenBaseUrl normalizes backend-specific suffixes cleanly', () => {
  assert.equal(
    normalizeImageGenBaseUrl('http://127.0.0.1:7860/sdapi/v1/txt2img/', 'a1111'),
    'http://127.0.0.1:7860'
  );
  assert.equal(
    normalizeImageGenBaseUrl('127.0.0.1:8188/prompt', 'comfyui'),
    'http://127.0.0.1:8188'
  );
  assert.equal(
    normalizeImageGenBaseUrl('http://127.0.0.1:8000', 'openai-images'),
    'http://127.0.0.1:8000/v1'
  );
  assert.equal(
    normalizeImageGenBaseUrl('https://render.example.com/v1/images/generations', 'openai-images'),
    'https://render.example.com/v1'
  );
  assert.equal(
    normalizeImageGenBaseUrl('http://127.0.0.1:9090/moss/', 'custom-rest'),
    'http://127.0.0.1:9090/moss'
  );
});

test('validateImageGenEndpointUrl blocks credentials and cloud metadata hosts', () => {
  const creds = validateImageGenEndpointUrl('http://user:pass@127.0.0.1:7860', 'a1111');
  assert.equal(creds.ok, false);

  const meta = validateImageGenEndpointUrl('http://169.254.169.254/', 'custom-rest');
  assert.equal(meta.ok, false);

  const scheme = validateImageGenEndpointUrl('ftp://127.0.0.1:7860', 'a1111');
  assert.equal(scheme.ok, false);

  const okLocal = validateImageGenEndpointUrl('192.168.1.44:8188', 'comfyui');
  assert.equal(okLocal.ok, true);
  if (okLocal.ok) {
    assert.equal(okLocal.normalizedUrl, 'http://192.168.1.44:8188');
  }
});

test('resolveImageGenTransport routes local/LAN directly offline and remote via proxy', () => {
  assert.equal(
    resolveImageGenTransport({ transport: 'auto', baseUrl: 'http://127.0.0.1:7860' }),
    'browser-direct'
  );
  assert.equal(
    resolveImageGenTransport({ transport: 'auto', baseUrl: 'http://10.0.0.25:8188' }),
    'browser-direct'
  );
  assert.equal(
    resolveImageGenTransport({ transport: 'auto', baseUrl: 'https://gpu.example.org/v1' }),
    'server-proxy'
  );
  assert.equal(
    resolveImageGenTransport({ transport: 'browser-direct', baseUrl: 'https://gpu.example.org/v1' }),
    'browser-direct'
  );
});

test('parseA1111Models, parseComfyModels, and parseOpenAiImageModels extract checkpoints & samplers', () => {
  const a1111Models = parseA1111Models([
    { title: 'flux1-dev.safetensors [abc123]', model_name: 'flux1-dev' },
    { title: 'juggernautXL.safetensors', model_name: 'juggernautXL' },
  ]);
  assert.deepEqual(a1111Models, [
    { id: 'flux1-dev.safetensors [abc123]', label: 'flux1-dev' },
    { id: 'juggernautXL.safetensors', label: 'juggernautXL' },
  ]);

  const samplers = parseA1111Samplers([{ name: 'DPM++ 2M' }, { name: 'Euler a' }]);
  assert.deepEqual(samplers, ['DPM++ 2M', 'Euler a']);

  const comfy = parseComfyModels({
    CheckpointLoaderSimple: {
      input: {
        required: {
          ckpt_name: [['moss_image_v1.safetensors', 'sdxl_base.safetensors']],
        },
      },
    },
    KSampler: {
      input: {
        required: {
          sampler_name: [['euler', 'dpmpp_2m']],
        },
      },
    },
  });
  assert.equal(comfy.models.length, 2);
  assert.equal(comfy.models[0].id, 'moss_image_v1.safetensors');
  assert.deepEqual(comfy.samplers, ['euler', 'dpmpp_2m']);

  const oaiModels = parseOpenAiImageModels({
    data: [{ id: 'moss-image-1' }, { id: 'sdxl-turbo' }],
  });
  assert.deepEqual(
    oaiModels.map((m) => m.id),
    ['moss-image-1', 'sdxl-turbo']
  );
});

test('buildA1111Payload and buildOpenAiImagesPayload and buildCustomRestPayload build valid txt2img and img2img payloads', () => {
  const params = {
    mode: 'img2img' as const,
    prompt: 'cinematic desert sunset',
    negativePrompt: 'blurry',
    width: 1024,
    height: 768,
    steps: 25,
    cfgScale: 6.5,
    sampler: 'Euler a',
    seed: 12345,
    batchCount: 2,
    denoisingStrength: 0.55,
    initImageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  };

  const a1111 = buildA1111Payload(params, 'moss-sdxl.safetensors');
  assert.equal(a1111.prompt, 'cinematic desert sunset');
  assert.equal(a1111.denoising_strength, 0.55);
  assert.deepEqual(a1111.init_images, ['data:image/png;base64,iVBORw0KGgo=']);
  assert.deepEqual(a1111.override_settings, { sd_model_checkpoint: 'moss-sdxl.safetensors' });

  const oai = buildOpenAiImagesPayload(params, 'moss-image');
  assert.equal(oai.size, '1024x768');
  assert.equal(oai.n, 2);
  assert.equal(oai.strength, 0.55);

  const custom = buildCustomRestPayload(params, 'moss-image');
  assert.equal(custom.num_inference_steps, 25);
  assert.equal(custom.init_image, 'data:image/png;base64,iVBORw0KGgo=');
});

test('buildComfyPromptPayload constructs default txt2img/img2img graphs and substitutes custom workflow tokens', () => {
  const defaultTxt = buildComfyPromptPayload({
    params: {
      mode: 'txt2img',
      prompt: 'mountain lake',
      negativePrompt: 'lowres',
      width: 1024,
      height: 1024,
      steps: 20,
      cfgScale: 7,
      sampler: 'euler',
      seed: 42,
      batchCount: 1,
      denoisingStrength: 0.7,
    },
    model: 'sdxl.safetensors',
    clientId: 'test-client',
  });
  assert.equal((defaultTxt.prompt['2'] as any).inputs.text, 'mountain lake');
  assert.equal((defaultTxt.prompt['6'] as any).inputs.seed, 42);
  assert.equal((defaultTxt.prompt['4'] as any).class_type, 'EmptyLatentImage');

  const customTpl = JSON.stringify({
    '10': {
      class_type: 'MossSampler',
      inputs: {
        prompt: '{{prompt}}',
        seed: '{{seed}}',
        width: '{{width}}',
        model: '{{model}}',
      },
    },
  });
  const customBuilt = buildComfyPromptPayload({
    params: {
      mode: 'txt2img',
      prompt: 'neon city',
      negativePrompt: '',
      width: 1344,
      height: 768,
      steps: 28,
      cfgScale: 5,
      sampler: 'euler',
      seed: 999,
      batchCount: 1,
      denoisingStrength: 0.7,
    },
    model: 'moss-image-v2',
    customWorkflowTemplate: customTpl,
  });
  assert.equal((customBuilt.prompt['10'] as any).inputs.prompt, 'neon city');
  assert.equal((customBuilt.prompt['10'] as any).inputs.seed, 999);
  assert.equal((customBuilt.prompt['10'] as any).inputs.width, 1344);
  assert.equal((customBuilt.prompt['10'] as any).inputs.model, 'moss-image-v2');
});

test('response extractors normalize base64 payloads, OpenAI data arrays, custom REST payloads, and ComfyUI history', () => {
  const a1111 = extractImagesFromA1111Response({
    images: ['iVBORw0KGgoAAAANSUhEUgAAAAE='],
    info: JSON.stringify({ seed: 777 }),
  });
  assert.equal(a1111.seed, 777);
  assert.ok(a1111.images[0].startsWith('data:image/png;base64,'));

  const oai = extractImagesFromOpenAiResponse({
    data: [{ b64_json: '/9j/4AAQSkZJRg==' }, { url: 'https://cdn.local/out.png' }],
  });
  assert.equal(oai.length, 2);
  assert.ok(oai[0].startsWith('data:image/jpeg;base64,'));
  assert.equal(oai[1], 'https://cdn.local/out.png');

  const custom = extractImagesFromCustomRestResponse({
    image: 'UklGRgAAAABXRUJQ',
    actual_seed: 888,
  });
  assert.equal(custom.seed, 888);
  assert.ok(custom.images[0].startsWith('data:image/webp;base64,'));

  const comfyHist = extractComfyHistoryImages(
    {
      'pid-1': {
        status: { completed: true },
        outputs: {
          '8': {
            images: [{ filename: 'out_00001_.png', subfolder: '', type: 'output' }],
          },
        },
      },
    },
    'pid-1'
  );
  assert.equal(comfyHist.completed, true);
  assert.equal(comfyHist.images[0].filename, 'out_00001_.png');
});

test('dimension clamping, endpoint path sanitization, ScrapedImage handoff, and storage persistence work cleanly', () => {
  assert.equal(clampDimension(1027), 1024);
  assert.equal(clampDimension(32, 512), 512);
  assert.equal(sanitizeCustomEndpointPath('v1/moss/generate'), '/v1/moss/generate');

  const scraped = generatedArtifactToScrapedImage({
    id: 'art-1',
    dataUrl: 'data:image/png;base64,AAA=',
    width: 1024,
    height: 1024,
    seed: 55,
    prompt: 'Brass Astronomical Astrolabe',
    negativePrompt: '',
    model: 'moss-image',
    backend: 'custom-rest',
    steps: 28,
    cfgScale: 5,
    sampler: 'euler',
    mode: 'txt2img',
    durationMs: 1200,
    createdAt: Date.now(),
  });
  assert.equal(scraped.resolutionTier, 'medium');
  assert.equal(scraped.format, 'png');
  assert.equal(scraped.filename, 'brass-astronomical-astrolabe-55.png');

  const prevWindow = (globalThis as any).window;
  const prevCustomEvent = (globalThis as any).CustomEvent;
  const store = new Map<string, string>();
  const dispatchedEvents: string[] = [];
  try {
    (globalThis as any).CustomEvent = class MockCustomEvent {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    };
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
      dispatchEvent: (ev: { type: string }) => {
        dispatchedEvents.push(ev.type);
        return true;
      },
    };
    const saved = saveImageGenSettings({
      backend: 'comfyui',
      baseUrl: 'http://127.0.0.1:8188/prompt',
      customEndpointPath: '/generate',
      model: 'moss.safetensors',
      transport: 'auto',
      comfyWorkflowTemplate: '',
    });
    assert.equal(saved.baseUrl, 'http://127.0.0.1:8188');
    assert.equal(loadImageGenSettings().backend, 'comfyui');
    assert.equal(loadImageGenSettings().model, 'moss.safetensors');
    assert.deepEqual(dispatchedEvents, [LOCAL_IMAGE_GEN_SETTINGS_EVENT]);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = prevWindow;
    }
    if (prevCustomEvent === undefined) {
      delete (globalThis as any).CustomEvent;
    } else {
      (globalThis as any).CustomEvent = prevCustomEvent;
    }
  }
});

test('Online Gemini image gen backend preset, sanitization, aspect ratio mapping, and artifact handoff work cleanly', () => {
  const geminiPreset = IMAGE_GEN_BACKEND_PRESETS.find((p) => p.backend === 'gemini');
  assert.ok(geminiPreset);
  assert.equal(geminiPreset.label, 'Online Gemini AI');
  assert.equal(geminiPreset.baseUrl, '');

  assert.equal(isOnlineImageGenBackend('gemini'), true);
  assert.equal(isOnlineImageGenBackend('a1111'), false);
  assert.equal(isOnlineImageGenBackend('comfyui'), false);
  assert.equal(ONLINE_GEMINI_IMAGE_MODELS.length, 2);

  // Sanitizing gemini normalizes baseUrl to empty string and enforces allowed model + imageSize
  const sanitizedDefault = sanitizeImageGenSettings({
    backend: 'gemini',
    baseUrl: 'http://127.0.0.1:7860',
    model: 'sdxl.safetensors',
  });
  assert.equal(sanitizedDefault.backend, 'gemini');
  assert.equal(sanitizedDefault.baseUrl, '');
  assert.equal(sanitizedDefault.model, 'gemini-3.1-flash-lite-image');
  assert.equal(sanitizedDefault.geminiImageSize, '1K');

  const sanitizedNanoBanana = sanitizeImageGenSettings({
    backend: 'gemini',
    model: 'gemini-nano-banana-2.1',
    geminiImageSize: '4K',
  });
  assert.equal(sanitizedNanoBanana.model, 'gemini-nano-banana-2.1');
  assert.equal(sanitizedNanoBanana.geminiImageSize, '4K');

  const sanitizedNano2K = sanitizeImageGenSettings({
    backend: 'gemini',
    model: 'gemini-nano-banana-2.1',
    geminiImageSize: '2K',
  });
  assert.equal(sanitizedNano2K.geminiImageSize, '2K');

  // Aspect ratio mapping across all 5 Gemini aspect ratios
  assert.equal(mapDimensionsToGeminiAspectRatio(1024, 1024), '1:1');
  assert.equal(mapDimensionsToGeminiAspectRatio(896, 1152), '3:4');
  assert.equal(mapDimensionsToGeminiAspectRatio(1152, 896), '4:3');
  assert.equal(mapDimensionsToGeminiAspectRatio(768, 1344), '9:16');
  assert.equal(mapDimensionsToGeminiAspectRatio(1344, 768), '16:9');

  // Artifact handoff uses Online AI attribution
  const onlineArtifact = generatedArtifactToScrapedImage({
    id: 'gem-1',
    dataUrl: 'data:image/png;base64,AAA=',
    width: 1344,
    height: 768,
    seed: 101,
    prompt: 'Sunlit concrete courtyard',
    negativePrompt: '',
    model: 'gemini-nano-banana-2.1',
    backend: 'gemini',
    steps: 1,
    cfgScale: 1,
    sampler: 'auto',
    mode: 'txt2img',
    durationMs: 2400,
    createdAt: Date.now(),
  });
  assert.equal(onlineArtifact.unshrinkMethod, 'Online AI (gemini-nano-banana-2.1)');
  assert.equal(onlineArtifact.filename, 'sunlit-concrete-courtyard-101.png');
});

test('buildComfyPromptPayload routes Qwen 2.1 auto pipeline without JSON and raw workflows without placeholders', () => {
  const autoQwen = buildComfyPromptPayload({
    params: {
      mode: 'img2img',
      prompt: 'Convert studio light to warm sunset glow',
      negativePrompt: 'blurry',
      width: 1024,
      height: 1024,
      steps: 20,
      cfgScale: 4,
      sampler: 'euler',
      seed: 314,
      batchCount: 1,
      denoisingStrength: 0.7,
    },
    model: 'qwen_image_edit_fp8_e4m3fn.safetensors',
    comfyPipeline: 'auto',
    comfyClipModel: 'qwen_2.5_vl_7b_fp8_scaled.safetensors',
    comfyVaeModel: 'qwen_image_vae.safetensors',
    uploadedInitFilename: 'ref_01.png',
    comfyCapabilities: {
      qwenEditNode: 'TextEncodeQwenImageEditPlus',
      hasAuraFlow: true,
    },
  });

  assert.equal((autoQwen.prompt['1'] as any).class_type, 'UNETLoader');
  assert.equal((autoQwen.prompt['2'] as any).inputs.clip_name, 'qwen_2.5_vl_7b_fp8_scaled.safetensors');
  assert.equal((autoQwen.prompt['7'] as any).class_type, 'TextEncodeQwenImageEditPlus');
  assert.equal((autoQwen.prompt['7'] as any).inputs.prompt, 'Convert studio light to warm sunset glow');
  assert.equal((autoQwen.prompt['5'] as any).inputs.image, 'ref_01.png');

  const rawTemplate = JSON.stringify({
    '1': { class_type: 'UNETLoader', inputs: { unet_name: 'old.safetensors' } },
    '2': { class_type: 'TextEncodeQwenImageEditPlus', inputs: { prompt: 'old' } },
    '3': {
      class_type: 'KSampler',
      inputs: { seed: 1, steps: 10, cfg: 5, positive: ['2', 0] },
    },
  });
  const injectedCustom = buildComfyPromptPayload({
    params: {
      mode: 'txt2img',
      prompt: 'Fresh UI prompt',
      negativePrompt: '',
      width: 1024,
      height: 1024,
      steps: 22,
      cfgScale: 4,
      sampler: 'euler',
      seed: 555,
      batchCount: 1,
      denoisingStrength: 0.7,
    },
    model: 'qwen_2.1.safetensors',
    comfyPipeline: 'custom-json',
    customWorkflowTemplate: rawTemplate,
    comfyAutoBind: { bindModel: false },
  });

  assert.equal((injectedCustom.prompt['2'] as any).inputs.prompt, 'Fresh UI prompt');
  assert.equal((injectedCustom.prompt['1'] as any).inputs.unet_name, 'old.safetensors');
  assert.equal((injectedCustom.prompt['3'] as any).inputs.seed, 555);

  const sanitizedComfy = sanitizeImageGenSettings({
    backend: 'comfyui',
    comfyPipeline: 'qwen-image',
    comfyClipModel: '  qwen_2.5_vl.safetensors  ',
    comfyVaeModel: ' qwen_image_vae.safetensors ',
    comfyAutoBind: { bindPrompts: true, bindInitImage: false } as any,
  });
  assert.equal(sanitizedComfy.comfyPipeline, 'qwen-image');
  assert.equal(sanitizedComfy.comfyClipModel, 'qwen_2.5_vl.safetensors');
  assert.equal(sanitizedComfy.comfyVaeModel, 'qwen_image_vae.safetensors');
  assert.equal(sanitizedComfy.comfyAutoBind?.bindInitImage, false);
  assert.equal(sanitizedComfy.comfyAutoBind?.bindPrompts, true);
});

test('python-builtin preset, GGUF/Turbo filename heuristics, and companion pairing work cleanly', () => {
  const pyPreset = IMAGE_GEN_BACKEND_PRESETS.find((p) => p.backend === 'python-builtin');
  assert.ok(pyPreset);
  assert.equal(pyPreset.label, 'Built-in Python (GGUF)');

  const sanitizedPy = sanitizeImageGenSettings({
    backend: 'python-builtin',
    baseUrl: 'http://127.0.0.1:9999',
    model: '/models/MOSS-Image-Base-UD-Q5_K_XL.gguf',
    pythonModelsDir: './models/image-gen',
    pythonDevice: 'cuda',
    pythonClipOnCpu: false,
  });
  assert.equal(sanitizedPy.backend, 'python-builtin');
  assert.equal(sanitizedPy.baseUrl, '');
  assert.equal(sanitizedPy.pythonDevice, 'cuda');
  assert.equal(sanitizedPy.pythonClipOnCpu, false);

  const moss = inspectModelFilename('MOSS-Image-Base-UD-Q5_K_XL.gguf');
  assert.equal(moss.family, 'moss-image');
  assert.equal(moss.quantTag, 'UD-Q5_K_XL');
  assert.equal(moss.role, 'diffusion');
  assert.equal(moss.isTurbo, false);
  assert.equal(moss.needsCompanionTextEncoder, true);
  assert.equal(moss.needsCompanionVae, true);

  const qwenTurbo = inspectModelFilename('qwen_image_2.1_turbo_Q4_K_M.gguf');
  assert.equal(qwenTurbo.family, 'qwen-image-turbo');
  assert.equal(qwenTurbo.quantTag, 'Q4_K_M');
  assert.equal(qwenTurbo.isTurbo, true);
  assert.equal(qwenTurbo.recommendedSteps, 8);
  assert.equal(qwenTurbo.recommendedCfg, 1.5);
  assert.equal(qwenTurbo.recommendedSampler, 'euler');

  const discovered = [
    {
      id: '/m/Qwen3.5-9B-Q8_0.gguf',
      path: '/m/Qwen3.5-9B-Q8_0.gguf',
      relativePath: 'Qwen3.5-9B-Q8_0.gguf',
      filename: 'Qwen3.5-9B-Q8_0.gguf',
      label: 'Qwen3.5-9B-Q8_0.gguf',
      sizeBytes: 100,
      role: 'text_encoder' as const,
      preset: inspectModelFilename('Qwen3.5-9B-Q8_0.gguf'),
    },
    {
      id: '/m/qwen_2.5_vl_7b_fp8_scaled.safetensors',
      path: '/m/qwen_2.5_vl_7b_fp8_scaled.safetensors',
      relativePath: 'qwen_2.5_vl_7b_fp8_scaled.safetensors',
      filename: 'qwen_2.5_vl_7b_fp8_scaled.safetensors',
      label: 'qwen_2.5_vl_7b_fp8_scaled.safetensors',
      sizeBytes: 100,
      role: 'text_encoder' as const,
      preset: inspectModelFilename('qwen_2.5_vl_7b_fp8_scaled.safetensors'),
    },
    {
      id: '/m/qwen_image_vae.safetensors',
      path: '/m/qwen_image_vae.safetensors',
      relativePath: 'qwen_image_vae.safetensors',
      filename: 'qwen_image_vae.safetensors',
      label: 'qwen_image_vae.safetensors',
      sizeBytes: 100,
      role: 'vae' as const,
      preset: inspectModelFilename('qwen_image_vae.safetensors'),
    },
    {
      id: '/m/ae.safetensors',
      path: '/m/ae.safetensors',
      relativePath: 'ae.safetensors',
      filename: 'ae.safetensors',
      label: 'ae.safetensors',
      sizeBytes: 100,
      role: 'vae' as const,
      preset: inspectModelFilename('ae.safetensors'),
    },
  ];

  const qwenPair = pairCompanionModelFiles('/m/qwen_image_2.1_turbo_Q4_K_M.gguf', discovered);
  assert.equal(qwenPair.textEncoderPath, '/m/qwen_2.5_vl_7b_fp8_scaled.safetensors');
  assert.equal(qwenPair.vaePath, '/m/qwen_image_vae.safetensors');

  const mossPair = pairCompanionModelFiles('/m/MOSS-Image-Base-UD-Q5_K_XL.gguf', discovered);
  assert.equal(mossPair.textEncoderPath, '/m/Qwen3.5-9B-Q8_0.gguf');
  assert.equal(mossPair.vaePath, '/m/ae.safetensors');
});

