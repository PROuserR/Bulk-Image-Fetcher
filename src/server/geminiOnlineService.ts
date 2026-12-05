/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildCaptionPrompt,
  CaptionedImageResult,
  CaptionStyle,
  GemmaChatTurn,
  GemmaImageAttachment,
  parseCaptionModelOutput,
  stripModelThoughtBlocks,
} from '../utils/gemmaCaptionLogic';
import {
  DEFAULT_ONLINE_GEMINI_VISION_MODEL,
  ONLINE_GEMINI_VISION_MODELS,
} from '../utils/customLlmConfig';
import {
  DEFAULT_ONLINE_GEMINI_IMAGE_MODEL,
  GeminiAspectRatio,
  GeminiImageSize,
  MAX_EXTRA_REFERENCE_IMAGES,
  ONLINE_GEMINI_IMAGE_MODELS,
} from '../utils/localImageGenConfig';
import {
  buildInpaintPromptInstruction,
  buildOutpaintPromptInstruction,
  type Img2ImgEditSubMode,
  type OutpaintPadding,
} from '../utils/inpaintOutpaintLogic';
import { normalizeIncomingDataUrl } from './gemmaChatService';

export class GeminiOnlineError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

let cachedClient: { apiKey: string; client: GoogleGenAI } | null = null;

export function isGeminiApiKeyConfigured(): boolean {
  return Boolean((process.env.GEMINI_API_KEY || '').trim());
}

export function getOnlineGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new GeminiOnlineError(
      'Online AI requires GEMINI_API_KEY. Please configure or select an API key in Settings > Secrets.',
      400
    );
  }
  if (cachedClient && cachedClient.apiKey === apiKey) {
    return cachedClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClient = { apiKey, client };
  return client;
}

export function mapGeminiOnlineError(err: unknown): GeminiOnlineError {
  if (err instanceof GeminiOnlineError) return err;
  const raw = err instanceof Error ? err.message : String(err || 'Gemini AI error');
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return new GeminiOnlineError(
      'Gemini API key is invalid or missing. Check or select an API key in Settings > Secrets.',
      400
    );
  }
  if (lower.includes('permission_denied') || lower.includes('403')) {
    return new GeminiOnlineError(
      'Gemini API permission denied. Check your API key or billing permissions in Settings > Secrets.',
      403
    );
  }
  if (
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('billing')
  ) {
    return new GeminiOnlineError(
      'Gemini API quota exceeded or paid tier required. Upgrade to a billing-enabled API key in Settings > Secrets, or wait and retry.',
      429
    );
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return new GeminiOnlineError(
      `Requested Gemini model was not found or is unavailable (${raw}).`,
      404
    );
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('503') ||
    lower.includes('overloaded')
  ) {
    return new GeminiOnlineError(
      'Gemini AI service is temporarily busy. Please retry in a few seconds.',
      503
    );
  }
  return new GeminiOnlineError(raw || 'Online Gemini request failed.', 500);
}

export function resolveAllowedVisionModel(rawModel?: string): string {
  const clean = String(rawModel || '').trim();
  const valid = ONLINE_GEMINI_VISION_MODELS.some((m) => m.id === clean);
  return valid ? clean : DEFAULT_ONLINE_GEMINI_VISION_MODEL;
}

export function resolveAllowedImageModel(rawModel?: string): string {
  const clean = String(rawModel || '').trim();
  const valid = ONLINE_GEMINI_IMAGE_MODELS.some((m) => m.id === clean);
  return valid ? clean : DEFAULT_ONLINE_GEMINI_IMAGE_MODEL;
}

export function parseDataUrlToInlinePart(
  dataUrl: string
): { inlineData: { mimeType: string; data: string } } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl
    .trim()
    .match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const mimeRaw = match[1].toLowerCase();
  const mimeType = mimeRaw === 'image/jpg' ? 'image/jpeg' : mimeRaw;
  const data = match[2].replace(/\s+/g, '');
  if (!data) return null;
  return {
    inlineData: {
      mimeType,
      data,
    },
  };
}

type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

interface GeminiContentTurn {
  role: 'user' | 'model';
  parts: GeminiContentPart[];
}

