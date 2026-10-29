import type { NextRequest } from 'next/server';
import { servedPlugin } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

/** The Studio plugin, pointed at this deployment's API. */
export function GET(request: NextRequest) {
  return new Response(servedPlugin(request), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'content-disposition': 'attachment; filename="ShipLua.rbxmx"',
      'cache-control': 'no-store',
    },
  });
}
