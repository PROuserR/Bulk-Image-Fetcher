import { NextRequest } from 'next/server';
import { ensurePythonRuntimeReady } from '@/server/pythonEnvSetup';
import { getPythonClassifierWorker } from '@/server/pythonClassifierWorker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const forceReinstall = Boolean(body?.forceReinstall);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          // stream already closed
        }
      };

      try {
        send({
          type: 'progress',
          stage: 'Checking Python interpreter and .venv environment...',
        });

        const status = await ensurePythonRuntimeReady({
          forceReinstall,
          onProgress: (stage) => {
            send({ type: 'progress', stage });
          },
        });

        getPythonClassifierWorker().invalidateCache();

        send({
          type: 'progress',
          stage: 'Verifying offline AI worker startup...',
        });

        const pingRes = await getPythonClassifierWorker().runCommand<{
          status?: string;
          poseAvailable?: boolean;
          poseReason?: string;
        }>('ping', {}, 60_000);

        send({
          type: 'done',
          status,
          ping: pingRes,
        });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Python .venv setup failed.';
        send({ type: 'error', error: msg });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
