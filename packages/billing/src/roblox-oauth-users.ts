/**
 * Roblox caps a private OAuth app at 10 authorized users until it passes review (doc 06). A person
 * counts once whether they signed in with Roblox, linked a studio's Roblox account, or both.
 */
export const ROBLOX_OAUTH_USER_LIMIT = 10;
export const ROBLOX_OAUTH_WARN_AT = 8;

export interface RobloxOAuthUsage {
  users: number;
  limit: number;
  warnAt: number;
  /** "ok" below warnAt, "warn" from warnAt, "full" at or over the limit. */
  level: 'ok' | 'warn' | 'full';
}

export function robloxOAuthUsage(
  signInSubjects: readonly string[],
  connectionOwners: readonly (bigint | null)[],
): RobloxOAuthUsage {
  const ids = new Set(signInSubjects);
  for (const owner of connectionOwners) if (owner !== null) ids.add(owner.toString());
  const users = ids.size;
  const level =
    users >= ROBLOX_OAUTH_USER_LIMIT ? 'full' : users >= ROBLOX_OAUTH_WARN_AT ? 'warn' : 'ok';
  return { users, limit: ROBLOX_OAUTH_USER_LIMIT, warnAt: ROBLOX_OAUTH_WARN_AT, level };
}
