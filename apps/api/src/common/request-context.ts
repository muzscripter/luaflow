import type { RequestMeta } from '@luaflow/audit-log';
import type { User } from '@luaflow/db';
import type { FastifyRequest } from 'fastify';

export interface RequestAuth {
  user: User;
  sessionId: string;
  csrfToken: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth?: RequestAuth;
    /** First-party browser cookie, set by the API. Not a hardware id. */
    deviceToken?: string;
  }
}

export function requestMeta(request: FastifyRequest): RequestMeta {
  const userAgent = request.headers['user-agent'];
  return {
    // request.ip honours the configured number of trusted proxy hops only.
    ipAddress: request.ip,
    userAgent: typeof userAgent === 'string' ? userAgent : null,
    requestId: request.id,
    deviceToken: request.deviceToken ?? null,
  };
}

export function requireAuth(request: FastifyRequest): RequestAuth {
  if (!request.auth) {
    // Guards run first; reaching this means a route was wrongly marked public.
    throw new Error('Route requires authentication but no session was resolved');
  }
  return request.auth;
}
