import type { DatabaseClient, TransactionClient } from '@luaflow/db';
import { sha256Hex } from '@luaflow/security';

type BanClient = DatabaseClient | TransactionClient;

/** Shown for an IP or browser ban. It does not say which, and it does not name an account. */
export const SIGN_IN_UNAVAILABLE = 'Sign-in is not available from this browser or network.';

export interface AccessSignals {
  ipAddress?: string | null;
  deviceToken?: string | null;
}

/** Lower-case trim so `127.0.0.1` and `127.0.0.1 ` ban the same address. IPv6 forms are not folded. */
export function normalizeIp(ip: string): string {
  return ip.trim().toLowerCase();
}

/** Hex SHA-256. Used for IP addresses and for the first-party browser cookie. */
export function accessSubjectHash(value: string): string {
  return sha256Hex(value);
}

/**
 * True when this request's address or browser cookie matches a live ban.
 *
 * The browser value is a random id in an HttpOnly cookie, not a hardware id. Clearing cookies,
 * another browser, or a shared computer changes it. An IP ban also matches other people behind
 * the same address (NAT, VPN, office).
 */
export async function isNetworkBanned(
  db: BanClient,
  signals: AccessSignals | undefined,
): Promise<boolean> {
  const hashes: { kind: 'IP' | 'FINGERPRINT'; hash: string }[] = [];
  const ip = signals?.ipAddress?.trim();
  if (ip) hashes.push({ kind: 'IP', hash: accessSubjectHash(normalizeIp(ip)) });
  const device = signals?.deviceToken;
  if (device && device.length >= 32 && device.length <= 200) {
    hashes.push({ kind: 'FINGERPRINT', hash: accessSubjectHash(device) });
  }
  if (hashes.length === 0) return false;
  const row = await db.accessBan.findFirst({
    where: {
      liftedAt: null,
      OR: hashes.map((item) => ({ kind: item.kind, subjectHash: item.hash })),
    },
    select: { id: true },
  });
  return row !== null;
}

/** True when this person has a live account ban, even if their status was set back to active. */
export async function accountIsBanned(db: BanClient, userId: string): Promise<boolean> {
  const row = await db.accessBan.findFirst({
    where: { kind: 'ACCOUNT', userId, liftedAt: null },
    select: { id: true },
  });
  return row !== null;
}
