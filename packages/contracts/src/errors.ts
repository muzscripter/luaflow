import { z } from 'zod';

export const ERROR_CODES = [
  'validation_failed',
  'unauthenticated',
  'csrf_failed',
  'forbidden',
  /** Owner or admin without two-step on a server that requires it (MFA_REQUIRE_PRIVILEGED). */
  'mfa_required',
  'not_found',
  'conflict',
  'payload_too_large',
  'unsupported_format',
  'rate_limited',
  /** Sign-in needs a human check (Cloudflare Turnstile) before the password is checked. */
  'challenge_required',
  'plan_limit_reached',
  /** The studio turned off the module this route or tool belongs to (Modules page). */
  'module_disabled',
  'provider_unavailable',
  'internal',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    requestId: z.string().optional(),
    details: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  }),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

/**
 * Error raised by domain services. The API maps `code` to an HTTP status; `message` is safe
 * to show to the user and must never contain secrets or internal details.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const HTTP_STATUS_BY_CODE: Readonly<Record<ErrorCode, number>> = Object.freeze({
  validation_failed: 400,
  unauthenticated: 401,
  plan_limit_reached: 402,
  csrf_failed: 403,
  forbidden: 403,
  mfa_required: 403,
  module_disabled: 403,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  unsupported_format: 422,
  rate_limited: 429,
  challenge_required: 403,
  internal: 500,
  provider_unavailable: 503,
});
