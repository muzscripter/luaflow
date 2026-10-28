import type { AppConfig } from '@luaflow/config';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';

/** About 400 days. Browsers cap persistent cookies near here. */
const MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/**
 * First-party browser id. `__Host-` when Secure, same rules as the session cookie.
 * This is not a hardware id. Clearing cookies or using another browser mints a new one.
 */
export function deviceCookieName(config: AppConfig): string {
  return config.session.cookieSecure ? '__Host-lf_device' : 'lf_device';
}

function baseOptions(config: AppConfig): CookieSerializeOptions {
  return {
    httpOnly: true,
    secure: config.session.cookieSecure,
    sameSite: 'lax',
    path: '/',
  };
}

export function deviceTokenFromCookie(
  cookies: Record<string, string | undefined> | undefined,
  config: AppConfig,
): string | undefined {
  const value = cookies?.[deviceCookieName(config)];
  if (!value || value.length < 32 || value.length > 200) return undefined;
  return value;
}

export function setDeviceCookie(reply: FastifyReply, config: AppConfig, token: string): void {
  void reply.setCookie(deviceCookieName(config), token, {
    ...baseOptions(config),
    maxAge: MAX_AGE_SECONDS,
  });
}