export async function runGeminiVisionChatTurn(params: {
  model?: string;
  history: GemmaChatTurn[];
  userText: string;
  userImages?: GemmaImageAttachment[];
  systemPrompt?: string;
  signal?: AbortSignal;
  onDelta?: (delta: string) => void;
}): Promise<{ reply: string; durationMs: number; model: string }> {
  const startedAt = Date.now();
  const ai = getOnlineGeminiClient();
  const model = resolveAllowedVisionModel(params.model);

  const contents: GeminiContentTurn[] = [];
  const slicedHistory = (params.history || []).slice(-10);

  for (const turn of slicedHistory) {
    if (turn.role === 'assistant') {
      const cleanReply = (turn.text || '').trim();
      if (cleanReply) {
        contents.push({
          role: 'model',
          parts: [{ text: cleanReply }],
        });
      }
      continue;
    }

    const parts: GeminiContentPart[] = [];
    for (const img of (turn.images || []).slice(0, 6)) {
      const compactUrl = await normalizeIncomingDataUrl(img.dataUrl, 1024);
      const inlinePart = parseDataUrlToInlinePart(compactUrl);
      if (inlinePart) parts.push(inlinePart);
    }
    const turnText = (turn.text || '').trim();
    if (turnText) {
      parts.push({ text: turnText });
    } else if (parts.length > 0) {
      parts.push({ text: 'Describe these attached images.' });
    }
    if (parts.length > 0) {
      contents.push({ role: 'user', parts });
    }
  }

  const currentParts: GeminiContentPart[] = [];
  for (const img of (params.userImages || []).slice(0, 6)) {
    const compactUrl = await normalizeIncomingDataUrl(img.dataUrl, 1024);
    const inlinePart = parseDataUrlToInlinePart(compactUrl);
    if (inlinePart) currentParts.push(inlinePart);
  }
  const cleanUserText = (params.userText || '').trim();
  if (cleanUserText) {
    currentParts.push({ text: cleanUserText });
  } else if (currentParts.length > 0) {
    currentParts.push({
      text:
        currentParts.length === 1
          ? 'Describe this image in detail.'
          : `Analyze and compare these ${currentParts.length} attached images.`,
    });
  }

  if (currentParts.length === 0) {
    throw new GeminiOnlineError('Please enter a message or attach an image.', 400);
  }

  contents.push({ role: 'user', parts: currentParts });

  const systemInstruction =
    (params.systemPrompt || '').trim() ||
    'You are an accurate, helpful multimodal vision assistant. Analyze attached images clearly and answer follow-up questions concisely.';

  const thinkingLevel =
    model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

  try {
    const streamResponse = await ai.models.generateContentStream({
      model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel },
      },
    });

    let fullText = '';
    for await (const chunk of streamResponse) {
      if (params.signal?.aborted) break;
      const chunkText = chunk.text;
      if (typeof chunkText === 'string' && chunkText.length > 0) {
        fullText += chunkText;
        params.onDelta?.(chunkText);
      }
    }

    return {
      reply: stripModelThoughtBlocks(fullText),
      durationMs: Date.now() - startedAt,
      model,
    };
  } catch (err) {
    throw mapGeminiOnlineError(err);
  }
}

const STRUCTURED_CAPTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    caption: {
      type: Type.STRING,
      description: 'Concise 1-sentence summary of the image.',
    },
    detailedDescription: {
      type: Type.STRING,
      description:
        '2-4 sentence visual description covering subjects, composition, objects, lighting, and background.',
    },
    subjects: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Short noun phrases for main subjects.',
    },
    tags: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '5 to 10 lowercase descriptive keywords.',
    },
    setting: {
      type: Type.STRING,
      description: 'Short phrase describing the environment or background.',
    },
  },
  required: ['caption', 'detailedDescription', 'subjects', 'tags', 'setting'],
};

export async function captionSingleImageWithGeminiOnline(params: {
  model?: string;
  id: string;
  filename: string;
  relativePath: string;
  dataUrl: string;
  style: CaptionStyle;
  customPrompt?: string;
}): Promise<CaptionedImageResult> {
  const startedAt = Date.now();
  try {
    const ai = getOnlineGeminiClient();
    const model = resolveAllowedVisionModel(params.model);
    const compactDataUrl = await normalizeIncomingDataUrl(params.dataUrl, 768);
    const inlinePart = parseDataUrlToInlinePart(compactDataUrl);
    if (!inlinePart) {
      throw new GeminiOnlineError('Invalid image payload for captioning.', 400);
    }

    const promptText = buildCaptionPrompt(params.style, params.customPrompt);
    const thinkingLevel =
      model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [inlinePart, { text: promptText }],
      },
      config: {
        systemInstruction:
          'You are an objective computer-vision image captioner. Describe only what is visibly present.',
        thinkingConfig: { thinkingLevel },
        ...(params.style === 'structured'
          ? {
              responseMimeType: 'application/json',
              responseSchema: STRUCTURED_CAPTION_SCHEMA,
            }
          : {}),
      },
    });

    const rawOutput = (response.text ?? '').trim();
    if (!rawOutput) {
      throw new GeminiOnlineError('Gemini vision returned an empty caption response.', 502);
    }
    const parsed = parseCaptionModelOutput(rawOutput, params.style);
    return {
      id: params.id,
      filename: params.filename,
      relativePath: params.relativePath,
      style: params.style,
      caption: parsed.caption,
      detailedDescription: parsed.detailedDescription,
      subjects: parsed.subjects,
      tags: parsed.tags,
      setting: parsed.setting,
      durationMs: Date.now() - startedAt,
    };
  } catch (err) {
    const mapped = mapGeminiOnlineError(err);
    return {
      id: params.id,
      filename: params.filename,
      relativePath: params.relativePath,
      style: params.style,
      caption: '',
      detailedDescription: '',
      subjects: [],
      tags: [],
      setting: '',
      durationMs: Date.now() - startedAt,
      error: mapped.message,
    };
  }
}

