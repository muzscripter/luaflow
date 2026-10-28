import type { FastifyRequest } from 'fastify';

/** Read at startup from config; mutable so tests and config can set it before routes register. */
export const authRateLimit = {
  max: 10,
  timeWindow: '1 minute',
  keyGenerator: (request: FastifyRequest) => `auth:${request.ip}`,
};

/**
 * Stricter IP throttle for sign-up (invite / referral codes). Codes are hashed server-side;
 * this only slows brute-force guessing — no device fingerprinting. Default 5/min for production;
 * tests raise it via configureSignupRateLimit (see app.factory) so parallel e2e on one IP works.
 */
export const signupRateLimit = {
  max: 5,
  timeWindow: '1 minute',
  keyGenerator: (request: FastifyRequest) => `signup:${request.ip}`,
};

export function configureAuthRateLimit(perMinute: number) {
  authRateLimit.max = perMinute;
}

export function configureSignupRateLimit(perMinute: number) {
  signupRateLimit.max = perMinute;
}
