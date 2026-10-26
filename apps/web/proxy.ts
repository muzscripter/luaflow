import { NextResponse, type NextRequest } from 'next/server';

/**
 * Where /v1 goes when the API has no public hostname of its own (Render and Railway private
 * networks). Read per request, so a site built before the API was up still finds it. Browser
 * requests stay same-origin, the SameSite=Lax session cookie is sent, and NEXT_PUBLIC_API_ORIGIN
 * is the web's own public URL.
 */
function internalApi(): string | null {
  const value = process.env.API_INTERNAL_URL;
  if (!value) return null;
  // Render hands over host:port without a scheme; Railway docs give a full URL.
  return /^https?:\/\//.test(value) ? value.replace(/\/$/, '') : `http://${value}`;
}

/**
 * Per-request nonce-based Content Security Policy. Scripts run only with the nonce (and what
 * they load, via strict-dynamic). The API origin is the only other origin pages may call.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === '/v1' || pathname.startsWith('/v1/')) {
    const api = internalApi();
    return api
      ? NextResponse.rewrite(new URL(`${pathname}${search}`, api))
      : NextResponse.json(
          { error: { code: 'api_unavailable', message: 'The LuaFlow API is not configured.' } },
          { status: 503 },
        );
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';
  const apiOrigin = process.env.NEXT_PUBLIC_API_ORIGIN ?? 'http://localhost:4000';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Inline style attributes are used for computed widths and motion transforms.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.rbxcdn.com",
    "font-src 'self'",
    `connect-src 'self' ${apiOrigin}${isDev ? ' ws:' : ''}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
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
