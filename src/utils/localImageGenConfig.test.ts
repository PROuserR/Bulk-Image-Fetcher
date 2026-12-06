import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildA1111Payload,
  buildComfyPromptPayload,
  buildCustomRestPayload,
  buildOpenAiImagesPayload,
  clampDimension,
  DEFAULT_A1111_BASE_URL,
  extractComfyHistoryImages,
  extractImagesFromA1111Response,
  extractImagesFromCustomRestResponse,
  extractImagesFromOpenAiResponse,
  generatedArtifactToScrapedImage,
  GEMINI_REST_SUB_PROTOCOLS,
  getImageGenStudioTabForBackend,
  IMAGE_GEN_BACKEND_PRESETS,
  IMAGE_GEN_STUDIO_TABS,
  inspectComfyQueueStatus,
  isOnlineImageGenBackend,
  loadImageGenSettings,
  LOCAL_IMAGE_GEN_SETTINGS_EVENT,
  mapDimensionsToGeminiAspectRatio,
  normalizeImageGenBaseUrl,
  ONLINE_GEMINI_IMAGE_MODELS,
  parseA1111Models,
  parseA1111Samplers,
  parseComfyModels,
  parseOpenAiImageModels,
  resolveBackendForStudioTab,
  resolveImageGenTargetDimensions,
  resolveImageGenTransport,
  sanitizeCustomEndpointPath,
  sanitizeImageGenSettings,
  saveImageGenSettings,
  selectGeminiTierForDimensions,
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

test('IMAGE_GEN_BACKEND_PRESETS excludes removed python-builtin backend and legacy settings fall back safely', () => {
  const pyPreset = IMAGE_GEN_BACKEND_PRESETS.find((p) => (p.backend as string) === 'python-builtin');
  assert.equal(pyPreset, undefined);

  const sanitizedLegacy = sanitizeImageGenSettings({
    backend: 'python-builtin' as any,
    baseUrl: '',
    model: '/models/MOSS-Image-Base-UD-Q5_K_XL.gguf',
  });
  assert.equal(sanitizedLegacy.backend, 'a1111');
  assert.equal(sanitizedLegacy.baseUrl, DEFAULT_A1111_BASE_URL);
});

test('resolveImageGenTargetDimensions preserves original pixels or switches cleanly to custom dimensions', () => {
  // Original Img2Img preserves exact 1920x1080 and flags exact normalization
  const orig = resolveImageGenTargetDimensions({
    mode: 'img2img',
    img2imgInputMode: 'single',
    img2imgSubMode: 'standard',
    resolutionMode: 'original',
    sourceNaturalSize: { width: 1920, height: 1080 },
    customWidth: 1024,
    customHeight: 1024,
  });
  assert.deepEqual(orig, {
    width: 1920,
    height: 1080,
    targetPixelWidth: 1920,
    targetPixelHeight: 1080,
    preserveExactResolution: true,
  });

  // Odd non-divisible-by-8 original dimensions align safely for diffusion while keeping exact targetPixel dims
  const oddOrig = resolveImageGenTargetDimensions({
    mode: 'img2img',
    img2imgInputMode: 'single',
    img2imgSubMode: 'inpaint',
    resolutionMode: 'original',
    sourceNaturalSize: { width: 1001, height: 751 },
    customWidth: 1024,
    customHeight: 1024,
  });
  assert.equal(oddOrig.width % 8, 0);
  assert.equal(oddOrig.height % 8, 0);
  assert.equal(oddOrig.targetPixelWidth, 1001);
  assert.equal(oddOrig.targetPixelHeight, 751);
  assert.equal(oddOrig.preserveExactResolution, true);

  // Custom mode overrides original dimensions
  const custom = resolveImageGenTargetDimensions({
    mode: 'img2img',
    img2imgInputMode: 'single',
    img2imgSubMode: 'standard',
    resolutionMode: 'custom',
    sourceNaturalSize: { width: 1920, height: 1080 },
    customWidth: 768,
    customHeight: 1152,
    enforceCustomExactPixels: true,
  });
  assert.deepEqual(custom, {
    width: 768,
    height: 1152,
    targetPixelWidth: 768,
    targetPixelHeight: 1152,
    preserveExactResolution: true,
  });

  // Outpaint always uses expanded frame geometry
  const outpaint = resolveImageGenTargetDimensions({
    mode: 'img2img',
    img2imgInputMode: 'single',
    img2imgSubMode: 'outpaint',
    resolutionMode: 'original',
    sourceNaturalSize: { width: 896, height: 1200 },
    outpaintTargetSize: { width: 2136, height: 1200 },
    customWidth: 1024,
    customHeight: 1024,
  });
  assert.equal(outpaint.targetPixelWidth, 2136);
  assert.equal(outpaint.targetPixelHeight, 1200);

  // Gemini tier auto-selection covers original/custom long edge cleanly
  assert.equal(selectGeminiTierForDimensions(896, 1200, '1K'), '1K');
  assert.equal(selectGeminiTierForDimensions(1920, 1080, '1K'), '2K');
  assert.equal(selectGeminiTierForDimensions(3840, 2160, '1K'), '4K');
});

