/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  buildA1111Payload,
  buildComfyPromptPayload,
  buildCustomRestPayload,
  buildOpenAiImagesPayload,
  clampDimension,
  DEFAULT_SAMPLERS_BY_BACKEND,
  DiscoveredImageGenModel,
  extractComfyHistoryImages,
  extractImagesFromA1111Response,
  extractImagesFromCustomRestResponse,
  extractImagesFromOpenAiResponse,
  GeneratedImageArtifact,
  ImageGenBackendType,
  ImageGenEndpointSettings,
  ImageGenRequestParams,
  inspectComfyQueueStatus,
  mapDimensionsToGeminiAspectRatio,
  MAX_EXTRA_REFERENCE_IMAGES,
  ONLINE_GEMINI_IMAGE_MODELS,
  parseA1111Models,
  parseA1111Samplers,
  parseOpenAiImageModels,
  resolveConcreteSeed,
  resolveImageGenTransport,
  sanitizeCustomEndpointPath,
  selectGeminiTierForDimensions,
  stripDataUrlPrefix,
  validateImageGenEndpointUrl,
} from './localImageGenConfig';
import {
  COMFY_PROBE_NODE_NAMES,
  type ComfyServerCapabilities,
  formatComfyErrorResponse,
  loadCachedComfyCapabilities,
  parseComfyServerCapabilities,
  saveCachedComfyCapabilities,
} from './comfyWorkflowUtils';

export interface ImageGenDiscoveryResult {
  ok: boolean;
  models: DiscoveredImageGenModel[];
  samplers: string[];
  resolvedTransport: 'browser-direct' | 'server-proxy';
  normalizedBaseUrl?: string;
  comfyCapabilities?: ComfyServerCapabilities;
  error?: string;
}

export interface ImageGenProgressCallbacks {
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
  onProgress?: (fraction: number) => void;
  comfyCapabilities?: ComfyServerCapabilities | null;
  comfyTimeoutMs?: number;
  comfyPollIntervalMs?: number;
}

function formatDirectBrowserConnectionError(
  err: unknown,
  backend: ImageGenBackendType,
  targetUrl: string
): string {
  const msg = err instanceof Error ? err.message : String(err || 'Connection failed');
  const lower = msg.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('cors')
  ) {
    if (backend === 'comfyui') {
      return `Could not reach ComfyUI at ${targetUrl} from your browser (check that the server is running and CORS is enabled, e.g. --enable-cors-header).`;
    }
    if (backend === 'a1111') {
      return `Could not reach WebUI at ${targetUrl} from your browser (check --api and --cors-allow-origins flags).`;
    }
    return `Could not reach ${targetUrl} from your browser. Verify the server is running and allows browser origin requests (CORS), or switch routing to Server Proxy for remote hosts.`;
  }
  return msg;
}

