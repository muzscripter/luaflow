import { pluginFile } from '@/lib/studio-install';

export const dynamic = 'force-dynamic';

/** The Studio plugin, pointed at this deployment's API. */
export function GET() {
  return new Response(pluginFile(process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:4000'), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'content-disposition': 'attachment; filename="ShipLua.rbxmx"',
      'cache-control': 'no-store',
    },
  });
}
