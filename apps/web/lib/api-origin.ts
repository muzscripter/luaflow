/**
 * Where the browser and the server reach the API.
 *
 * In production the website proxies `/v1` to the private API (see proxy.ts), so the browser stays
 * on the site's own origin. `NEXT_PUBLIC_API_ORIGIN` is optional and is inlined at build time.
 * A localhost value there is a local-dev default; using it in production would point visitors at
 * their own machine and is ignored.
 */

export function isLoopbackOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    return (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.startsWith('127.') ||
      host === '0.0.0.0' ||
      host === '[::1]' ||
      /^\[::ffff:7f[0-9a-f]{2}:/.test(host)
    );
  } catch {
    return false;
  }
}

/**
 * Origin the browser should prefix onto `/v1`, or null to use a same-origin path.
 * Development defaults to the API on port 4000. Production defaults to same-origin.
 */
export function browserApiOrigin(nodeEnv: string, configured: string | undefined): string | null {
  const value = configured?.trim().replace(/\/$/, '');
  if (value) {
    try {
      const url = new URL(value);
      const http = url.protocol === 'http:' || url.protocol === 'https:';
      const productionSafe = url.protocol === 'https:' && !isLoopbackOrigin(value);
      // These are two hosts of this same app. Keep cookies and OAuth starts on the
      // visitor's host even if an older Render build setting names the other one.
      if (
        nodeEnv === 'production' &&
        ['https://shiplua.com', 'https://luaflow-web.onrender.com'].includes(url.origin)
      )
        return null;
      if (http && !url.username && !url.password && (nodeEnv !== 'production' || productionSafe)) {
        // Only an origin belongs in CSP or before /v1; never interpolate a path or CSP syntax.
        return url.origin;
      }
    } catch {
      // An invalid build setting falls back to the site's own API proxy in production.
    }
  }
  return nodeEnv === 'production' ? null : 'http://localhost:4000';
}

/**
 * Private address of the API (Render `hostport`, or a full URL). This is the only target the
 * website proxy may rewrite `/v1` to. The site's own public URL is not a target: rewriting to
 * it would call this server again.
 */
export function internalApiOrigin(): string | null {
  const internal = process.env.API_INTERNAL_URL?.trim();
  if (!internal) return null;
  return /^https?:\/\//.test(internal) ? internal.replace(/\/$/, '') : `http://${internal}`;
}

/** Origin the Next.js server uses for public reads. Null when production has no API address. */
export function serverApiOrigin(): string | null {
  return (
    internalApiOrigin() ??
    browserApiOrigin(process.env.NODE_ENV ?? 'development', process.env.NEXT_PUBLIC_API_ORIGIN)
  );
}