async function discoverModelsDirectBrowser(
  backend: ImageGenBackendType,
  baseUrl: string,
  signal?: AbortSignal
): Promise<ImageGenDiscoveryResult> {
  try {
    if (backend === 'a1111') {
      const targetUrl = `${baseUrl}/sdapi/v1/sd-models`;
      const [modelsResp, samplersResp] = await Promise.all([
        fetch(targetUrl, {
          headers: { Accept: 'application/json' },
          signal: signal ?? AbortSignal.timeout(8000),
        }),
        fetch(`${baseUrl}/sdapi/v1/samplers`, {
          headers: { Accept: 'application/json' },
          signal: signal ?? AbortSignal.timeout(6000),
        }).catch(() => null),
      ]);

      if (!modelsResp.ok) {
        const txt = await modelsResp.text().catch(() => '');
        return {
          ok: false,
          models: [],
          samplers: DEFAULT_SAMPLERS_BY_BACKEND.a1111,
          resolvedTransport: 'browser-direct',
          normalizedBaseUrl: baseUrl,
          error: `HTTP ${modelsResp.status} from ${targetUrl}${txt ? `: ${txt.slice(0, 140)}` : ''}`,
        };
      }

      const modelsJson = await modelsResp.json();
      const samplersJson =
        samplersResp && samplersResp.ok ? await samplersResp.json().catch(() => []) : [];
      const parsedSamplers = parseA1111Samplers(samplersJson);
      return {
        ok: true,
        models: parseA1111Models(modelsJson),
        samplers:
          parsedSamplers.length > 0 ? parsedSamplers : DEFAULT_SAMPLERS_BY_BACKEND.a1111,
        resolvedTransport: 'browser-direct',
        normalizedBaseUrl: baseUrl,
      };
    }

    if (backend === 'comfyui') {
      const targetUrl = `${baseUrl}/object_info/CheckpointLoaderSimple`;
      const probeResults = await Promise.all(
        COMFY_PROBE_NODE_NAMES.map(async (nodeName, idx) => {
          const resp = await fetch(`${baseUrl}/object_info/${nodeName}`, {
            headers: { Accept: 'application/json' },
            signal: signal ?? AbortSignal.timeout(idx === 0 ? 8000 : 5000),
          }).catch(() => null);
          if (!resp) return { nodeName, ok: false, status: 0, json: {} };
          if (!resp.ok) {
            const txt = idx === 0 ? await resp.text().catch(() => '') : '';
            return { nodeName, ok: false, status: resp.status, txt, json: {} };
          }
          const json = await resp.json().catch(() => ({}));
          return { nodeName, ok: true, status: resp.status, json };
        })
      );

      const primary = probeResults[0];
      const anyOk = probeResults.some((r) => r.ok);
      if (!anyOk) {
        return {
          ok: false,
          models: [],
          samplers: DEFAULT_SAMPLERS_BY_BACKEND.comfyui,
          resolvedTransport: 'browser-direct',
          normalizedBaseUrl: baseUrl,
          error: primary?.status
            ? `HTTP ${primary.status} from ${targetUrl}${primary.txt ? `: ${primary.txt.slice(0, 140)}` : ''}`
            : formatDirectBrowserConnectionError(new Error('Failed to fetch'), 'comfyui', targetUrl),
        };
      }

      const mergedInfo: Record<string, unknown> = {};
      for (const r of probeResults) {
        if (r.ok && r.json && typeof r.json === 'object') {
          Object.assign(mergedInfo, r.json);
        }
      }

      const { capabilities, models } = parseComfyServerCapabilities(mergedInfo);
      saveCachedComfyCapabilities(baseUrl, capabilities);
      return {
        ok: true,
        models,
        samplers:
          capabilities.samplers.length > 0
            ? capabilities.samplers
            : DEFAULT_SAMPLERS_BY_BACKEND.comfyui,
        resolvedTransport: 'browser-direct',
        normalizedBaseUrl: baseUrl,
        comfyCapabilities: capabilities,
      };
    }

    // openai-images or custom-rest
    const targetUrl = `${baseUrl}/models`;
    const resp = await fetch(targetUrl, {
      headers: { Accept: 'application/json' },
      signal: signal ?? AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      return {
        ok: false,
        models: [],
        samplers: DEFAULT_SAMPLERS_BY_BACKEND[backend],
        resolvedTransport: 'browser-direct',
        normalizedBaseUrl: baseUrl,
        error: `HTTP ${resp.status} from ${targetUrl}${txt ? `: ${txt.slice(0, 140)}` : ''}`,
      };
    }
    const json = await resp.json();
    return {
      ok: true,
      models: parseOpenAiImageModels(json),
      samplers: DEFAULT_SAMPLERS_BY_BACKEND[backend],
      resolvedTransport: 'browser-direct',
      normalizedBaseUrl: baseUrl,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      samplers: DEFAULT_SAMPLERS_BY_BACKEND[backend],
      resolvedTransport: 'browser-direct',
      normalizedBaseUrl: baseUrl,
      error: formatDirectBrowserConnectionError(err, backend, baseUrl),
    };
  }
}

export async function discoverImageGenModels(
  settings: ImageGenEndpointSettings,
  signal?: AbortSignal
): Promise<ImageGenDiscoveryResult> {
  if (settings.backend === 'gemini') {
    try {
      const resp = await fetch('/api/ai/gemini/image-gen', {
        method: 'GET',
        cache: 'no-store',
        signal: signal ?? AbortSignal.timeout(8000),
      });
      const data = await resp.json().catch(() => ({}));
      const configured = Boolean(data?.configured);
      const models =
        Array.isArray(data?.models) && data.models.length > 0
          ? data.models
          : ONLINE_GEMINI_IMAGE_MODELS;
      return {
        ok: configured,
        models,
        samplers: DEFAULT_SAMPLERS_BY_BACKEND.gemini,
        resolvedTransport: 'server-proxy',
        error: configured
          ? undefined
          : 'Online AI requires GEMINI_API_KEY (billing-enabled for image generation) in Settings > Secrets.',
      };
    } catch (err: any) {
      return {
        ok: false,
        models: ONLINE_GEMINI_IMAGE_MODELS,
        samplers: DEFAULT_SAMPLERS_BY_BACKEND.gemini,
        resolvedTransport: 'server-proxy',
        error: err?.message || 'Unable to verify Online Gemini Image status.',
      };
    }
  }

  const validation = validateImageGenEndpointUrl(settings.baseUrl, settings.backend);
  if (!validation.ok) {
    return {
      ok: false,
      models: [],
      samplers: DEFAULT_SAMPLERS_BY_BACKEND[settings.backend],
      resolvedTransport: 'browser-direct',
      error: validation.error,
    };
  }

  const baseUrl = validation.normalizedUrl;
  const transport = resolveImageGenTransport({
    transport: settings.transport,
    baseUrl,
  });

  if (transport === 'browser-direct') {
    return discoverModelsDirectBrowser(settings.backend, baseUrl, signal);
  }

  try {
    const resp = await fetch('/api/ai/local-image-gen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'models',
        backend: settings.backend,
        baseUrl,
      }),
      signal: signal ?? AbortSignal.timeout(12_000),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      if (settings.transport === 'auto') {
        const fallback = await discoverModelsDirectBrowser(settings.backend, baseUrl, signal);
        if (fallback.ok) return fallback;
      }
      return {
        ok: false,
        models: [],
        samplers: DEFAULT_SAMPLERS_BY_BACKEND[settings.backend],
        resolvedTransport: 'server-proxy',
        normalizedBaseUrl: baseUrl,
        error: data?.error || `HTTP ${resp.status} from server proxy`,
      };
    }

    if (settings.backend === 'a1111') {
      const parsedSamplers = parseA1111Samplers(data?.samplers);
      return {
        ok: true,
        models: parseA1111Models(data?.models),
        samplers:
          parsedSamplers.length > 0 ? parsedSamplers : DEFAULT_SAMPLERS_BY_BACKEND.a1111,
        resolvedTransport: 'server-proxy',
        normalizedBaseUrl: baseUrl,
      };
    }

    if (settings.backend === 'comfyui') {
      const { capabilities, models } = parseComfyServerCapabilities(data?.objectInfo || data);
      saveCachedComfyCapabilities(baseUrl, capabilities);
      return {
        ok: true,
        models,
        samplers:
          capabilities.samplers.length > 0
            ? capabilities.samplers
            : DEFAULT_SAMPLERS_BY_BACKEND.comfyui,
        resolvedTransport: 'server-proxy',
        normalizedBaseUrl: baseUrl,
        comfyCapabilities: capabilities,
      };
    }

    return {
      ok: true,
      models: parseOpenAiImageModels(data),
      samplers: DEFAULT_SAMPLERS_BY_BACKEND[settings.backend],
      resolvedTransport: 'server-proxy',
      normalizedBaseUrl: baseUrl,
    };
  } catch (err: any) {
    if (settings.transport === 'auto') {
      const fallback = await discoverModelsDirectBrowser(settings.backend, baseUrl, signal);
      if (fallback.ok) return fallback;
    }
    return {
      ok: false,
      models: [],
      samplers: DEFAULT_SAMPLERS_BY_BACKEND[settings.backend],
      resolvedTransport: 'server-proxy',
      normalizedBaseUrl: baseUrl,
      error: err?.message || 'Failed to discover models.',
    };
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  const b64 = btoa(binary);
  const mime = (blob.type || 'image/png').split(';')[0] || 'image/png';
  return `data:${mime};base64,${b64}`;
}

