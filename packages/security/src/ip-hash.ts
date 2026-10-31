import { createHash } from 'node:crypto';

/**
 * Hash a client IP for policy-acceptance proof. Raw IPs are not stored on acceptance rows.
 * Pepper is optional; the versioned prefix still avoids storing the address in the clear.
 */
export function hashIpAddress(
  ip: string | null | undefined,
  pepper: string | undefined = undefined,
): string | null {
  if (!ip || ip.length === 0 || ip.length > 64) return null;
  return createHash('sha256')
    .update(`lf-policy-ip-v1:${pepper ?? ''}:${ip}`, 'utf8')
    .digest('hex');
}
