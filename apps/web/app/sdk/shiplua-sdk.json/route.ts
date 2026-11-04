import sdk from '@/lib/generated/shiplua-sdk.json';
import { servedSdk } from '@/lib/studio-install';

/**
 * The SDK sources by file, which the Studio plugin and "shiplua update" install from, with this
 * deployment's API address filled in, so `ShipLua.Init()` works without an Endpoint option.
 */
export function GET(request: Request) {
  return Response.json(servedSdk(sdk, request), {
    headers: { 'cache-control': 'public, max-age=300' },
  });
}
