import { CHANGELOG } from '@luaflow/contracts';

export const dynamic = 'force-static';

const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** RSS 2.0 feed of the changelog. Links are relative to the site that serves it. */
export function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const items = CHANGELOG.map((entry) => {
    const link = `${origin}/changelog#${entry.id}`;
    const body = [entry.summary, ...entry.changes.map((c) => `${c.tag}: ${c.text}`)].join('\n');
    return `<item><title>${escape(entry.title)}</title><link>${escape(link)}</link><guid isPermaLink="false">${escape(entry.id)}</guid><pubDate>${new Date(`${entry.date}T12:00:00Z`).toUTCString()}</pubDate><description>${escape(body)}</description></item>`;
  }).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>shipLua changelog</title><link>${escape(`${origin}/changelog`)}</link><description>What changed in shipLua, release by release.</description>${items}</channel></rss>`;
  return new Response(xml, {
    headers: {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
