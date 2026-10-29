import type { NextRequest } from 'next/server';
import { SHIPLUA_CLI_SHA256, SHIPLUA_CLI_VERSION } from '@/lib/generated/shiplua-cli';
import sdk from '@/lib/generated/shiplua-sdk.json';
import { STUDIO_PLUGIN_VERSION } from '@/lib/generated/studio-plugin';
import { installCommands } from '@/lib/studio';
import { publicOrigin } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

/** Newest CLI, Studio plugin and SDK, for "shiplua update" and the CLI's check_update. */
export function GET(request: NextRequest) {
  const origin = publicOrigin(request);
  const plugin = installCommands(origin);
  return Response.json(
    {
      cli: {
        version: SHIPLUA_CLI_VERSION,
        sha256: SHIPLUA_CLI_SHA256,
        url: `${origin}/cli/shiplua.mjs`,
      },
      plugin: {
        version: STUDIO_PLUGIN_VERSION,
        download: plugin.download,
        windows: plugin.windows,
        mac: plugin.mac,
      },
      sdk: { version: sdk.version, files: `${origin}/sdk/shiplua-sdk.json` },
    },
    { headers: { 'cache-control': 'public, max-age=300' } },
  );
}
