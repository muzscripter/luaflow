import type { AppConfig } from '@luaflow/config';
import type { CookieSerializeOptions } from '@fastify/cookie';
import type { FastifyReply } from 'fastify';

/**
 * `__Host-` prefix when Secure: the browser then guarantees Secure, Path=/ and no Domain,
 * so subdomains cannot set or overwrite the session cookie.
 * Through /v1 on shiplua.com or luaflow-web.onrender.com this is host-only for that site.
 * Never set Domain: these unrelated domains cannot share cookies; OAuth returns to its start host.
 */
export function sessionCookieName(config: AppConfig): string {
  return config.session.cookieSecure ? '__Host-lf_session' : 'lf_session';
}

function baseOptions(config: AppConfig): CookieSerializeOptions {
  return {
    httpOnly: true,
    secure: config.session.cookieSecure,
    sameSite: 'lax',
    path: '/',
  };
}

export function setSessionCookie(
  reply: FastifyReply,
  config: AppConfig,
  token: string,
  expiresAt: Date,
) {
  void reply.setCookie(sessionCookieName(config), token, {
    ...baseOptions(config),
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply, config: AppConfig) {
  void reply.clearCookie(sessionCookieName(config), baseOptions(config));
}

/** The browser a member signed in from before; it skips the login human check. */
export function trustedDeviceCookieName(config: AppConfig): string {
  return config.session.cookieSecure ? '__Host-lf_device' : 'lf_device';
}

export function setTrustedDeviceCookie(
  reply: FastifyReply,
  config: AppConfig,
  token: string,
  expiresAt: Date,
) {
  void reply.setCookie(trustedDeviceCookieName(config), token, {
    ...baseOptions(config),
    expires: expiresAt,
  });
}
