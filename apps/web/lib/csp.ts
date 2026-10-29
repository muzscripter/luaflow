import { browserApiOrigin } from './api-origin';

export interface CspInput {
  nonce: string;
  nodeEnv: string;
  /** `NEXT_PUBLIC_API_ORIGIN`, when set. */
  apiOrigin?: string | undefined;
  /**
   * `nonce` for the signed-in app, which is rendered per request.
   * `public` for cached marketing pages: no per-request nonce, or the cached HTML would not match.
   */
  variant: 'nonce' | 'public';
}

/** connect-src value, without the directive name. */
export function connectSrc(nodeEnv: string, apiOrigin: string | undefined): string {
  const origin = browserApiOrigin(nodeEnv, apiOrigin);
  const extra = origin ? ` ${origin}` : '';
  const socket = nodeEnv === 'development' ? ' ws:' : '';
  return `'self' https://shiplua.com https://luaflow-web.onrender.com${extra && ![' https://shiplua.com', ' https://luaflow-web.onrender.com'].includes(extra) ? extra : ''}${socket}`;
}

/** Per-request or cacheable Content-Security-Policy, as one header value. */
export function contentSecurityPolicy(input: CspInput): string {
  const isDev = input.nodeEnv === 'development';
  const script =
    input.variant === 'nonce'
      ? `script-src 'self' 'nonce-${input.nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`
      : `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`;
  return [
    "default-src 'self'",
    script,
    // Inline style attributes are used for computed widths and motion transforms.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.rbxcdn.com",
    "font-src 'self'",
    `connect-src ${connectSrc(input.nodeEnv, input.apiOrigin)}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    ...(input.nodeEnv === 'production' ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}
