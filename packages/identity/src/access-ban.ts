import type { DatabaseClient, TransactionClient } from '@luaflow/db';
import { hashToken } from '@luaflow/security';

/** Kinds stored on access_bans. DEVICE is a browser id, not a hardware id. */
export type BanKind = 'ACCOUNT' | 'IP' | 'DEVICE' | 'EMAIL';

export interface BanSubject {
  kind: BanKind;
  subject: string;
}

const DEVICE_ID = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * The address the server will compare bans against.
 * IPv4-mapped IPv6 (`::ffff:1.2.3.4`) collapses to IPv4. Leading zeros are removed so
 * `01.2.3.4` and `1.2.3.4` are the same ban. Anything that is not an IP is rejected.
 */
export function normalizeIp(value: string | null | undefined): string | null {
  if (!value) return null;
  let ip = value.trim().toLowerCase();
  if (ip.startsWith('[') && ip.endsWith(']')) ip = ip.slice(1, -1);
  if (ip.startsWith('::ffff:')) ip = ip.slice('::ffff:'.length);
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) {
    const parts = ip.split('.').map((part) => Number(part));
    if (parts.some((part) => !Number.isInteger(part) || part > 255)) return null;
    return parts.join('.');
  }
  if (ip.includes(':') && /^[0-9a-f:]{2,45}$/.test(ip)) return ip;
  return null;
}

/** SHA-256 of a browser-generated id, or null when the header is missing or the wrong shape. */
export function deviceKeyFromId(id: string | null | undefined): Uint8Array<ArrayBuffer> | null {
  if (!id || !DEVICE_ID.test(id)) return null;
  return hashToken(id);
}

export function deviceKeyHex(key: Uint8Array<ArrayBuffer>): string {
  return Buffer.from(key).toString('hex');
}

/** Hex SHA-256 of the normalized email. The address itself is not stored on an email ban. */
export function emailBanSubject(email: string): string {
  return Buffer.from(hashToken(email.trim().toLowerCase())).toString('hex');
}

export function banSubjects(input: {
  userId?: string | null;
  ips?: readonly (string | null | undefined)[];
  deviceIds?: readonly (string | null | undefined)[];
  deviceKeys?: readonly (Uint8Array<ArrayBuffer> | null | undefined)[];
  email?: string | null;
}): BanSubject[] {
  const subjects: BanSubject[] = [];
  if (input.userId) subjects.push({ kind: 'ACCOUNT', subject: input.userId });
  for (const ip of input.ips ?? []) {
    const normalized = normalizeIp(ip);
    if (normalized) subjects.push({ kind: 'IP', subject: normalized });
  }
  for (const id of input.deviceIds ?? []) {
    const key = deviceKeyFromId(id);
    if (key) subjects.push({ kind: 'DEVICE', subject: deviceKeyHex(key) });
  }
  for (const key of input.deviceKeys ?? []) {
    if (key && key.byteLength > 0) subjects.push({ kind: 'DEVICE', subject: deviceKeyHex(key) });
  }
  if (input.email) subjects.push({ kind: 'EMAIL', subject: emailBanSubject(input.email) });
  const seen = new Set<string>();
  return subjects.filter((subject) => {
    const key = `${subject.kind}:${subject.subject}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type BanReader = Pick<DatabaseClient | TransactionClient, 'accessBan'>;

/** The first ban that is still in force, or null. Expired and lifted rows do not count. */
export async function findActiveBan(
  db: BanReader,
  now: Date,
  subjects: readonly BanSubject[],
): Promise<{ kind: BanKind; subject: string } | null> {
  if (subjects.length === 0) return null;
  const row = await db.accessBan.findFirst({
    where: {
      liftedAt: null,
      AND: [
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        { OR: subjects.map((subject) => ({ kind: subject.kind, subject: subject.subject })) },
      ],
    },
    select: { kind: true, subject: true },
  });
  return row ? { kind: row.kind, subject: row.subject } : null;
}
