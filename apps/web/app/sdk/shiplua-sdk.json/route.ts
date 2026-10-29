import sdk from '@/lib/generated/shiplua-sdk.json';

/** The SDK sources by file, which the Studio plugin and "shiplua update" install from. */
export function GET() {
  return Response.json(sdk, { headers: { 'cache-control': 'public, max-age=300' } });
}
