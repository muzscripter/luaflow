import { SHIPLUA_CLI_SOURCE } from '@/lib/generated/shiplua-cli';

/** The shipLua CLI as one file; the installers check it against /cli/version's checksum. */
export function GET() {
  return new Response(SHIPLUA_CLI_SOURCE, {
    headers: {
      'content-type': 'text/javascript; charset=utf-8',
      'content-disposition': 'attachment; filename="shiplua.mjs"',
      'cache-control': 'public, max-age=300',
    },
  });
}
