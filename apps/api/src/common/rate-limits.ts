import { createHash } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

const SESSION_COOKIES = ['__Host-lf_session', 'lf_session'];

/**
 * Rate-limit key for routes that spend AI credits: the signed-in session or bearer token when
 * there is one, so people sharing an office or school network do not throttle each other, and
 * one account cannot spread its requests across addresses. Anonymous requests fall back to IP.
 * Only a hash of the credential is used as the key; the credential itself is never stored.
 */
export function perIdentityKey(request: FastifyRequest): string {
  const cookies = (request as FastifyRequest & { cookies?: Record<string, string | undefined> })
    .cookies;
  const session = SESSION_COOKIES.map((name) => cookies?.[name]).find(Boolean);
  const authorization = request.headers.authorization;
  const bearer =
    typeof authorization === 'string' && authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : undefined;
  const credential = session ?? bearer;
  if (!credential) return `ip:${request.ip}`;
  return `id:${createHash('sha256').update(credential).digest('base64url').slice(0, 32)}`;
}

/** Starting AI work (agent runs, conversations, assistant runs): per person, per minute. */
export const aiRateLimit = { max: 20, timeWindow: '1 minute', keyGenerator: perIdentityKey };

/** Payment and code-redemption actions. */
export const billingRateLimit = { max: 10, timeWindow: '1 minute', keyGenerator: perIdentityKey };
