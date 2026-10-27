import type { NextRequest } from 'next/server';
import { pluginFile, publicOrigin } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

/** The Studio plugin, pointed at this deployment's API. */
export function GET(request: NextRequest) {
  // The site forwards /v1 to the API, so its own public origin works when no API origin is set.
  const site = publicOrigin(request);
  return new Response(pluginFile(process.env.NEXT_PUBLIC_API_ORIGIN ?? site, site), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'content-disposition': 'attachment; filename="ShipLua.rbxmx"',
      'cache-control': 'no-store',
    },
  });
}
