import { NextRequest, NextResponse } from 'next/server';
import { formatFriendlySmbError, probeSmbShares } from '@/server/smbService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      host?: string;
      port?: number;
      domain?: string;
      username?: string;
      password?: string;
      candidateShares?: string[];
    };

    if (!body || typeof body.host !== 'string' || !body.host.trim()) {
      return NextResponse.json(
        { error: 'SMB host or IP address is required.' },
        { status: 400 }
      );
    }

    const shares = await probeSmbShares({
      host: body.host,
      port: typeof body.port === 'number' ? body.port : 445,
      domain: typeof body.domain === 'string' ? body.domain : '',
      username: typeof body.username === 'string' ? body.username : 'guest',
      password: typeof body.password === 'string' ? body.password : '',
      candidateShares: Array.isArray(body.candidateShares)
        ? body.candidateShares.filter((s): s is string => typeof s === 'string')
        : undefined,
    });

    return NextResponse.json({ shares });
  } catch (err: unknown) {
    const msg = formatFriendlySmbError(err);
    const status = /Authentication failed/i.test(msg) ? 401 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
