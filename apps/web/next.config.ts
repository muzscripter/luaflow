import type { NextConfig } from 'next';

// Content-Security-Policy is set per request in proxy.ts (it needs a nonce).
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@luaflow/contracts', '@luaflow/policy'],
  // Place uploads (up to 50 MB) pass through proxy.ts on their way to the API.
  experimental: { proxyClientMaxBodySize: '51mb' },
  // Releases were renamed Updates; old links and bookmarks keep working.
  async redirects() {
    return [
      { source: '/app/:org/releases', destination: '/app/:org/updates', permanent: true },
      {
        source: '/app/:org/releases/:releaseId',
        destination: '/app/:org/updates/:releaseId',
        permanent: true,
      },
      {
        source: '/app/:org/library',
        has: [{ type: 'query', key: 'tab', value: 'experiences' }],
        destination: '/app/:org/experiences',
        permanent: false,
      },
      {
        source: '/app/:org/library',
        has: [{ type: 'query', key: 'tab', value: 'docs' }],
        destination: '/app/:org/ai?tab=docs',
        permanent: false,
      },
      {
        source: '/app/:org/library',
        destination: '/app/:org/ai',
        permanent: false,
      },
      {
        source: '/app/:org/scheduled',
        destination: '/app/:org/operations?tab=scheduled',
        permanent: false,
      },
      {
        source: '/app/:org/automations',
        destination: '/app/:org/operations?tab=scheduled',
        permanent: false,
      },
      {
        source: '/app/:org/experiences/found',
        destination: '/app/:org/experiences?tab=found',
        permanent: false,
      },
      {
        source: '/app/:org/settings',
        has: [{ type: 'query', key: 'tab', value: 'usage' }],
        destination: '/app/:org/billing',
        permanent: false,
      },
    ];
  },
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
