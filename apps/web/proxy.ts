import { NextResponse, type NextRequest } from 'next/server';
import { internalApiOrigin } from '@/lib/api-origin';
import { contentSecurityPolicy } from '@/lib/csp';

/**
 * Where /v1 goes when the API has no public hostname of its own (Render private network).
 * Read per request, so a site built before the API was up still finds it. Browser requests stay
 * same-origin and the SameSite=Lax session cookie is sent.
 */
function internalApi(): string | null {
  return internalApiOrigin();
}

/** Signed-in app pages, whose root layout sets the theme on the server. */
function isAppShell(pathname: string): boolean {
  return pathname === '/app' || pathname.startsWith('/app/');
}

/**
 * Per-request Content Security Policy with a fresh nonce. HTML that runs scripts is rendered
 * per request (root layout reads `x-nonce`) so the nonce in the policy matches the tags Next
 * emits — no `'unsafe-inline'` on script-src.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === '/v1' || pathname.startsWith('/v1/')) {
    const api = internalApi();
    const apiHeaders = new Headers(request.headers);
    const host =
      request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ??
      request.headers.get('host') ??
      request.nextUrl.host;
    const proto =
      request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ??
      request.nextUrl.protocol.replace(':', '');
    apiHeaders.set('x-shiplua-origin', new URL(`${proto}://${host}`).origin);
    return api
      ? NextResponse.rewrite(new URL(`${pathname}${search}`, api), {
          request: { headers: apiHeaders },
        })
      : NextResponse.json(
          { error: { code: 'api_unavailable', message: 'The shipLua API is not configured.' } },
          { status: 503 },
        );
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const nodeEnv = process.env.NODE_ENV ?? 'production';
  const csp = contentSecurityPolicy({
    nonce,
    nodeEnv,
    apiOrigin: process.env.NEXT_PUBLIC_API_ORIGIN,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  // HTML is per-request (nonce). Must not be served from a CDN cache with a stale CSP.
  response.headers.set('Cache-Control', 'private, no-store');
  if (isAppShell(pathname)) {
    // Lets a "system" theme be resolved on the server on later requests (Chromium sends it).
    response.headers.set('Accept-CH', 'Sec-CH-Prefers-Color-Scheme');
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: '/((?!_next/static|_next/image|icon.svg|samples/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
