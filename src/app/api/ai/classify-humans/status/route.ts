import { NextResponse } from 'next/server';
import { getPythonRuntimeStatus } from '@/server/pythonEnvSetup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const status = getPythonRuntimeStatus();
    return NextResponse.json(status);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to inspect Python runtime status.';
    return NextResponse.json(
      {
        ready: false,
        platform: process.platform,
        pythonExecutable: null,
        pythonVersion: null,
        isVenv: false,
        venvDir: '',
        venvExists: false,
        missingModules: [],
        modelsReady: false,
        missingModels: [],
        basePythonAvailable: false,
        basePythonCommand: null,
        error: msg,
      },
      { status: 500 }
    );
  }
}
