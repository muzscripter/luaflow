import { browserApiOrigin } from './api-origin';

export interface CspInput {
  nonce: string;
  nodeEnv: string;
  /** `NEXT_PUBLIC_API_ORIGIN`, when set. */
  apiOrigin?: string | undefined;
}

/** connect-src value, without the directive name. */
export function connectSrc(nodeEnv: string, apiOrigin: string | undefined): string {
  const origin = browserApiOrigin(nodeEnv, apiOrigin);
  const extra = origin ? ` ${origin}` : '';
  const socket = nodeEnv === 'development' ? ' ws:' : '';
  return `'self' https://shiplua.com https://luaflow-web.onrender.com${extra && ![' https://shiplua.com', ' https://luaflow-web.onrender.com'].includes(extra) ? extra : ''}${socket}`;
}

/**
 * Per-request Content-Security-Policy. Scripts need a matching nonce (set on `x-nonce` and
 * applied by Next to its own tags). No `'unsafe-inline'` for scripts — cached HTML cannot carry
 * a fresh nonce, so pages that run scripts are rendered per request.
 */
export function contentSecurityPolicy(input: CspInput): string {
  const isDev = input.nodeEnv === 'development';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${input.nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // Inline style attributes are used for computed widths and motion transforms.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.rbxcdn.com",
    "font-src 'self'",
    `connect-src ${connectSrc(input.nodeEnv, input.apiOrigin)}`,
    // Cloudflare Turnstile, loaded on the login page only when the API asks for a human check.
    'frame-src https://challenges.cloudflare.com',
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(input.nodeEnv === 'production' ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
