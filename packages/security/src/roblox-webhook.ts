import { createHmac } from 'node:crypto';
import { timingSafeEqualBuffers } from './tokens.js';

export type WebhookVerificationResult =
  | { ok: true; timestamp: number }
  | {
      ok: false;
      reason: 'missing_header' | 'malformed_header' | 'stale' | 'bad_signature' | 'no_secret';
    };

/**
 * Verifies a Roblox webhook `roblox-signature` header (`t=<unix seconds>,v1=<base64 sig>`).
 * Signature: Base64(HMAC-SHA256(secret, `${t}.${rawBody}`)), per
 * https://create.roblox.com/docs/cloud/webhooks/webhook-notifications (verified 2026-10-26).
 * Replay protection beyond the timestamp window (event id store) is the caller's job.
 */
export function verifyRobloxWebhookSignature(params: {
  header: string | undefined;
  rawBody: Buffer | string;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): WebhookVerificationResult {
  const { header, rawBody, secret } = params;
  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tolerance = params.toleranceSeconds ?? 300;

  if (!secret) {
    return { ok: false, reason: 'no_secret' };
  }
  if (!header) {
    return { ok: false, reason: 'missing_header' };
  }
  const parts = new Map<string, string>();
  for (const part of header.split(',')) {
    const index = part.indexOf('=');
    if (index <= 0) {
      return { ok: false, reason: 'malformed_header' };
    }
    parts.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  const t = parts.get('t');
  const v1 = parts.get('v1');
  if (!t || !v1 || !/^\d{1,12}$/.test(t)) {
    return { ok: false, reason: 'malformed_header' };
  }
  const timestamp = Number(t);
  const body = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
  const expected = createHmac('sha256', secret).update(`${t}.${body}`, 'utf8').digest();
  const provided = Buffer.from(v1, 'base64');
  // Signature first: a stale-versus-bad reply would tell an attacker the timestamp parsed.
  if (!timingSafeEqualBuffers(expected, provided)) {
    return { ok: false, reason: 'bad_signature' };
  }
  if (Math.abs(now - timestamp) > tolerance) {
    return { ok: false, reason: 'stale' };
  }
  return { ok: true, timestamp };
}