test('IMAGE_GEN_STUDIO_TABS organizes image generation into three tabs: ComfyUI, Online Gemini / Custom REST, SD WebUI / Forge', () => {
  assert.equal(IMAGE_GEN_STUDIO_TABS.length, 3);
  assert.deepEqual(
    IMAGE_GEN_STUDIO_TABS.map((t) => t.id),
    ['comfyui', 'gemini-rest', 'a1111']
  );
  assert.deepEqual(
    IMAGE_GEN_STUDIO_TABS.map((t) => t.label),
    ['ComfyUI', 'Online Gemini / Custom REST', 'SD WebUI / Forge']
  );

  assert.equal(getImageGenStudioTabForBackend('comfyui'), 'comfyui');
  assert.equal(getImageGenStudioTabForBackend('gemini'), 'gemini-rest');
  assert.equal(getImageGenStudioTabForBackend('custom-rest'), 'gemini-rest');
  assert.equal(getImageGenStudioTabForBackend('openai-images'), 'gemini-rest');
  assert.equal(getImageGenStudioTabForBackend('a1111'), 'a1111');

  assert.equal(resolveBackendForStudioTab('comfyui', 'a1111'), 'comfyui');
  assert.equal(resolveBackendForStudioTab('a1111', 'comfyui'), 'a1111');
  assert.equal(resolveBackendForStudioTab('gemini-rest', 'comfyui'), 'gemini');
  assert.equal(resolveBackendForStudioTab('gemini-rest', 'custom-rest'), 'custom-rest');
  assert.equal(resolveBackendForStudioTab('gemini-rest', 'openai-images'), 'openai-images');
  assert.equal(GEMINI_REST_SUB_PROTOCOLS.length, 3);
});

test('extractComfyHistoryImages supports temp PreviewImage fallback, gifs image outputs, and execution_error messages', () => {
  // Prefers final 'output' over intermediate 'temp' PreviewImage nodes
  const preferOutput = extractComfyHistoryImages(
    {
      'pid-mix': {
        status: { completed: true, status_str: 'success' },
        outputs: {
          '9': { images: [{ filename: 'preview.png', subfolder: '', type: 'temp' }] },
          '12': { images: [{ filename: 'final.png', subfolder: 'sub', type: 'output' }] },
        },
      },
    },
    'pid-mix'
  );
  assert.equal(preferOutput.completed, true);
  assert.deepEqual(preferOutput.images, [
    { filename: 'final.png', subfolder: 'sub', type: 'output' },
  ]);

  // Falls back to temp PreviewImage or nodeOutput.gifs image files when no output type exists
  const tempAndGif = extractComfyHistoryImages(
    {
      'pid-alt': {
        status: { completed: true },
        outputs: {
          '5': { gifs: [{ filename: 'anim.webp', subfolder: '', type: 'output' }] },
        },
      },
    },
    'pid-alt'
  );
  assert.equal(tempAndGif.completed, true);
  assert.equal(tempAndGif.images[0].filename, 'anim.webp');

  // Extracts readable execution_error node diagnostics even when status_str is omitted
  const execErr = extractComfyHistoryImages(
    {
      'pid-err': {
        status: {
          completed: false,
          messages: [
            [
              'execution_error',
              {
                node_id: '10',
                node_type: 'KSampler',
                exception_message: 'CUDA out of memory',
              },
            ],
          ],
        },
        outputs: {},
      },
    },
    'pid-err'
  );
  assert.equal(execErr.completed, true);
  assert.match(execErr.error || '', /Node #10 \(KSampler\): CUDA out of memory/);
});

test('inspectComfyQueueStatus identifies running, pending position, absent, and unknown queue payloads', () => {
  const payload = {
    queue_running: [[10, 'job-run']],
    queue_pending: [
      [11, 'job-wait-1'],
      [12, 'job-wait-2'],
    ],
  };

  assert.deepEqual(inspectComfyQueueStatus(payload, 'job-run'), {
    known: true,
    state: 'running',
    runningCount: 1,
    pendingCount: 2,
  });
  assert.deepEqual(inspectComfyQueueStatus(payload, 'job-wait-2'), {
    known: true,
    state: 'pending',
    pendingPosition: 2,
    runningCount: 1,
    pendingCount: 2,
  });
  assert.deepEqual(inspectComfyQueueStatus(payload, 'job-gone'), {
    known: true,
    state: 'absent',
    runningCount: 1,
    pendingCount: 2,
  });
  assert.deepEqual(inspectComfyQueueStatus(null, 'job-run'), {
    known: false,
    state: 'absent',
    runningCount: 0,
    pendingCount: 0,
  });
});


