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

/** Signed-in app pages are rendered per request so their CSP nonce matches the HTML. */
function isAppShell(pathname: string): boolean {
  return pathname === '/app' || pathname.startsWith('/app/');
}

/**
 * Per-request Content Security Policy. The signed-in app allows scripts only with a nonce.
 * Marketing pages are cached, so they cannot carry a fresh nonce; their policy allows the
 * site's own scripts (including Next's inline bootstrap) and nothing else.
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
  // Development always uses a nonce (and the dev server's websocket). Production marketing
  // pages are static or ISR, so a nonce baked into cached HTML would not match the next request.
  const variant = nodeEnv !== 'production' || isAppShell(pathname) ? 'nonce' : 'public';
  const csp = contentSecurityPolicy({
    nonce,
    nodeEnv,
    apiOrigin: process.env.NEXT_PUBLIC_API_ORIGIN,
    variant,
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  if (isAppShell(pathname)) {
    response.headers.set('Cache-Control', 'private, no-store');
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