export function buildGeminiImageGenerationParts(params: {
  mode: 'txt2img' | 'img2img';
  img2imgSubMode?: Img2ImgEditSubMode;
  effectivePrompt: string;
  initImageDataUrl?: string;
  maskDataUrl?: string;
  inpaintInvertMask?: boolean;
  outpaintPadding?: Partial<OutpaintPadding>;
  extraReferences?: Array<{ label?: string; dataUrl: string }>;
}): GeminiContentPart[] {
  const parts: GeminiContentPart[] = [];
  const cleanExtra = (params.extraReferences || [])
    .filter((ref) => ref && typeof ref.dataUrl === 'string' && ref.dataUrl.trim())
    .slice(0, MAX_EXTRA_REFERENCE_IMAGES);

  let finalPrompt = params.effectivePrompt;

  if (params.mode === 'img2img') {
    if (!params.initImageDataUrl) {
      throw new GeminiOnlineError(
        'Upload or select a reference image for Image-to-Image generation.',
        400
      );
    }
    const initPart = parseDataUrlToInlinePart(params.initImageDataUrl);
    if (!initPart) {
      throw new GeminiOnlineError('Invalid reference image format.', 400);
    }

    const maskPart = params.maskDataUrl ? parseDataUrlToInlinePart(params.maskDataUrl) : null;

    if (maskPart) {
      const isOutpaint = params.img2imgSubMode === 'outpaint';
      parts.push({
        text: isOutpaint
          ? 'Image 1 (Expanded Outpaint Canvas with original photo inside the center region):'
          : 'Image 1 (Primary Subject / Base Photo):',
      });
      parts.push(initPart);
      parts.push({
        text: isOutpaint
          ? 'Image 2 (Binary Outpaint Mask — WHITE borders mark regions to extend/generate; BLACK area is original content to preserve unchanged):'
          : 'Image 2 (Binary Inpaint Mask — WHITE marks pixels to edit/replace; BLACK marks pixels to preserve strictly unchanged):',
      });
      parts.push(maskPart);

      cleanExtra.forEach((ref, idx) => {
        const inlinePart = parseDataUrlToInlinePart(ref.dataUrl);
        if (!inlinePart) {
          throw new GeminiOnlineError(
            `Invalid format on additional reference Image ${idx + 3}.`,
            400
          );
        }
        const roleLabel = (ref.label || '').trim() || `Reference ${idx + 3}`;
        parts.push({ text: `Image ${idx + 3} (${roleLabel} Reference):` });
        parts.push(inlinePart);
      });

      finalPrompt = isOutpaint
        ? buildOutpaintPromptInstruction({
            userPrompt: params.effectivePrompt,
            padding: params.outpaintPadding,
          })
        : buildInpaintPromptInstruction({
            userPrompt: params.effectivePrompt,
            invertMask: params.inpaintInvertMask,
            extraRefCount: cleanExtra.length,
          });
    } else if (cleanExtra.length > 0) {
      parts.push({ text: 'Image 1 (Primary Subject / Base Photo):' });
      parts.push(initPart);
      cleanExtra.forEach((ref, idx) => {
        const inlinePart = parseDataUrlToInlinePart(ref.dataUrl);
        if (!inlinePart) {
          throw new GeminiOnlineError(
            `Invalid format on additional reference Image ${idx + 2}.`,
            400
          );
        }
        const roleLabel = (ref.label || '').trim() || `Reference ${idx + 2}`;
        parts.push({ text: `Image ${idx + 2} (${roleLabel} Reference):` });
        parts.push(inlinePart);
      });
    } else {
      parts.push(initPart);
    }
  } else if (cleanExtra.length > 0) {
    cleanExtra.forEach((ref, idx) => {
      const inlinePart = parseDataUrlToInlinePart(ref.dataUrl);
      if (inlinePart) {
        const roleLabel = (ref.label || '').trim() || `Reference ${idx + 1}`;
        parts.push({ text: `Reference ${idx + 1} (${roleLabel}):` });
        parts.push(inlinePart);
      }
    });
  }

  parts.push({ text: finalPrompt });
  return parts;
}

