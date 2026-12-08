import { NextRequest, NextResponse } from 'next/server';
import { browseSmbShareImages, formatFriendlySmbError } from '@/server/smbService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      sessionId?: string;
      host?: string;
      port?: number;
      share?: string;
      subPath?: string;
      domain?: string;
      username?: string;
      password?: string;
      recursive?: boolean;
      maxImages?: number;
    };

    const result = await browseSmbShareImages({
      sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
      host: typeof body.host === 'string' ? body.host : undefined,
      port: typeof body.port === 'number' ? body.port : 445,
      share: typeof body.share === 'string' ? body.share : undefined,
      subPath: typeof body.subPath === 'string' ? body.subPath : '',
      domain: typeof body.domain === 'string' ? body.domain : undefined,
      username: typeof body.username === 'string' ? body.username : undefined,
      password: typeof body.password === 'string' ? body.password : undefined,
      recursive: typeof body.recursive === 'boolean' ? body.recursive : true,
      maxImages: typeof body.maxImages === 'number' ? body.maxImages : 300,
    });

    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = formatFriendlySmbError(err);
    const status = /Authentication failed|expired/i.test(msg)
      ? 401
      : /Permission denied/i.test(msg)
        ? 403
        : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
