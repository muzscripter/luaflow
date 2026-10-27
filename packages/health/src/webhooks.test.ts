import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyRobloxSignature } from './webhooks.service.js';

const secret = Buffer.from('a-long-test-secret-value');
const body = '{"NotificationId":"n1","EventType":"SampleNotification"}';
const sign = (t: number, payload = body, key = secret) =>
  `t=${t},v1=${createHmac('sha256', key).update(`${t}.${payload}`).digest('base64')}`;

describe('Roblox webhook signature', () => {
  const now = 1_800_000_000;

  it('accepts a fresh, correctly signed delivery', () => {
    expect(verifyRobloxSignature(sign(now), body, secret, now)).toBe('ok');
  });

  it('refuses a changed body, a wrong secret or a missing header', () => {
    expect(verifyRobloxSignature(sign(now), body.replace('n1', 'n2'), secret, now)).toBe(
      'signature',
    );
    expect(verifyRobloxSignature(sign(now, body, Buffer.from('other')), body, secret, now)).toBe(
      'signature',
    );
    expect(verifyRobloxSignature(undefined, body, secret, now)).toBe('signature');
    expect(verifyRobloxSignature('t=abc,v1=xyz', body, secret, now)).toBe('signature');
  });

  it('refuses a replay outside ten minutes', () => {
    expect(verifyRobloxSignature(sign(now - 601), body, secret, now)).toBe('stale');
    expect(verifyRobloxSignature(sign(now - 599), body, secret, now)).toBe('ok');
  });
});
