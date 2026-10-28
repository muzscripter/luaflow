import { describe, expect, it } from 'vitest';
import { isUnreliableClientAddress } from './client-address.js';

describe('isUnreliableClientAddress', () => {
  it('treats loopback, private, link-local and carrier-grade NAT as shared', () => {
    for (const ip of [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.0.1',
      '172.31.255.1',
      '192.168.1.20',
      '169.254.1.1',
      '100.64.0.1',
      '100.127.255.1',
      '0.0.0.0',
      '::1',
      'fe80::1',
      'fd00::1',
      '::ffff:10.1.2.3',
      '::ffff:172.16.5.5',
      '::ffff:169.254.1.1',
      '::ffff:100.64.1.1',
      '[::ffff:192.168.0.5]',
    ]) {
      expect(isUnreliableClientAddress(ip), ip).toBe(true);
    }
  });

  it('leaves ordinary public addresses usable', () => {
    for (const ip of [
      '203.0.113.9',
      '8.8.8.8',
      '172.15.0.1',
      '172.32.0.1',
      '100.128.0.1',
      '2001:db8::1',
      '::ffff:8.8.8.8',
    ]) {
      expect(isUnreliableClientAddress(ip), ip).toBe(false);
    }
  });
});
