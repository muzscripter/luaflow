import type { NextRequest } from 'next/server';
import { servedPlugin, sha256Hex } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

/** SHA-256 of the plugin file this deployment serves at /studio/ShipLua.rbxmx. */
export function GET(request: NextRequest) {
  return new Response(sha256Hex(servedPlugin(request)), {
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}
