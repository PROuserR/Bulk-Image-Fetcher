import { NextRequest, NextResponse } from 'next/server';
import {
  deleteSmbSession,
  formatFriendlySmbError,
  readSmbShareImage,
} from '@/server/smbService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const sessionId = req.nextUrl.searchParams.get('sessionId') || '';
    const relPath = req.nextUrl.searchParams.get('path') || '';
    const thumb = req.nextUrl.searchParams.get('thumb') === '1';

    if (!sessionId || !relPath) {
      return new Response('Missing sessionId or path parameter', { status: 400 });
    }

    const result = await readSmbShareImage({
      sessionId,
      relativePath: relPath,
      thumbnail: thumb,
    });

    const ifNoneMatch = req.headers.get('if-none-match');
    if (ifNoneMatch && ifNoneMatch === result.etag) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: result.etag,
          'Cache-Control': 'private, max-age=120',
        },
      });
    }

    return new Response(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        'Content-Type': result.contentType,
        'Content-Length': result.buffer.byteLength.toString(),
        ETag: result.etag,
        'Cache-Control': 'private, max-age=120',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err: unknown) {
    const statusCode = (err as { statusCode?: number })?.statusCode || 502;
    return new Response(formatFriendlySmbError(err), { status: statusCode });
  }
}

export async function DELETE(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('sessionId') || '';
  const deleted = deleteSmbSession(sessionId);
  return NextResponse.json({ closed: deleted });
}
