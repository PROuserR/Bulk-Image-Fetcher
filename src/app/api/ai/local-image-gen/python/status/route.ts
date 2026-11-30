import { NextResponse } from 'next/server';
import { getPythonImageGenManager } from '@/server/pythonImageGenManager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const status = await getPythonImageGenManager().getStatus(process.cwd());
    return NextResponse.json(status);
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, ready: false, error: err?.message || 'Unable to check Python image engine status.' },
      { status: 500 }
    );
  }
}
