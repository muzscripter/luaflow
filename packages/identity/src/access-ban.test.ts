import { describe, expect, it } from 'vitest';
import { deviceKeyFromId, deviceKeyHex, emailBanSubject, normalizeIp } from './access-ban.js';

describe('normalizeIp', () => {
  it('collapses mapped IPv6 and leading zeros', () => {
    expect(normalizeIp('::ffff:01.2.3.4')).toBe('1.2.3.4');
    expect(normalizeIp(' 203.0.113.7 ')).toBe('203.0.113.7');
    expect(normalizeIp('[2001:db8::1]')).toBe('2001:db8::1');
  });

  it('rejects hostnames and impossible octets', () => {
    expect(normalizeIp('studio.example')).toBeNull();
    expect(normalizeIp('1.2.3.256')).toBeNull();
    expect(normalizeIp('')).toBeNull();
  });
});

describe('device keys', () => {
  it('hashes a browser id and ignores anything else', () => {
    const key = deviceKeyFromId('a'.repeat(32));
    expect(key).not.toBeNull();
    expect(deviceKeyHex(key!)).toHaveLength(64);
    expect(deviceKeyFromId('short')).toBeNull();
    expect(deviceKeyFromId('has spaces in the id!!')).toBeNull();
    expect(deviceKeyHex(deviceKeyFromId('a'.repeat(32))!)).toBe(deviceKeyHex(key!));
  });

  it('does not store the email on an email ban subject', () => {
    const subject = emailBanSubject(' Person@Example.com ');
    expect(subject).toHaveLength(64);
    expect(subject).not.toContain('example');
    expect(emailBanSubject('person@example.com')).toBe(subject);
  });
});
