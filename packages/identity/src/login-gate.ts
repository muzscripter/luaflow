import type { DatabaseClient, TransactionClient } from '@luaflow/db';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';
import { createHash } from 'node:crypto';
import { systemClock, type Clock } from './clock.js';

/** Verifies a human-check token (Cloudflare Turnstile in the API) with its provider. */
export interface HumanCheck {
  verify(token: string, ipAddress: string | null): Promise<boolean>;
}

export interface LoginGateOptions {
  /** Without one, the gate never asks for a human check and sign-in relies on rate limits. */
  humanCheck: HumanCheck | null;
  /** Failed sign-ins across all accounts in one window that turn the check on for everyone. */
  globalFailures: number;
  /** Failed sign-ins for one email in one window that turn the check on for that email. */
  emailFailures: number;
  windowMinutes: number;
  trustedDeviceDays: number;
  /** Trusted browsers kept per account; older ones are revoked. */
  maxTrustedDevices?: number;
  clock?: Clock;
}

export interface IssuedDevice {
  token: string;
  expiresAt: Date;
}

const GLOBAL_KEY = 'global';
/** The global count is read on every sign-in; a short cache keeps a flood from hammering it. */
const GLOBAL_CACHE_MS = 5_000;
const TOUCH_INTERVAL_MS = 24 * 3_600_000;

function emailKey(email: string): string {
  return `email:${createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex')}`;
}

/**
 * Decides, before any password hash runs, whether a sign-in must pass a human check. Counters
 * key on the hashed email, not the account, so the answer is the same whether or not an account
 * exists. A browser that signed in to the account before (trusted device) is never asked.
 */
export class LoginGate {
  private readonly clock: Clock;
  private globalCache: { count: number; at: number } | null = null;

  constructor(
    private readonly db: DatabaseClient,
    private readonly options: LoginGateOptions,
  ) {
    this.clock = options.clock ?? systemClock;
  }

  get humanCheckEnabled(): boolean {
    return this.options.humanCheck !== null;
  }

  private get windowMs(): number {
    return this.options.windowMinutes * 60_000;
  }

  /** True when `token` is a live trusted device of `userId`. */
  async isTrusted(userId: string | null, token: string | undefined): Promise<boolean> {
    if (!token || token.length < 32 || token.length > 128) return false;
    const now = this.clock();
    // Looked up even for an email with no account, so both cost the same query.
    const device = await this.db.trustedDevice.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (
      !userId ||
      !device ||
      device.userId !== userId ||
      device.revokedAt !== null ||
      device.expiresAt <= now
    ) {
      return false;
    }
    if (now.getTime() - device.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.db.trustedDevice.update({ where: { id: device.id }, data: { lastUsedAt: now } });
    }
    return true;
  }

  /** Whether an untrusted sign-in for `email` must pass a human check right now. */
  async challengeNeeded(email: string): Promise<{ needed: boolean; reason: string | null }> {
    if (!this.humanCheckEnabled) return { needed: false, reason: null };
    const since = new Date(this.clock().getTime() - this.windowMs);
    const own = await this.db.loginAttemptCounter.findUnique({ where: { key: emailKey(email) } });
    if (own && own.windowStart >= since && own.count >= this.options.emailFailures) {
      return { needed: true, reason: 'email_failures' };
    }
    if ((await this.globalCount(since)) >= this.options.globalFailures) {
      return { needed: true, reason: 'global_failures' };
    }
    return { needed: false, reason: null };
  }

  async verifyHuman(token: string | undefined, ipAddress: string | null): Promise<boolean> {
    const check = this.options.humanCheck;
    if (!check || !token) return false;
    try {
      return await check.verify(token, ipAddress);
    } catch {
      // Provider down or slow: fail closed for this sign-in; the person can retry the check.
      return false;
    }
  }

  /** Counts a failed sign-in for this email and for the whole service. */
  async recordFailure(email: string): Promise<void> {
    const now = this.clock();
    const since = new Date(now.getTime() - this.windowMs);
    for (const key of [emailKey(email), GLOBAL_KEY]) {
      await this.db.$executeRaw`
        INSERT INTO "login_attempt_counters" ("key", "count", "window_start")
        VALUES (${key}, 1, ${now})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "login_attempt_counters"."window_start" < ${since}
            THEN 1 ELSE "login_attempt_counters"."count" + 1 END,
          "window_start" = CASE WHEN "login_attempt_counters"."window_start" < ${since}
            THEN ${now} ELSE "login_attempt_counters"."window_start" END`;
    }
    if (this.globalCache) this.globalCache.count += 1;
  }

  /** A correct password clears this email's counter (the global one keeps its window). */
  async recordSuccess(email: string): Promise<void> {
    await this.db.loginAttemptCounter.deleteMany({ where: { key: emailKey(email) } });
  }

  /**
   * Remembers this browser for `userId` after a completed sign-in. Returns null when `current`
   * is already a live trusted device of the account (nothing new to set).
   */
  async remember(userId: string, current: string | undefined): Promise<IssuedDevice | null> {
    if (await this.isTrusted(userId, current)) return null;
    const now = this.clock();
    const token = generateToken(32);
    const expiresAt = new Date(now.getTime() + this.options.trustedDeviceDays * 86_400_000);
    await this.db.$transaction(async (tx) => {
      await tx.trustedDevice.create({
        data: { id: uuidv7(), userId, tokenHash: hashToken(token), expiresAt },
      });
      const keep = this.options.maxTrustedDevices ?? 20;
      const stale = await tx.trustedDevice.findMany({
        where: { userId, revokedAt: null },
        orderBy: { lastUsedAt: 'desc' },
        skip: keep,
        select: { id: true },
      });
      if (stale.length > 0) {
        await tx.trustedDevice.updateMany({
          where: { id: { in: stale.map((row) => row.id) } },
          data: { revokedAt: now },
        });
      }
    });
    return { token, expiresAt };
  }

  private async globalCount(since: Date): Promise<number> {
    const now = this.clock().getTime();
    if (this.globalCache && now - this.globalCache.at < GLOBAL_CACHE_MS) {
      return this.globalCache.count;
    }
    const row = await this.db.loginAttemptCounter.findUnique({ where: { key: GLOBAL_KEY } });
    const count = row && row.windowStart >= since ? row.count : 0;
    this.globalCache = { count, at: now };
    return count;
  }
}

/** Revokes every trusted browser of an account (password change or reset, account erasure). */
export async function revokeTrustedDevices(
  tx: TransactionClient | DatabaseClient,
  userId: string,
  now: Date,
): Promise<void> {
  await tx.trustedDevice.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now },
  });
}
