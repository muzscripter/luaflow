import type { NextConfig } from 'next';

// Content-Security-Policy is set per request in proxy.ts (it needs a nonce).
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@luaflow/contracts', '@luaflow/policy'],
  // When the API has no public hostname of its own (Railway's private network), the web server
  // forwards /v1 to it. Browser requests then stay same-origin, so the SameSite=Lax session cookie
  // is sent, and NEXT_PUBLIC_API_ORIGIN is set to the web's own public URL.
  async rewrites() {
    const value = process.env.API_INTERNAL_URL;
    // Render hands over host:port without a scheme; Railway docs give a full URL.
    const internal = value && !/^https?:\/\//.test(value) ? `http://${value}` : value;
    return internal ? [{ source: '/v1/:path*', destination: `${internal}/v1/:path*` }] : [];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          ...(process.env.NODE_ENV === 'production'
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }]
            : []),
        ],
      },
    ];
  },
};

export default config;
