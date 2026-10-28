import { describe, expect, it } from 'vitest';
import { accessSubjectHash, normalizeIp } from './access-ban.js';

describe('access ban hashes', () => {
  it('folds trivial IP differences and nothing else', () => {
    expect(normalizeIp(' 127.0.0.1 ')).toBe('127.0.0.1');
    expect(normalizeIp('2001:DB8::1')).toBe('2001:db8::1');
    expect(accessSubjectHash(normalizeIp('10.0.0.1'))).toBe(accessSubjectHash('10.0.0.1'));
    expect(accessSubjectHash('10.0.0.1')).not.toBe(accessSubjectHash('10.0.0.2'));
    expect(accessSubjectHash('device-token')).toHaveLength(64);
  });
});
