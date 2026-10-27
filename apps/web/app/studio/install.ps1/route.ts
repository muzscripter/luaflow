import type { NextRequest } from 'next/server';
import { publicOrigin, windowsInstaller } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  const origin = publicOrigin(request);
  return new Response(windowsInstaller(origin), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
