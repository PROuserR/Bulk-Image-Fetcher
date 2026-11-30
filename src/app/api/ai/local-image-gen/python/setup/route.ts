import { NextRequest } from 'next/server';
import { getPythonImageGenManager } from '@/server/pythonImageGenManager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const includeDiffusers = Boolean(body?.includeDiffusers);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(obj)}\n`));
        } catch {
          // client disconnected
        }
      };

      try {
        send({ type: 'progress', message: 'Preparing built-in Python image generation engine...' });
        const status = await getPythonImageGenManager().setupRuntime({
          rootDir: process.cwd(),
          includeDiffusers,
          onProgress: (message) => send({ type: 'progress', message }),
        });
        send({ type: 'complete', status });
      } catch (err: any) {
        send({
          type: 'error',
          error: err?.message || 'Failed to set up built-in Python image generation runtime.',
        });
      } finally {
        try {
          controller.close();
        } catch {
          // ignore
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
