/** Canonical origin for metadata, robots and the sitemap. Production domain. */
export const DEFAULT_SITE_URL = 'https://shiplua.com';

/**
 * Public site URL. `NEXT_PUBLIC_SITE_URL` is inlined at build time (static pages bake it in).
 * `SITE_URL` is a server-only fallback for routes rendered on each request.
 * The legacy production Render hostname always canonicalizes to shiplua.com.
 */
export function siteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || DEFAULT_SITE_URL)
    .trim()
    .replace(/\/$/, '');
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return DEFAULT_SITE_URL;
    return url.hostname === 'luaflow-web.onrender.com' ? DEFAULT_SITE_URL : url.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}
