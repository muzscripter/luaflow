import { ApiError } from './api';

/** Busy or briefly unavailable: worth asking again. */
const TRANSIENT = new Set([429, 503]);
const MAX_TRANSIENT_RETRIES = 4;
const MAX_DELAY_MS = 8_000;

export function isTransient(error: unknown): boolean {
  return error instanceof ApiError && TRANSIENT.has(error.status);
}

/**
 * Whether React Query should try again. Client errors (403, 404, 422) will not change on retry;
 * 429 and 503 usually do, so they get a few more attempts than other failures.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (isTransient(error)) return failureCount < MAX_TRANSIENT_RETRIES;
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

/** Wait the server's Retry-After when it sent one, else back off exponentially with jitter. */
export function retryDelay(attempt: number, error: unknown, random = Math.random): number {
  if (error instanceof ApiError && error.retryAfterSeconds !== undefined) {
    return Math.min(error.retryAfterSeconds * 1000, MAX_DELAY_MS);
  }
  const base = Math.min(500 * 2 ** attempt, MAX_DELAY_MS);
  return Math.round(base / 2 + random() * (base / 2));
}