async function ensureDisplayableDataUrl(urlOrDataUrl: string): Promise<string> {
  if (urlOrDataUrl.startsWith('data:image/')) {
    return urlOrDataUrl;
  }
  if (/^https?:\/\//i.test(urlOrDataUrl)) {
    try {
      const direct = await fetch(urlOrDataUrl);
      if (direct.ok) {
        return await blobToDataUrl(await direct.blob());
      }
    } catch {
      // Fallback via app proxy for CORS-restricted URLs
    }
    try {
      const proxied = await fetch(`/api/proxy?url=${encodeURIComponent(urlOrDataUrl)}`);
      if (proxied.ok) {
        return await blobToDataUrl(await proxied.blob());
      }
    } catch {
      // Keep original URL if proxy also fails
    }
  }
  return urlOrDataUrl;
}

async function normalizeDataUrlToExactResolution(
  dataUrl: string,
  targetWidth: number,
  targetHeight: number
): Promise<string> {
  if (
    typeof document === 'undefined' ||
    !dataUrl ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {
    return dataUrl;
  }
  const safeW = Math.min(4096, Math.max(64, Math.round(targetWidth)));
  const safeH = Math.min(4096, Math.max(64, Math.round(targetHeight)));

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = dataUrl;
    });
    const srcW = Math.max(1, img.naturalWidth || img.width || 1);
    const srcH = Math.max(1, img.naturalHeight || img.height || 1);
    if (srcW === safeW && srcH === safeH) {
      return dataUrl;
    }

    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Center-cover draw avoids squishing aspect ratios when upstream returns a nearby aspect tier
    const scale = Math.max(safeW / srcW, safeH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const dx = (safeW - drawW) / 2;
    const dy = (safeH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);

    return canvas.toDataURL('image/png');
  } catch {
    return dataUrl;
  }
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; ext: string } {
  const mimeMatch = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const ext =
    mime.includes('jpeg') || mime.includes('jpg')
      ? 'jpg'
      : mime.includes('webp')
        ? 'webp'
        : 'png';
  const b64 = stripDataUrlPrefix(dataUrl);
  const binStr = atob(b64);
  const len = binStr.length;
  const arr = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    arr[i] = binStr.charCodeAt(i);
  }
  return { blob: new Blob([arr], { type: mime }), ext };
}

const comfyUploadFilenameCache = new Map<string, string>();

async function uploadComfyReferenceImage(options: {
  baseUrl: string;
  transport: 'browser-direct' | 'server-proxy';
  dataUrl: string;
  prefix: string;
  signal?: AbortSignal;
  useCache?: boolean;
}): Promise<string> {
  const cacheKey = `${options.transport}::${options.baseUrl}::${options.dataUrl.length}::${options.dataUrl.slice(0, 96)}`;
  if (options.useCache) {
    const cached = comfyUploadFilenameCache.get(cacheKey);
    if (cached) return cached;
  }

  let uploadedName = '';
  if (options.transport === 'browser-direct') {
    const { blob, ext } = dataUrlToBlob(options.dataUrl);
    const form = new FormData();
    form.append('image', blob, `${options.prefix}-${Date.now()}.${ext}`);
    form.append('overwrite', 'true');
    const upResp = await fetch(`${options.baseUrl}/upload/image`, {
      method: 'POST',
      body: form,
      signal: options.signal,
    });
    if (!upResp.ok) {
      throw new Error(`ComfyUI image upload failed (HTTP ${upResp.status})`);
    }
    const upJson = await upResp.json();
    uploadedName = String(upJson?.name || upJson?.filename || '').trim();
  } else {
    const upResp = await fetch('/api/ai/local-image-gen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'comfy-upload',
        backend: 'comfyui',
        baseUrl: options.baseUrl,
        initImageDataUrl: options.dataUrl,
      }),
      signal: options.signal,
    });
    const upJson = await upResp.json().catch(() => ({}));
    if (!upResp.ok) {
      throw new Error(upJson?.error || `ComfyUI upload failed (HTTP ${upResp.status})`);
    }
    uploadedName = String(upJson?.name || upJson?.filename || '').trim();
  }

  if (options.useCache && uploadedName) {
    if (comfyUploadFilenameCache.size >= 32) {
      const oldestKey = comfyUploadFilenameCache.keys().next().value;
      if (oldestKey) comfyUploadFilenameCache.delete(oldestKey);
    }
    comfyUploadFilenameCache.set(cacheKey, uploadedName);
  }

  return uploadedName;
}

