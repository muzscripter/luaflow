import type { NextRequest } from 'next/server';
import { cliMacInstaller } from '@/lib/cli-install';
import { publicOrigin } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return new Response(cliMacInstaller(publicOrigin(request)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
