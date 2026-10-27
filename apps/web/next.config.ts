import type { NextConfig } from 'next';

// Content-Security-Policy is set per request in proxy.ts (it needs a nonce).
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@luaflow/contracts', '@luaflow/policy'],
  // Place uploads (up to 50 MB) pass through proxy.ts on their way to the API.
  experimental: { proxyClientMaxBodySize: '51mb' },
  // /v1 is forwarded to the API at request time in proxy.ts.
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
