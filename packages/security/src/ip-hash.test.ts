import { describe, expect, it } from 'vitest';
import { hashIpAddress } from './ip-hash.js';

describe('hashIpAddress', () => {
  it('returns a 64-char hex digest and hides the raw IP', () => {
    const hash = hashIpAddress('203.0.113.9', 'pepper');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('203');
  });

  it('changes when the pepper changes', () => {
    expect(hashIpAddress('203.0.113.9', 'a')).not.toBe(hashIpAddress('203.0.113.9', 'b'));
  });

  it('returns null for missing IPs', () => {
    expect(hashIpAddress(null)).toBeNull();
    expect(hashIpAddress(undefined)).toBeNull();
    expect(hashIpAddress('')).toBeNull();
  });
});
