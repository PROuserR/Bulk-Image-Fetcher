import { NextRequest, NextResponse } from 'next/server';
import {
  detectLocalLanInterfaces,
  discoverLanSmbDevices,
  formatFriendlySmbError,
} from '@/server/smbService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    interfaces: detectLocalLanInterfaces(),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      subnetCidr?: string;
      targetHost?: string;
      port?: number;
    };

    const result = await discoverLanSmbDevices({
      subnetCidr: typeof body.subnetCidr === 'string' ? body.subnetCidr : undefined,
      targetHost: typeof body.targetHost === 'string' ? body.targetHost : undefined,
      port: typeof body.port === 'number' ? body.port : undefined,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: formatFriendlySmbError(err) },
      { status: 400 }
    );
  }
}
