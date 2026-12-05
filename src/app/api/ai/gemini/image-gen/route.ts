/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { NextRequest, NextResponse } from 'next/server';
import {
  generateImagesWithGeminiOnline,
  isGeminiApiKeyConfigured,
  mapGeminiOnlineError,
} from '@/server/geminiOnlineService';
import {
  GeminiAspectRatio,
  GeminiImageSize,
  mapDimensionsToGeminiAspectRatio,
  ONLINE_GEMINI_IMAGE_MODELS,
} from '@/utils/localImageGenConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    configured: isGeminiApiKeyConfigured(),
    models: ONLINE_GEMINI_IMAGE_MODELS,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const model = typeof body?.model === 'string' ? body.model : undefined;
    const mode = body?.mode === 'img2img' ? 'img2img' : 'txt2img';
    const prompt = String(body?.prompt || '');
    const negativePrompt = String(body?.negativePrompt || '');
    const width = Number(body?.width || 1024);
    const height = Number(body?.height || 1024);
    const aspectRatio = (
      typeof body?.aspectRatio === 'string' &&
      ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(body.aspectRatio)
        ? body.aspectRatio
        : mapDimensionsToGeminiAspectRatio(width, height)
    ) as GeminiAspectRatio;
    const imageSize = (
      body?.imageSize === '2K' || body?.imageSize === '4K' ? body.imageSize : '1K'
    ) as GeminiImageSize;
    const batchCount = Number(body?.batchCount || 1);
    const img2imgSubMode =
      body?.img2imgSubMode === 'inpaint' || body?.img2imgSubMode === 'outpaint'
        ? body.img2imgSubMode
        : undefined;
    const initImageDataUrl =
      typeof body?.initImageDataUrl === 'string' ? body.initImageDataUrl : undefined;
    const maskDataUrl =
      typeof body?.maskDataUrl === 'string' ? body.maskDataUrl : undefined;
    const inpaintInvertMask = Boolean(body?.inpaintInvertMask);
    const outpaintPadding =
      body?.outpaintPadding && typeof body.outpaintPadding === 'object'
        ? {
            top: Number(body.outpaintPadding.top) || 0,
            bottom: Number(body.outpaintPadding.bottom) || 0,
            left: Number(body.outpaintPadding.left) || 0,
            right: Number(body.outpaintPadding.right) || 0,
          }
        : undefined;
    const extraReferences = Array.isArray(body?.extraReferences)
      ? body.extraReferences
          .filter(
            (ref: any) =>
              ref && typeof ref === 'object' && typeof ref.dataUrl === 'string' && ref.dataUrl.trim()
          )
          .slice(0, 4)
          .map((ref: any) => ({
            label: typeof ref.label === 'string' ? ref.label.trim().slice(0, 48) : undefined,
            dataUrl: String(ref.dataUrl),
          }))
      : undefined;

    const result = await generateImagesWithGeminiOnline({
      model,
      mode,
      img2imgSubMode,
      prompt,
      negativePrompt,
      aspectRatio,
      imageSize,
      batchCount,
      initImageDataUrl,
      maskDataUrl,
      inpaintInvertMask,
      outpaintPadding,
      extraReferences,
    });

    return NextResponse.json(result);
  } catch (err) {
    const mapped = mapGeminiOnlineError(err);
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
}
