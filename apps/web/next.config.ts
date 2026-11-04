import type { NextConfig } from 'next';

// Content-Security-Policy is set per request in proxy.ts (it needs a nonce).
const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ['@luaflow/billing', '@luaflow/contracts', '@luaflow/policy'],
  // Place uploads (up to 50 MB) pass through proxy.ts on their way to the API.
  experimental: {
    proxyClientMaxBodySize: '51mb',
    // One root layout per section (marketing, sign-in, dashboard): unknown URLs need this page.
    globalNotFound: true,
  },
  // Server-only error reporting (instrumentation-node.ts); load from node_modules, not bundled.
  serverExternalPackages: ['@sentry/node', 'pino'],
  // Releases were renamed Updates; old links and bookmarks keep working.
  async redirects() {
    return [
      // Short link people type: the dashboard. /market is the public Market page.
      { source: '/dashboard', destination: '/app', permanent: false },
      // Code reviews run from the Studio plugin; the place-export guide was removed.
      { source: '/docs/exporting-your-place', destination: '/docs/first-audit', permanent: true },
      { source: '/app/:org/releases', destination: '/app/:org/updates', permanent: true },
      // One name for the feature: Agents. Old Brain and Assistant links land on it.
      { source: '/brain', destination: '/app', permanent: false },
      { source: '/assistant', destination: '/app', permanent: false },
      // The game Playbook became the game Checklist; the query and #anchors carry over.
      {
        source: '/app/:org/experiences/:projectId/playbook',
        destination: '/app/:org/experiences/:projectId/checklist',
        permanent: true,
      },
      {
        source: '/app/:org/experiences/:projectId/playbook/:path+',
        destination: '/app/:org/experiences/:projectId/checklist/:path+',
        permanent: true,
      },
      { source: '/app/:org/brain', destination: '/app/:org/agents', permanent: true },
      { source: '/app/:org/assistant', destination: '/app/:org/agents', permanent: true },
      {
        source: '/app/:org/releases/:releaseId',
        destination: '/app/:org/updates/:releaseId',
        permanent: true,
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
