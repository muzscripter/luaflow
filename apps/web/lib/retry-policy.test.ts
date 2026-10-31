import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { retryDelay, shouldRetry } from './retry-policy';

const error = (status: number, retryAfterSeconds?: number) =>
  new ApiError(status, { code: 'rate_limited', message: 'busy' }, retryAfterSeconds);

describe('retry policy', () => {
  it('retries 429 and 503 a few times', () => {
    expect(shouldRetry(0, error(429))).toBe(true);
    expect(shouldRetry(3, error(503))).toBe(true);
    expect(shouldRetry(4, error(429))).toBe(false);
  });

  it('does not retry other client errors', () => {
    expect(shouldRetry(0, error(403))).toBe(false);
    expect(shouldRetry(0, error(404))).toBe(false);
  });

  it('retries other failures twice', () => {
    expect(shouldRetry(1, error(500))).toBe(true);
    expect(shouldRetry(2, error(500))).toBe(false);
  });

  it('waits Retry-After when given, capped', () => {
    expect(retryDelay(0, error(429, 2))).toBe(2000);
    expect(retryDelay(0, error(429, 60))).toBe(8000);
  });

  it('backs off exponentially with jitter otherwise', () => {
    expect(retryDelay(0, error(429), () => 0)).toBe(250);
    expect(retryDelay(0, error(429), () => 1)).toBe(500);
    expect(retryDelay(3, error(503), () => 1)).toBe(4000);
    expect(retryDelay(10, error(503), () => 1)).toBe(8000);
  });
});
