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
  }
}

const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

/** A browser-generated id, or null. Anything else is ignored so a bad header cannot fail the request. */
export function deviceIdFrom(request: FastifyRequest): string | null {
  const raw = request.headers['x-device-id'];
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  return DEVICE_ID.test(id) ? id : null;
}

export function requestMeta(request: FastifyRequest): RequestMeta {
  const userAgent = request.headers['user-agent'];
  return {
    // request.ip honours the configured number of trusted proxy hops only.
    ipAddress: request.ip,
    userAgent: typeof userAgent === 'string' ? userAgent : null,
    requestId: request.id,
    deviceId: deviceIdFrom(request),
  };
}

export function requireAuth(request: FastifyRequest): RequestAuth {
  if (!request.auth) {
    // Guards run first; reaching this means a route was wrongly marked public.
    throw new Error('Route requires authentication but no session was resolved');
  }
  return request.auth;
}
