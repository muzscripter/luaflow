import { describe, expect, it } from 'vitest';
import {
  deriveCsrfToken,
  generateToken,
  hashToken,
  timingSafeEqualBuffers,
  timingSafeEqualStrings,
} from './tokens.js';

describe('tokens', () => {
  it('generates unique url-safe tokens with at least 256 bits by default', () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('refuses low-entropy tokens', () => {
    expect(() => generateToken(8)).toThrow(RangeError);
  });

  it('hashes deterministically to 32 bytes', () => {
    expect(hashToken('abc')).toEqual(hashToken('abc'));
    expect(hashToken('abc')).toHaveLength(32);
    expect(Buffer.from(hashToken('abc')).equals(Buffer.from(hashToken('abd')))).toBe(false);
  });

  it('compares safely', () => {
    expect(timingSafeEqualBuffers(Buffer.from('a'), Buffer.from('ab'))).toBe(false);
    expect(timingSafeEqualStrings('same', 'same')).toBe(true);
    expect(timingSafeEqualStrings('same', 'diff')).toBe(false);
  });

  it('derives a stable CSRF token per session token', () => {
    const session = generateToken();
    expect(deriveCsrfToken(session)).toBe(deriveCsrfToken(session));
    expect(deriveCsrfToken(session)).not.toBe(deriveCsrfToken(generateToken()));
    expect(deriveCsrfToken(session)).not.toContain(session);
  });
});
