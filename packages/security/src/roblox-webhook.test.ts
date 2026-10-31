import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyRobloxWebhookSignature } from './roblox-webhook.js';

const secret = 'webhook-secret';
const body = '{"NotificationId":"abc","EventType":"SampleNotification"}';
const now = 1_790_000_000;

function sign(t: number, payload = body): string {
  const sig = createHmac('sha256', secret).update(`${t}.${payload}`).digest('base64');
  return `t=${t},v1=${sig}`;
}

describe('verifyRobloxWebhookSignature', () => {
  it('accepts a valid, fresh signature', () => {
    expect(
      verifyRobloxWebhookSignature({ header: sign(now), rawBody: body, secret, nowSeconds: now }),
    ).toEqual({
      ok: true,
      timestamp: now,
    });
  });

  it('rejects a tampered body', () => {
    const result = verifyRobloxWebhookSignature({
      header: sign(now),
      rawBody: body.replace('abc', 'abd'),
      secret,
      nowSeconds: now,
    });
    expect(result).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('rejects stale timestamps (replay window)', () => {
    const result = verifyRobloxWebhookSignature({
      header: sign(now - 301),
      rawBody: body,
      secret,
      nowSeconds: now,
    });
    expect(result).toEqual({ ok: false, reason: 'stale' });
  });

  it('reports a bad signature before it reports a stale timestamp', () => {
    const result = verifyRobloxWebhookSignature({
      header: sign(now - 301, body.replace('abc', 'abd')),
      rawBody: body,
      secret,
      nowSeconds: now,
    });
    expect(result).toEqual({ ok: false, reason: 'bad_signature' });
  });

  it('rejects missing or malformed headers and unsigned webhooks', () => {
    expect(verifyRobloxWebhookSignature({ header: undefined, rawBody: body, secret }).ok).toBe(
      false,
    );
    expect(verifyRobloxWebhookSignature({ header: 'garbage', rawBody: body, secret }).ok).toBe(
      false,
    );
    expect(
      verifyRobloxWebhookSignature({ header: `t=${now}`, rawBody: body, secret, nowSeconds: now }),
    ).toEqual({
      ok: false,
      reason: 'malformed_header',
    });
    expect(verifyRobloxWebhookSignature({ header: sign(now), rawBody: body, secret: '' }).ok).toBe(
      false,
    );
  });
});
