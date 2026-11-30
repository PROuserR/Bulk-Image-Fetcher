import JSZip from 'jszip';
import { NextResponse } from 'next/server';
import { addDirectoryToZip } from '@/server/scrapeRouteHelpers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const zip = new JSZip();
    const excluded = new Set([
      'node_modules',
      '.git',
      '.next',
      'dist',
      '.playwright-cli',
      '.venv',
      'venv',
      '__pycache__',
    ]);
    const excludedRelPaths = new Set(['models', 'python/models']);
    addDirectoryToZip(process.cwd(), zip, excluded, excludedRelPaths);
    zip.file(
      'models/image-gen/README.txt',
      [
        'Drop your local AI image generation model files here, e.g.:',
        '  - MOSS-Image-Base-UD-Q5_K_XL.gguf (+ companion Qwen3.5 LLM GGUF & VAE)',
        '  - qwen_image_2.1_turbo_Q4_K_M.gguf (+ qwen_2.5_vl_7b & qwen_image_vae)',
        '  - FLUX / SDXL / SD1.5 (.gguf or .safetensors)',
      ].join('\n')
    );

    const zipBuf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return new Response(new Uint8Array(zipBuf), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="ultimate_image_processor_codebase.zip"',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: `Failed to package full codebase: ${err?.message || 'Unknown error'}` },
      { status: 500 }
    );
  }
}
