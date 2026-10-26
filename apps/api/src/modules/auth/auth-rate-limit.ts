import type { FastifyRequest } from 'fastify';

/** Read at startup from config; mutable so tests and config can set it before routes register. */
export const authRateLimit = {
  max: 10,
  timeWindow: '1 minute',
  keyGenerator: (request: FastifyRequest) => `auth:${request.ip}`,
};

export function configureAuthRateLimit(perMinute: number) {
  authRateLimit.max = perMinute;
}