export async function generateImagesWithLocalBackend(
  settings: ImageGenEndpointSettings,
  params: ImageGenRequestParams,
  callbacks: ImageGenProgressCallbacks = {}
): Promise<GeneratedImageArtifact[]> {
  const promptTrimmed = params.prompt.trim();
  if (!promptTrimmed) {
    throw new Error('Enter a prompt to generate an image.');
  }

  const startedAt = Date.now();
  const concreteSeed = resolveConcreteSeed(params.seed);

  // ---------------- Online Gemini Cloud Image Generation ----------------
  if (settings.backend === 'gemini') {
    const modelName = settings.model || ONLINE_GEMINI_IMAGE_MODELS[0].id;
    const exactW =
      params.preserveExactResolution && params.targetPixelWidth
        ? Math.min(4096, Math.max(64, Math.round(params.targetPixelWidth)))
        : clampDimension(params.width);
    const exactH =
      params.preserveExactResolution && params.targetPixelHeight
        ? Math.min(4096, Math.max(64, Math.round(params.targetPixelHeight)))
        : clampDimension(params.height);
    const aspectRatio =
      params.aspectRatio || mapDimensionsToGeminiAspectRatio(exactW, exactH);
    const baseImageSize = params.imageSize || settings.geminiImageSize || '1K';
    const imageSize = params.preserveExactResolution
      ? selectGeminiTierForDimensions(exactW, exactH, baseImageSize)
      : baseImageSize;
    const isImg2Img = params.mode === 'img2img' && Boolean(params.initImageDataUrl);
    const cleanExtraRefs =
      isImg2Img && params.extraReferences?.length
        ? params.extraReferences
            .filter((r) => Boolean(r?.dataUrl?.trim()))
            .slice(0, MAX_EXTRA_REFERENCE_IMAGES)
            .map((r) => ({ label: r.label, dataUrl: r.dataUrl }))
        : undefined;

    callbacks.onStatus?.(
      isImg2Img
        ? params.img2imgSubMode === 'outpaint'
          ? `Outpainting canvas via Online ${modelName}...`
          : params.maskDataUrl
            ? `Inpainting masked area via Online ${modelName}...`
            : cleanExtraRefs?.length
              ? `Blending ${cleanExtraRefs.length + 1} reference images via Online ${modelName}...`
              : `Editing reference image via Online ${modelName}...`
        : `Generating via Online ${modelName}...`
    );
    callbacks.onProgress?.(0.2);

    const resp = await fetch('/api/ai/gemini/image-gen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelName,
        mode: params.mode,
        img2imgSubMode: isImg2Img ? params.img2imgSubMode : undefined,
        prompt: promptTrimmed,
        negativePrompt: params.negativePrompt,
        width: clampDimension(exactW),
        height: clampDimension(exactH),
        aspectRatio,
        imageSize,
        batchCount: params.batchCount,
        initImageDataUrl: isImg2Img ? params.initImageDataUrl : undefined,
        ...(isImg2Img && params.maskDataUrl ? { maskDataUrl: params.maskDataUrl } : {}),
        ...(isImg2Img && params.inpaintInvertMask ? { inpaintInvertMask: true } : {}),
        ...(isImg2Img && params.outpaintPadding ? { outpaintPadding: params.outpaintPadding } : {}),
        ...(cleanExtraRefs?.length ? { extraReferences: cleanExtraRefs } : {}),
      }),
      signal: callbacks.signal,
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || `Online Gemini image generation failed (HTTP ${resp.status}).`);
    }

    const rawImages: Array<{ dataUrl?: string }> = Array.isArray(data?.images)
      ? data.images
      : [];
    const rawDataUrls = rawImages
      .map((img) => (typeof img?.dataUrl === 'string' ? img.dataUrl : ''))
      .filter(Boolean);

    if (rawDataUrls.length === 0) {
      throw new Error('Online Gemini completed without returning any images.');
    }

    const finalDataUrls = params.preserveExactResolution
      ? await Promise.all(
          rawDataUrls.map((url) => normalizeDataUrlToExactResolution(url, exactW, exactH))
        )
      : rawDataUrls;

    callbacks.onProgress?.(1);
    const elapsed = Math.max(1, Date.now() - startedAt);
    return finalDataUrls.map((dataUrl, idx) => ({
      id: `gen-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      dataUrl,
      width: exactW,
      height: exactH,
      seed: concreteSeed + idx,
      prompt: promptTrimmed,
      negativePrompt: params.negativePrompt,
      model: data?.model || modelName,
      backend: 'gemini',
      steps: 1,
      cfgScale: 1,
      sampler: 'auto',
      mode: params.mode,
      durationMs: elapsed,
      createdAt: Date.now(),
      ...(isImg2Img && params.initImageDataUrl
        ? { sourceInitDataUrl: params.initImageDataUrl }
        : {}),
      ...(cleanExtraRefs?.length ? { sourceReferenceCount: cleanExtraRefs.length } : {}),
    }));
  }

  const validation = validateImageGenEndpointUrl(settings.baseUrl, settings.backend);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const baseUrl = validation.normalizedUrl;
  const transport = resolveImageGenTransport({
    transport: settings.transport,
    baseUrl,
  });

  const effectiveParams: ImageGenRequestParams = {
    ...params,
    prompt: promptTrimmed,
    width: clampDimension(params.width),
    height: clampDimension(params.height),
    seed: concreteSeed,
  };

  const outputPixelW =
    effectiveParams.preserveExactResolution && effectiveParams.targetPixelWidth
      ? Math.min(4096, Math.max(64, Math.round(effectiveParams.targetPixelWidth)))
      : effectiveParams.width;
  const outputPixelH =
    effectiveParams.preserveExactResolution && effectiveParams.targetPixelHeight
      ? Math.min(4096, Math.max(64, Math.round(effectiveParams.targetPixelHeight)))
      : effectiveParams.height;

  const makeArtifacts = async (
    rawUrls: string[],
    resolvedSeed?: number
  ): Promise<GeneratedImageArtifact[]> => {
    const rawDataUrls = await Promise.all(rawUrls.map((u) => ensureDisplayableDataUrl(u)));
    const dataUrls = effectiveParams.preserveExactResolution
      ? await Promise.all(
          rawDataUrls.map((url) =>
            normalizeDataUrlToExactResolution(url, outputPixelW, outputPixelH)
          )
        )
      : rawDataUrls;
    const elapsed = Math.max(1, Date.now() - startedAt);
    const seedVal = resolvedSeed ?? concreteSeed;
    return dataUrls.map((dataUrl, idx) => ({
      id: `gen-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      dataUrl,
      width: outputPixelW,
      height: outputPixelH,
      seed: seedVal + idx,
      prompt: effectiveParams.prompt,
      negativePrompt: effectiveParams.negativePrompt,
      model: settings.model || settings.backend,
      backend: settings.backend,
      steps: effectiveParams.steps,
      cfgScale: effectiveParams.cfgScale,
      sampler: effectiveParams.sampler,
      mode: effectiveParams.mode,
      durationMs: elapsed,
      createdAt: Date.now(),
      ...(effectiveParams.mode === 'img2img' && effectiveParams.initImageDataUrl
        ? { sourceInitDataUrl: effectiveParams.initImageDataUrl }
        : {}),
      ...(effectiveParams.mode === 'img2img' && effectiveParams.extraReferences?.length
        ? { sourceReferenceCount: effectiveParams.extraReferences.length }
        : {}),
    }));
  };

  // ---------------- Automatic1111 / Forge / SD.Next ----------------
  if (settings.backend === 'a1111') {
    const isImg2Img =
      effectiveParams.mode === 'img2img' && Boolean(effectiveParams.initImageDataUrl);
    const payload = buildA1111Payload(effectiveParams, settings.model);

    callbacks.onStatus?.(
      isImg2Img ? 'Running Img2Img diffusion pass...' : 'Generating with SD WebUI...'
    );
    callbacks.onProgress?.(0.08);

    // Optional live progress polling during generation
    let pollingActive = true;
    const pollLoop = (async () => {
      while (pollingActive && !callbacks.signal?.aborted) {
        await sleepAbortable(750, callbacks.signal).catch(() => {});
        if (!pollingActive || callbacks.signal?.aborted) break;
        try {
          const progResp =
            transport === 'browser-direct'
              ? await fetch(`${baseUrl}/sdapi/v1/progress?skip_current_image=true`, {
                  signal: callbacks.signal,
                })
              : await fetch('/api/ai/local-image-gen', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'a1111-progress',
                    backend: 'a1111',
                    baseUrl,
                  }),
                  signal: callbacks.signal,
                });
          if (progResp.ok) {
            const progData = await progResp.json().catch(() => null);
            if (typeof progData?.progress === 'number' && progData.progress > 0) {
              callbacks.onProgress?.(Math.min(0.96, Math.max(0.08, progData.progress)));
            }
          }
        } catch {
          // ignore progress poll hiccups
        }
      }
    })();

    try {
      let respJson: any;
      if (transport === 'browser-direct') {
        const endpoint = isImg2Img
          ? `${baseUrl}/sdapi/v1/img2img`
          : `${baseUrl}/sdapi/v1/txt2img`;
        let resp: Response;
        try {
          resp = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: callbacks.signal,
          });
        } catch (err: any) {
          if (err?.name === 'AbortError') throw err;
          throw new Error(formatDirectBrowserConnectionError(err, 'a1111', endpoint));
        }
        if (!resp.ok) {
          const errTxt = await resp.text().catch(() => '');
          throw new Error(
            `WebUI returned HTTP ${resp.status}${errTxt ? `: ${errTxt.slice(0, 220)}` : ''}`
          );
        }
        respJson = await resp.json();
      } else {
        const resp = await fetch('/api/ai/local-image-gen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'generate',
            backend: 'a1111',
            baseUrl,
            model: settings.model,
            params: effectiveParams,
          }),
          signal: callbacks.signal,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data?.error || `HTTP ${resp.status} from image generation proxy`);
        }
        respJson = data;
      }

      const extracted = extractImagesFromA1111Response(respJson);
      if (extracted.images.length === 0) {
        throw new Error('The WebUI endpoint completed without returning any image data.');
      }
      callbacks.onProgress?.(1);
      return await makeArtifacts(extracted.images, extracted.seed);
    } finally {
      pollingActive = false;
      void pollLoop;
    }
  }

  // ---------------- ComfyUI API ----------------
  if (settings.backend === 'comfyui') {
    let resolvedComfyCapabilities: ComfyServerCapabilities | null =
      callbacks.comfyCapabilities ?? loadCachedComfyCapabilities(baseUrl);

    if (!resolvedComfyCapabilities) {
      callbacks.onStatus?.('Inspecting ComfyUI server nodes & model folders...');
      const probed = await discoverImageGenModels(settings, callbacks.signal).catch(() => null);
      if (probed?.ok && probed.comfyCapabilities) {
        resolvedComfyCapabilities = probed.comfyCapabilities;
      }
    }

    let uploadedInitFilename: string | undefined;
    let uploadedMaskFilename: string | undefined;
    let uploadedExtraFilenames: string[] | undefined;
    if (effectiveParams.mode === 'img2img' && effectiveParams.initImageDataUrl) {
      const extraRefs = (effectiveParams.extraReferences || [])
        .filter((r) => Boolean(r?.dataUrl?.trim()))
        .slice(0, MAX_EXTRA_REFERENCE_IMAGES);

      callbacks.onStatus?.(
        effectiveParams.maskDataUrl
          ? 'Uploading base image and mask to ComfyUI...'
          : extraRefs.length > 0
            ? `Uploading ${extraRefs.length + 1} reference images to ComfyUI...`
            : 'Uploading reference image to ComfyUI...'
      );
      callbacks.onProgress?.(0.1);

      uploadedInitFilename = await uploadComfyReferenceImage({
        baseUrl,
        transport,
        dataUrl: effectiveParams.initImageDataUrl,
        prefix: 'uip-init',
        signal: callbacks.signal,
      });

      if (effectiveParams.maskDataUrl) {
        uploadedMaskFilename = await uploadComfyReferenceImage({
          baseUrl,
          transport,
          dataUrl: effectiveParams.maskDataUrl,
          prefix: 'uip-mask',
          signal: callbacks.signal,
        });
      }

      if (extraRefs.length > 0) {
        const extraNames: string[] = [];
        for (let idx = 0; idx < extraRefs.length; idx++) {
          const uploadedName = await uploadComfyReferenceImage({
            baseUrl,
            transport,
            dataUrl: extraRefs[idx].dataUrl,
            prefix: `uip-ref-${idx + 2}`,
            signal: callbacks.signal,
            useCache: true,
          });
          if (uploadedName) extraNames.push(uploadedName);
        }
        uploadedExtraFilenames = extraNames;
      }
    }

    callbacks.onStatus?.('Queueing ComfyUI workflow...');
    callbacks.onProgress?.(0.2);

    let promptId = '';
    let resolvedSeed = concreteSeed;

    if (transport === 'browser-direct') {
      const comfyPayload = buildComfyPromptPayload({
        params: effectiveParams,
        model: settings.model,
        customWorkflowTemplate: settings.comfyWorkflowTemplate,
        uploadedInitFilename,
        uploadedMaskFilename,
        uploadedExtraFilenames,
        comfyPipeline: settings.comfyPipeline,
        comfyClipModel: settings.comfyClipModel,
        comfyVaeModel: settings.comfyVaeModel,
        comfyCapabilities: resolvedComfyCapabilities,
        comfyAutoBind: settings.comfyAutoBind,
      });
      resolvedSeed = comfyPayload.resolvedSeed;

      let queueResp: Response;
      try {
        queueResp = await fetch(`${baseUrl}/prompt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: comfyPayload.prompt,
            client_id: comfyPayload.client_id,
          }),
          signal: callbacks.signal,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') throw err;
        throw new Error(formatDirectBrowserConnectionError(err, 'comfyui', `${baseUrl}/prompt`));
      }
      if (!queueResp.ok) {
        const errTxt = await queueResp.text().catch(() => '');
        throw new Error(formatComfyErrorResponse(queueResp.status, errTxt, queueResp.statusText));
      }
      const qJson = await queueResp.json();
      promptId = String(qJson?.prompt_id || '').trim();
    } else {
      const queueResp = await fetch('/api/ai/local-image-gen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          backend: 'comfyui',
          baseUrl,
          model: settings.model,
          comfyWorkflowTemplate: settings.comfyWorkflowTemplate,
          comfyPipeline: settings.comfyPipeline,
          comfyClipModel: settings.comfyClipModel,
          comfyVaeModel: settings.comfyVaeModel,
          comfyAutoBind: settings.comfyAutoBind,
          comfyCapabilities: resolvedComfyCapabilities,
          uploadedInitFilename,
          uploadedMaskFilename,
          uploadedExtraFilenames,
          params: effectiveParams,
        }),
        signal: callbacks.signal,
      });
      const qJson = await queueResp.json().catch(() => ({}));
      if (!queueResp.ok) {
        throw new Error(qJson?.error || `ComfyUI proxy error (HTTP ${queueResp.status})`);
      }
      promptId = String(qJson?.prompt_id || '').trim();
      if (typeof qJson?.resolvedSeed === 'number') {
        resolvedSeed = qJson.resolvedSeed;
      }
    }

    if (!promptId) {
      throw new Error('ComfyUI did not return a prompt_id.');
    }

    callbacks.onStatus?.('Executing nodes on ComfyUI...');
    const activeTimeoutMs = Math.max(20, callbacks.comfyTimeoutMs ?? 600_000); // 10 minutes active execution
    const maxTotalWaitMs = Math.max(activeTimeoutMs, activeTimeoutMs * 2); // Up to 20 minutes if queued behind pending jobs
    const pollStartedAt = Date.now();
    let execDeadline = pollStartedAt + activeTimeoutMs;
    const hardDeadline = pollStartedAt + maxTotalWaitMs;

    let outputRefs: { filename: string; subfolder: string; type: string }[] = [];
    let consecutivePollErrors = 0;
    let lastPollError = '';
    let consecutiveAbsentChecks = 0;
    let seenRunningOrPending = false;
    let lastStateHint = 'waiting for ComfyUI node outputs';

    const fetchComfyHistoryOnly = async (): Promise<{ ok: boolean; status: number; data: unknown; errorText?: string }> => {
      try {
        if (transport === 'browser-direct') {
          const resp = await fetch(`${baseUrl}/history/${encodeURIComponent(promptId)}`, {
            signal: callbacks.signal,
          });
          if (!resp.ok) {
            return { ok: false, status: resp.status, data: {}, errorText: `HTTP ${resp.status}` };
          }
          const data = await resp.json().catch(() => ({}));
          return { ok: true, status: resp.status, data };
        }
        const resp = await fetch('/api/ai/local-image-gen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'comfy-history',
            backend: 'comfyui',
            baseUrl,
            promptId,
          }),
          signal: callbacks.signal,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          return {
            ok: false,
            status: resp.status,
            data: {},
            errorText: String((data as any)?.error || `HTTP ${resp.status}`),
          };
        }
        return { ok: true, status: resp.status, data };
      } catch (err: any) {
        if (err?.name === 'AbortError') throw err;
        return { ok: false, status: 0, data: {}, errorText: err?.message || 'Network error' };
      }
    };

    const fetchComfyQueueOnly = async (): Promise<unknown> => {
      try {
        if (transport !== 'browser-direct') return null;
        const resp = await fetch(`${baseUrl}/queue`, {
          signal: callbacks.signal,
        });
        if (!resp.ok) return null;
        return await resp.json().catch(() => null);
      } catch (err: any) {
        if (err?.name === 'AbortError') throw err;
        return null;
      }
    };

    const fetchComfyStatusSnapshot = async (): Promise<{
      ok: boolean;
      status: number;
      histJson: unknown;
      queueJson: unknown;
      errorText?: string;
    }> => {
      if (transport === 'browser-direct') {
        const histRes = await fetchComfyHistoryOnly();
        if (!histRes.ok) {
          return {
            ok: false,
            status: histRes.status,
            histJson: {},
            queueJson: null,
            errorText: histRes.errorText,
          };
        }
        const immediateParsed = extractComfyHistoryImages(histRes.data, promptId);
        if (immediateParsed.error || (immediateParsed.completed && immediateParsed.images.length > 0)) {
          return {
            ok: true,
            status: histRes.status,
            histJson: histRes.data,
            queueJson: null,
          };
        }
        const queueJson = await fetchComfyQueueOnly();
        return {
          ok: true,
          status: histRes.status,
          histJson: histRes.data,
          queueJson,
        };
      }

      try {
        const resp = await fetch('/api/ai/local-image-gen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'comfy-status',
            backend: 'comfyui',
            baseUrl,
            promptId,
          }),
          signal: callbacks.signal,
        });
        const data = (await resp.json().catch(() => ({}))) as Record<string, any>;
        if (!resp.ok) {
          return {
            ok: false,
            status: resp.status,
            histJson: {},
            queueJson: null,
            errorText: String(data?.error || `HTTP ${resp.status}`),
          };
        }
        const histJson = 'history' in data ? data.history : data;
        const queueJson = 'queue' in data ? data.queue : null;
        return { ok: true, status: resp.status, histJson, queueJson };
      } catch (err: any) {
        if (err?.name === 'AbortError') throw err;
        return {
          ok: false,
          status: 0,
          histJson: {},
          queueJson: null,
          errorText: err?.message || 'Network error',
        };
      }
    };

    while (Date.now() < Math.min(execDeadline, hardDeadline)) {
      if (callbacks.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const snap = await fetchComfyStatusSnapshot();
      if (!snap.ok) {
        consecutivePollErrors += 1;
        lastPollError = snap.errorText || `HTTP ${snap.status}`;
        if (consecutivePollErrors >= 6) {
          throw new Error(
            `Lost connection to ComfyUI while polling workflow outputs (${lastPollError}).`
          );
        }
        const errDelay = callbacks.comfyPollIntervalMs ?? 1500;
        if (Date.now() + errDelay >= Math.min(execDeadline, hardDeadline)) break;
        await sleepAbortable(errDelay, callbacks.signal);
        continue;
      }

      consecutivePollErrors = 0;
      const parsedHist = extractComfyHistoryImages(snap.histJson, promptId);
      if (parsedHist.error) {
        throw new Error(parsedHist.error);
      }
      if (parsedHist.images.length > 0) {
        outputRefs = parsedHist.images;
        break;
      }
      if (parsedHist.completed && parsedHist.images.length === 0) {
        throw new Error(
          'ComfyUI finished executing the workflow without saving any image outputs. Check that your workflow includes a SaveImage or PreviewImage node (SaveImageWebsocket-only graphs do not expose HTTP history outputs).'
        );
      }

      const queueStatus = inspectComfyQueueStatus(snap.queueJson, promptId);
      const elapsedSec = Math.max(1, Math.round((Date.now() - pollStartedAt) / 1000));

      if (queueStatus.state === 'pending') {
        consecutiveAbsentChecks = 0;
        seenRunningOrPending = true;
        execDeadline = Math.min(hardDeadline, Date.now() + activeTimeoutMs);
        lastStateHint = `still pending in ComfyUI queue (#${queueStatus.pendingPosition ?? 1} ahead)`;
        callbacks.onStatus?.(
          `Queued in ComfyUI (#${queueStatus.pendingPosition ?? 1} in queue · ${elapsedSec}s)...`
        );
      } else if (queueStatus.state === 'running') {
        consecutiveAbsentChecks = 0;
        seenRunningOrPending = true;
        lastStateHint = 'actively executing nodes on ComfyUI';
        callbacks.onStatus?.(`Executing nodes on ComfyUI (${elapsedSec}s)...`);
      } else if (queueStatus.known && queueStatus.state === 'absent') {
        // Re-check history once after seeing the job absent from /queue to avoid race on completion
        const recheckHist = await fetchComfyHistoryOnly();
        if (recheckHist.ok) {
          const recheckParsed = extractComfyHistoryImages(recheckHist.data, promptId);
          if (recheckParsed.error) {
            throw new Error(recheckParsed.error);
          }
          if (recheckParsed.images.length > 0) {
            outputRefs = recheckParsed.images;
            break;
          }
          if (recheckParsed.completed && recheckParsed.images.length === 0) {
            throw new Error(
              'ComfyUI finished executing the workflow without saving any image outputs. Check that your workflow includes a SaveImage or PreviewImage node (SaveImageWebsocket-only graphs do not expose HTTP history outputs).'
            );
          }
        }
        consecutiveAbsentChecks += 1;
        lastStateHint = 'missing from ComfyUI queue and history';
        const absentThreshold = seenRunningOrPending ? 4 : 8;
        if (consecutiveAbsentChecks >= absentThreshold) {
          throw new Error(
            'ComfyUI job is no longer present in the queue or history (execution may have been cancelled, cleared, or ComfyUI restarted).'
          );
        }
      }

      const progressFrac = Math.min(
        0.92,
        0.22 + ((Date.now() - pollStartedAt) / Math.max(activeTimeoutMs, 60_000)) * 0.68
      );
      callbacks.onProgress?.(progressFrac);

      const adaptiveDelay =
        callbacks.comfyPollIntervalMs ??
        (elapsedSec < 15 ? 800 : elapsedSec < 90 ? 1200 : 1800);
      const remainingMs = Math.min(execDeadline, hardDeadline) - Date.now();
      if (remainingMs <= 0) break;
      await sleepAbortable(Math.min(adaptiveDelay, remainingMs), callbacks.signal);
    }

    if (outputRefs.length === 0) {
      const waitedSec = Math.max(1, Math.round((Date.now() - pollStartedAt) / 1000));
      throw new Error(
        `Timed out waiting for ComfyUI workflow outputs after ${waitedSec}s (${lastStateHint}). Check ComfyUI logs if a heavy model load or sampler node stalled.`
      );
    }

    callbacks.onStatus?.(`Fetching ${outputRefs.length} output image${outputRefs.length === 1 ? '' : 's'}...`);
    const resolvedDataUrls: string[] = [];

    for (const ref of outputRefs) {
      if (transport === 'browser-direct') {
        const qs = new URLSearchParams({
          filename: ref.filename,
          subfolder: ref.subfolder,
          type: ref.type,
        });
        const imgResp = await fetch(`${baseUrl}/view?${qs.toString()}`, {
          signal: callbacks.signal,
        });
        if (!imgResp.ok) {
          throw new Error(`Failed to fetch ComfyUI output ${ref.filename}`);
        }
        resolvedDataUrls.push(await blobToDataUrl(await imgResp.blob()));
      } else {
        const imgResp = await fetch('/api/ai/local-image-gen', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'comfy-view',
            backend: 'comfyui',
            baseUrl,
            filename: ref.filename,
            subfolder: ref.subfolder,
            type: ref.type,
          }),
          signal: callbacks.signal,
        });
        const imgJson = await imgResp.json().catch(() => ({}));
        if (!imgResp.ok || !imgJson?.dataUrl) {
          throw new Error(imgJson?.error || `Failed to load output ${ref.filename}`);
        }
        resolvedDataUrls.push(String(imgJson.dataUrl));
      }
    }

    callbacks.onProgress?.(1);
    return await makeArtifacts(resolvedDataUrls, resolvedSeed);
  }

  // ---------------- OpenAI Images API (/images/generations) ----------------
  if (settings.backend === 'openai-images') {
    callbacks.onStatus?.('Generating via OpenAI-compatible Images API...');
    callbacks.onProgress?.(0.25);

    const payload = buildOpenAiImagesPayload(effectiveParams, settings.model);
    let respJson: any;

    if (transport === 'browser-direct') {
      const endpoint = `${baseUrl}/images/generations`;
      let resp: Response;
      try {
        resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: callbacks.signal,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') throw err;
        throw new Error(formatDirectBrowserConnectionError(err, 'openai-images', endpoint));
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(
          `Images endpoint returned HTTP ${resp.status}${errTxt ? `: ${errTxt.slice(0, 220)}` : ''}`
        );
      }
      respJson = await resp.json();
    } else {
      const resp = await fetch('/api/ai/local-image-gen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          backend: 'openai-images',
          baseUrl,
          model: settings.model,
          params: effectiveParams,
        }),
        signal: callbacks.signal,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || `HTTP ${resp.status} from image generation proxy`);
      }
      respJson = data;
    }

    const images = extractImagesFromOpenAiResponse(respJson);
    if (images.length === 0) {
      throw new Error('The Images API completed without returning b64_json or url data.');
    }
    callbacks.onProgress?.(1);
    return await makeArtifacts(images, concreteSeed);
  }

  // ---------------- Custom REST (MOSS-Image / Diffusers / Custom API) ----------------
  callbacks.onStatus?.('Generating via custom local model API...');
  callbacks.onProgress?.(0.25);

  const customPath = sanitizeCustomEndpointPath(settings.customEndpointPath);
  const payload = buildCustomRestPayload(effectiveParams, settings.model);

  if (transport === 'browser-direct') {
    const endpoint = `${baseUrl}${customPath}`;
    let resp: Response;
    try {
      resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: callbacks.signal,
      });
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      throw new Error(formatDirectBrowserConnectionError(err, 'custom-rest', endpoint));
    }

    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => '');
      throw new Error(
        `Endpoint returned HTTP ${resp.status}${errTxt ? `: ${errTxt.slice(0, 220)}` : ''}`
      );
    }

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (contentType.startsWith('image/')) {
      const dataUrl = await blobToDataUrl(await resp.blob());
      callbacks.onProgress?.(1);
      return await makeArtifacts([dataUrl], concreteSeed);
    }

    const json = await resp.json();
    const extracted = extractImagesFromCustomRestResponse(json);
    if (extracted.images.length === 0) {
      throw new Error(
        'Custom endpoint responded with JSON, but no image field (images/image/data/output) was found.'
      );
    }
    callbacks.onProgress?.(1);
    return await makeArtifacts(extracted.images, extracted.seed ?? concreteSeed);
  }

  const proxyResp = await fetch('/api/ai/local-image-gen', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'generate',
      backend: 'custom-rest',
      baseUrl,
      customEndpointPath: customPath,
      model: settings.model,
      params: effectiveParams,
    }),
    signal: callbacks.signal,
  });

  const proxyJson = await proxyResp.json().catch(() => ({}));
  if (!proxyResp.ok) {
    throw new Error(proxyJson?.error || `HTTP ${proxyResp.status} from image generation proxy`);
  }

  const extracted = extractImagesFromCustomRestResponse(proxyJson);
  if (extracted.images.length === 0) {
    throw new Error('Custom endpoint completed without returning any image output.');
  }
  callbacks.onProgress?.(1);
  return await makeArtifacts(extracted.images, extracted.seed ?? concreteSeed);
}
