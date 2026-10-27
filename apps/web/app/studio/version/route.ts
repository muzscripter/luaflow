import type { NextRequest } from 'next/server';
import { STUDIO_PLUGIN_VERSION } from '@/lib/generated/studio-plugin';
import { installCommands } from '@/lib/studio';
import { safeOrigin } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

/** The newest plugin version, which installed plugins compare against to offer an update. */
export function GET(request: NextRequest) {
  const { windows, mac } = installCommands(safeOrigin(request.nextUrl.origin, 'http://localhost:3000'));
  return Response.json(
    { version: STUDIO_PLUGIN_VERSION, install: { windows, mac } },
    { headers: { 'cache-control': 'public, max-age=300' } },
  );
}
