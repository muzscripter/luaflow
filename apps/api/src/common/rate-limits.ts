import { createHash } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

const SESSION_COOKIES = ['__Host-lf_session', 'lf_session'];

/** Hash only the credential used by the route; unrelated headers must not reset its budget. */
function credentialKey(credential: string | undefined, request: FastifyRequest): string {
  if (!credential) return `ip:${request.ip}`;
  return `id:${createHash('sha256').update(credential).digest('base64url').slice(0, 32)}`;
}

/** Cookie-authenticated routes ignore Authorization, which does not authenticate them. */
export function perIdentityKey(request: FastifyRequest): string {
  const cookies = (request as FastifyRequest & { cookies?: Record<string, string | undefined> })
    .cookies;
  const session = SESSION_COOKIES.map((name) => cookies?.[name]).find(Boolean);
  return credentialKey(session, request);
}

/** Bearer-only routes ignore cookies, which do not authenticate them. */
export function perBearerKey(request: FastifyRequest): string {
  const authorization = request.headers.authorization;
  const bearer =
    typeof authorization === 'string' && authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : undefined;
  return credentialKey(bearer, request);
}

/** Starting AI work (agent runs, conversations, assistant runs): per person, per minute. */
export const aiRateLimit = { max: 20, timeWindow: '1 minute', keyGenerator: perIdentityKey };

/** Payment and code-redemption actions. */
export const billingRateLimit = { max: 10, timeWindow: '1 minute', keyGenerator: perIdentityKey };