export async function generateImagesWithGeminiOnline(params: {
  model?: string;
  mode: 'txt2img' | 'img2img';
  img2imgSubMode?: Img2ImgEditSubMode;
  prompt: string;
  negativePrompt?: string;
  aspectRatio?: GeminiAspectRatio;
  imageSize?: GeminiImageSize;
  batchCount?: number;
  initImageDataUrl?: string;
  maskDataUrl?: string;
  inpaintInvertMask?: boolean;
  outpaintPadding?: Partial<OutpaintPadding>;
  extraReferences?: Array<{ label?: string; dataUrl: string }>;
}): Promise<{
  images: Array<{ dataUrl: string; text?: string }>;
  model: string;
  aspectRatio: GeminiAspectRatio;
  imageSize?: GeminiImageSize;
}> {
  const ai = getOnlineGeminiClient();
  const model = resolveAllowedImageModel(params.model);
  const promptTrimmed = (params.prompt || '').trim();
  if (!promptTrimmed) {
    throw new GeminiOnlineError('Enter a prompt describing the image to generate.', 400);
  }

  const aspectRatio: GeminiAspectRatio =
    params.aspectRatio === '3:4' ||
    params.aspectRatio === '4:3' ||
    params.aspectRatio === '9:16' ||
    params.aspectRatio === '16:9'
      ? params.aspectRatio
      : '1:1';

  const supportsImageSize = model === 'gemini-nano-banana-2.1';
  const imageSize: GeminiImageSize | undefined = supportsImageSize
    ? params.imageSize === '2K' || params.imageSize === '4K'
      ? params.imageSize
      : '1K'
    : undefined;

  const neg = (params.negativePrompt || '').trim();
  const effectivePrompt = neg
    ? `${promptTrimmed}\n\nAvoid the following elements: ${neg}`
    : promptTrimmed;

  const parts = buildGeminiImageGenerationParts({
    mode: params.mode,
    img2imgSubMode: params.img2imgSubMode,
    effectivePrompt,
    initImageDataUrl: params.initImageDataUrl,
    maskDataUrl: params.maskDataUrl,
    inpaintInvertMask: params.inpaintInvertMask,
    outpaintPadding: params.outpaintPadding,
    extraReferences: params.extraReferences,
  });

  const count = Math.max(1, Math.min(4, Math.round(params.batchCount || 1)));

  const generateSingle = async (): Promise<{ dataUrl: string; text?: string }> => {
    const response = await ai.models.generateContent({
      model,
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio,
          ...(imageSize ? { imageSize } : {}),
        },
      },
    });

    let imageDataUrl = '';
    const notes: string[] = [];

    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data && !imageDataUrl) {
        const mime = part.inlineData.mimeType || 'image/png';
        imageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
      } else if (part.text) {
        notes.push(part.text.trim());
      }
    }

    if (!imageDataUrl) {
      const reason = notes.filter(Boolean).join(' ').slice(0, 260);
      throw new GeminiOnlineError(
        reason
          ? `Model did not return an image: ${reason}`
          : 'Gemini image generation completed without returning image output.',
        502
      );
    }

    return {
      dataUrl: imageDataUrl,
      ...(notes.length > 0 ? { text: notes.join(' ') } : {}),
    };
  };

  try {
    const settled = await Promise.allSettled(
      Array.from({ length: count }, () => generateSingle())
    );
    const succeeded: Array<{ dataUrl: string; text?: string }> = [];
    let firstError: unknown = null;

    for (const res of settled) {
      if (res.status === 'fulfilled') {
        succeeded.push(res.value);
      } else if (!firstError) {
        firstError = res.reason;
      }
    }

    if (succeeded.length === 0) {
      throw mapGeminiOnlineError(firstError || new Error('Image generation failed.'));
    }

    return {
      images: succeeded,
      model,
      aspectRatio,
      ...(imageSize ? { imageSize } : {}),
    };
  } catch (err) {
    throw mapGeminiOnlineError(err);
  }
}
