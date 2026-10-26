import type { NextRequest } from 'next/server';
import { safeOrigin, windowsInstaller } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  const origin = safeOrigin(request.nextUrl.origin, 'http://localhost:3000');
  return new Response(windowsInstaller(origin), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
