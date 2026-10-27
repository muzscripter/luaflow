import { createHash, createHmac } from 'node:crypto';

/** Pseudonymous player key: HMAC-SHA256(experience salt, Roblox UserId), first 32 hex chars. */
export function playerKey(salt: Uint8Array, userId: string): string {
  return createHmac('sha256', salt).update(userId, 'utf8').digest('hex').slice(0, 32);
}

/**
 * Stable bucket 0-9999 for an (experiment or config) key and a player. Same inputs, same bucket,
 * on any server; independent between keys.
 */
export function bucketOf(key: string, player: string): number {
  const digest = createHash('sha256').update(`${key}\u0000${player}`, 'utf8').digest();
  return digest.readUInt32BE(0) % 10_000;
}

/** Short one-way id for values we only need to group by (e.g. a server JobId). */
export function shortHash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 16);
}
