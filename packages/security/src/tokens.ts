import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** Cryptographically random, URL-safe token. 32 bytes = 256 bits of entropy by default. */
export function generateToken(bytes = 32): string {
  if (bytes < 16) {
    throw new RangeError('Tokens must have at least 128 bits of entropy');
  }
  return randomBytes(bytes).toString('base64url');
}

/** SHA-256 of a high-entropy token. Suitable for lookup; not for passwords. */
export function hashToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

export function timingSafeEqualBuffers(a: Buffer, b: Buffer): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/** Compares two strings in constant time with respect to their content (hashes first). */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  return timingSafeEqual(hashToken(a), hashToken(b));
}

/**
 * CSRF token bound to a session: HMAC of a fixed label keyed by the session token.
 * Recomputed from the HttpOnly session cookie on each request, so nothing is stored (ADR-0003).
 */
export function deriveCsrfToken(sessionToken: string): string {
  return createHmac('sha256', sessionToken).update('lf-csrf-v1', 'utf8').digest('base64url');
}
