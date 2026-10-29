import type { NextRequest } from 'next/server';
import { cliWindowsInstaller } from '@/lib/cli-install';
import { publicOrigin } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return new Response(cliWindowsInstaller(publicOrigin(request)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
