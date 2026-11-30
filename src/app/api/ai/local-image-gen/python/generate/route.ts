import { NextRequest, NextResponse } from 'next/server';
import { clampDimension, resolveConcreteSeed } from '@/utils/localImageGenConfig';
import {
  getPythonImageGenManager,
  PythonImageGenError,
} from '@/server/pythonImageGenManager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const params = body?.params || {};
    const modelPath = String(body?.modelPath || body?.model || '').trim();
    const textEncoderPath = String(body?.textEncoderPath || '').trim();
    const vaePath = String(body?.vaePath || '').trim();
    const prompt = String(params?.prompt || '').trim();

    if (!prompt) {
      return NextResponse.json({ error: 'Prompt is required.' }, { status: 400 });
    }
    if (!modelPath) {
      return NextResponse.json(
        {
          error:
            'Select or enter a local model file path (for example MOSS-Image-Base-UD-Q5_K_XL.gguf or qwen_image_2.1_turbo_Q4_K_M.gguf).',
        },
        { status: 400 }
      );
    }

    const mode = params?.mode === 'img2img' ? 'img2img' : 'txt2img';
    const result = await getPythonImageGenManager().generate({
      rootDir: process.cwd(),
      modelPath,
      textEncoderPath,
      vaePath,
      device: body?.device || 'auto',
      clipOnCpu: body?.clipOnCpu !== false,
      mode,
      prompt,
      negativePrompt: String(params?.negativePrompt || ''),
      width: clampDimension(Number(params?.width), 1024),
      height: clampDimension(Number(params?.height), 1024),
      steps: Math.max(1, Math.min(150, Math.round(Number(params?.steps) || 20))),
      cfgScale: Math.max(0.5, Math.min(30, Number(params?.cfgScale ?? 4))),
      sampler: String(params?.sampler || 'euler'),
      seed: resolveConcreteSeed(Number(params?.seed ?? -1)),
      batchCount: Math.max(1, Math.min(4, Math.round(Number(params?.batchCount) || 1))),
      denoisingStrength: Math.max(
        0.05,
        Math.min(1, Number(params?.denoisingStrength ?? 0.65))
      ),
      initImageDataUrl:
        mode === 'img2img' && typeof params?.initImageDataUrl === 'string'
          ? params.initImageDataUrl
          : undefined,
      signal: req.signal,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    if (err instanceof PythonImageGenError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err?.name === 'AbortError') {
      return NextResponse.json({ error: 'Generation cancelled.' }, { status: 499 });
    }
    return NextResponse.json(
      { error: err?.message || 'Built-in Python image generation failed.' },
      { status: 500 }
    );
  }
}
