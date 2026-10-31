/** Prefix an in-app path with the current org slug when we are under `/app/:slug`. */
export function resolveHref(href: string | undefined): string | undefined {
  if (!href) return undefined;
  if (/^https?:\/\//i.test(href)) return href;
  if (
    href.startsWith('/docs') ||
    href.startsWith('/login') ||
    href.startsWith('/signup') ||
    href.startsWith('/app/') ||
    href.startsWith('/status') ||
    href.startsWith('/changelog')
  ) {
    return href;
  }
  if (typeof window !== 'undefined' && href.startsWith('/')) {
    const match = window.location.pathname.match(/^\/app\/([^/]+)/);
    if (match?.[1]) return `/app/${match[1]}${href}`;
  }
  return href;
}
