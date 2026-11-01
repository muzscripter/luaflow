import { AppError } from '@luaflow/contracts';
import { createPrismaClient, withTenant } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { afterAll, describe, expect, it } from 'vitest';
import { CreditsService } from './credits.js';
import type { MeteredUsage } from './pricing.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required for integration tests');
}
const db = createPrismaClient({ databaseUrl });
let now = new Date('2026-10-27T12:00:00Z');
// Individual (Free) has no shipLua AI by default. These tests exercise the credit mechanics, so
// they give Free the old 200-credit allowance through config (AI_PLAN_TERMS works the same way).
const FREE_WITH_AI = { monthlyCredits: 200 } as const;
const credits = new CreditsService(db, {
  clock: () => now,
  maxConcurrentJobs: 10,
  aiTerms: { FREE: FREE_WITH_AI },
});

afterAll(async () => {
  await db.$disconnect();
});

async function studio(): Promise<string> {
  const id = uuidv7();
  await db.organization.create({ data: { id, slug: `c-${id.slice(-12)}`, name: 'Credits' } });
  return id;
}

const opus = (inputTokens: number, outputTokens: number): MeteredUsage => ({
  provider: 'anthropic',
  model: 'claude-opus-5-5',
  inputTokens,
  outputTokens,
});

async function code(promise: Promise<unknown>): Promise<string | undefined> {
  return promise.then(
    () => undefined,
    (error: unknown) => (error instanceof AppError ? error.code : String(error)),
  );
}

const balance = (orgId: string) =>
  withTenant(db, orgId, async (tx) => {
    await credits.lock(tx, orgId);
    return credits.balances(tx, orgId);
  });

describe('CreditsService', () => {
  it('gives Individual (Free) no shipLua AI by default: no credits, setup credit or tiers', async () => {
    const plain = new CreditsService(db, { clock: () => now, setupCredits: true });
    const orgId = await studio();
    const balances = await withTenant(db, orgId, async (tx) => {
      await plain.lock(tx, orgId);
      return plain.balances(tx, orgId);
    });
    expect(balances.total).toBe(0);
    expect(
      await code(
        withTenant(db, orgId, (tx) =>
          plain.reserve(tx, orgId, { purpose: 'cli_chat', refId: 'x' }),
        ),
      ),
    ).toBeDefined();
    const access = await withTenant(db, orgId, (tx) => plain.hostedModelAccess(tx, orgId));
    expect(access).toEqual({ plan: 'FREE', tiers: [], unrestricted: false });
  });

  it('grants 200 Free credits without a card or subscription, holds and charges usage', async () => {
    const orgId = await studio();
    expect((await balance(orgId)).MONTHLY).toBe(200);
    const account = await withTenant(db, orgId, (tx) =>
      tx.billingAccount.findUniqueOrThrow({ where: { orgId } }),
    );
    expect(account).toMatchObject({
      plan: 'FREE',
      status: 'NONE',
      stripeCustomerId: null,
      stripeSubscriptionId: null,
    });

    await withTenant(db, orgId, (tx) =>
      credits.reserve(tx, orgId, { purpose: 'conversation', refId: 'run-1' }),
    );
    expect((await balance(orgId)).total).toBe(160);

    // 20k input + 1k output on Opus 5.5 = $0.08 + $0.02 = $0.10; ×1.5 = 15 credits.
    const settled = await withTenant(db, orgId, (tx) =>
      credits.settle(tx, orgId, {
        purpose: 'conversation',
        refId: 'run-1',
        usage: opus(20_000, 1_000),
      }),
    );
    expect(settled.credits).toBe(15);
    expect((await balance(orgId)).total).toBe(185);

    // Settling twice changes nothing.
    await withTenant(db, orgId, (tx) =>
      credits.settle(tx, orgId, {
        purpose: 'conversation',
        refId: 'run-1',
        usage: opus(20_000, 1_000),
      }),
    );
    expect((await balance(orgId)).total).toBe(185);

    const ledger = await withTenant(db, orgId, (tx) =>
      tx.creditLedgerEntry.findMany({ where: { orgId }, orderBy: { id: 'asc' } }),
    );
    expect(ledger.map((entry) => [entry.kind, entry.amount, entry.balanceAfter])).toEqual([
      ['GRANT', 200, 200],
      ['RESERVE', -40, 160],
      ['RELEASE', 25, 185],
    ]);
    const usage = await withTenant(db, orgId, (tx) =>
      tx.aiUsageEvent.findFirstOrThrow({ where: { orgId } }),
    );
    expect(usage.costMicros).toBe(100_000n);
    expect(usage.credits).toBe(15);
  });

  it('never lets concurrent jobs spend the same credits twice', async () => {
    const orgId = await studio();
    await balance(orgId); // 200 included credits
    // 8 jobs × 40 credits = 320 > 200, all started at once.
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        code(
          withTenant(db, orgId, (tx) =>
            credits.reserve(tx, orgId, { purpose: 'conversation', refId: `job-${index}` }),
          ),
        ),
      ),
    );
    const started = results.filter((result) => result === undefined).length;
    // Five full holds (200) leave nothing; later jobs are refused for lack of credits.
    expect(started).toBe(5);
    expect(results.filter((result) => result === 'plan_limit_reached')).toHaveLength(3);
    const after = await balance(orgId);
    expect(after.total).toBe(0);
    const held = await withTenant(db, orgId, (tx) => credits.heldCredits(tx, orgId));
    expect(held).toBe(200);
  });

  it('caps concurrent jobs per studio and returns stale holds', async () => {
    const limited = new CreditsService(db, {
      clock: () => now,
      maxConcurrentJobs: 2,
      holdTtlMs: 60_000,
      aiTerms: { FREE: FREE_WITH_AI },
    });
    const orgId = await studio();
    for (const refId of ['a', 'b']) {
      await withTenant(db, orgId, (tx) =>
        limited.reserve(tx, orgId, { purpose: 'agent_run', refId }),
      );
    }
    expect(
      await code(
        withTenant(db, orgId, (tx) =>
          limited.reserve(tx, orgId, { purpose: 'agent_run', refId: 'c' }),
        ),
      ),
    ).toBe('rate_limited');

    const before = now;
    now = new Date(before.getTime() + 120_000);
    try {
      expect(await limited.sweepExpiredHolds()).toBeGreaterThanOrEqual(2);
      expect((await balance(orgId)).total).toBe(200);
    } finally {
      now = before;
    }
  });

  it('resets included credits on the anniversary and keeps purchased ones', async () => {
    const orgId = await studio();
    await withTenant(db, orgId, async (tx) => {
      await credits.lock(tx, orgId);
      await credits.grant(tx, orgId, {
        kind: 'PURCHASED',
        amount: 1000,
        source: 'stripe:cs_test_1',
        paymentRef: 'pi_test_1',
        expiresAt: new Date('2027-10-27T12:00:00Z'),
        reason: 'Bought 1,000 credits',
      });
      // A retried webhook is a no-op.
      const again = await credits.grant(tx, orgId, {
        kind: 'PURCHASED',
        amount: 1000,
        source: 'stripe:cs_test_1',
        reason: 'Bought 1,000 credits',
      });
      expect(again.created).toBe(false);
    });
    expect(await balance(orgId)).toMatchObject({ MONTHLY: 200, PURCHASED: 1000, total: 1200 });

    // Monthly credits are spent before purchased ones.
    await withTenant(db, orgId, (tx) =>
      credits.reserve(tx, orgId, { purpose: 'ai_review', refId: 'r1' }),
    );
    expect(await balance(orgId)).toMatchObject({ MONTHLY: 120, PURCHASED: 1000 });
    await withTenant(db, orgId, (tx) =>
      credits.settle(tx, orgId, {
        purpose: 'ai_review',
        refId: 'r1',
        usage: opus(100_000, 10_000),
      }),
    );
    // $0.40 + $0.20 = $0.60 × 1.5 = 90 credits: 80 from the hold, 10 more taken after.
    expect(await balance(orgId)).toMatchObject({ MONTHLY: 110, PURCHASED: 1000 });

    const before = now;
    now = new Date('2026-11-28T00:00:00Z');
    try {
      expect(await balance(orgId)).toMatchObject({ MONTHLY: 200, PURCHASED: 1000 });
      const account = await db.billingAccount.findUniqueOrThrow({ where: { orgId } });
      expect(account.periodStart.toISOString()).toBe('2026-11-27T12:00:00.000Z');
      expect(account.periodEnd.toISOString()).toBe('2026-12-27T12:00:00.000Z');
    } finally {
      now = before;
    }

    // A refund removes what is left of the purchase.
    const result = await withTenant(db, orgId, (tx) =>
      credits.revokePayment(tx, orgId, 'pi_test_1', 'Refunded'),
    );
    expect(result).toEqual({ revoked: 1000, alreadySpent: 0 });
  });

  it('honours the spending limit, the emergency stop and mock runs', async () => {
    const orgId = await studio();
    await balance(orgId);
    await db.billingAccount.update({ where: { orgId }, data: { monthlySpendLimit: 30 } });
    await withTenant(db, orgId, (tx) =>
      credits.reserve(tx, orgId, { purpose: 'conversation', refId: 'x' }),
    );
    // The hold was capped at the 30 credits of room under the limit.
    expect(await withTenant(db, orgId, (tx) => credits.heldCredits(tx, orgId))).toBe(30);
    expect(
      await code(
        withTenant(db, orgId, (tx) =>
          credits.reserve(tx, orgId, { purpose: 'conversation', refId: 'y' }),
        ),
      ),
    ).toBe('plan_limit_reached');
    await withTenant(db, orgId, (tx) =>
      credits.settle(tx, orgId, {
        purpose: 'conversation',
        refId: 'x',
        usage: { provider: 'mock', model: 'mock', inputTokens: 5000, outputTokens: 500 },
      }),
    );
    expect((await balance(orgId)).total).toBe(200);

    await db.featureFlag.upsert({
      where: { key: 'hosted_ai' },
      create: { key: 'hosted_ai', enabled: false },
      update: { enabled: false },
    });
    try {
      expect(
        await code(
          withTenant(db, orgId, (tx) =>
            credits.reserve(tx, orgId, { purpose: 'conversation', refId: 'z' }),
          ),
        ),
      ).toBe('provider_unavailable');
    } finally {
      await db.featureFlag.update({ where: { key: 'hosted_ai' }, data: { enabled: true } });
    }
  });

  it('grants Free its one-time setup credit and stops at the plan’s hard cap', async () => {
    const terms = new CreditsService(db, {
      clock: () => now,
      maxConcurrentJobs: 10,
      setupCredits: true,
      aiTerms: { FREE: { ...FREE_WITH_AI, setupCredits: 30, hardSpendCap: 60 } },
    });
    const orgId = await studio();
    const reserve = (refId: string) =>
      withTenant(db, orgId, (tx) => terms.reserve(tx, orgId, { purpose: 'cli_chat', refId }));
    const settle = (refId: string) =>
      withTenant(db, orgId, (tx) =>
        terms.settle(tx, orgId, { purpose: 'cli_chat', refId, usage: opus(100_000, 0) }),
      );

    await reserve('a');
    expect((await balance(orgId)).PROMO).toBe(30);
    // $0.40 of Opus input ×1.5 = 60 credits measured. Whatever a charges and b holds within the
    // cap, a third job cannot start past it.
    await settle('a');
    await reserve('b').catch(() => undefined);
    expect(await code(reserve('c'))).toBe('plan_limit_reached');
    // The setup credit came once, however many jobs started.
    const grants = await withTenant(db, orgId, (tx) =>
      tx.creditBucket.count({ where: { orgId, source: 'setup' } }),
    );
    expect(grants).toBe(1);
  });

  it('never charges past the hard cap when a job costs more than its hold', async () => {
    const capped = new CreditsService(db, {
      clock: () => now,
      maxConcurrentJobs: 10,
      aiTerms: { FREE: { ...FREE_WITH_AI, hardSpendCap: 60 } },
    });
    const orgId = await studio();
    await withTenant(db, orgId, (tx) =>
      capped.reserve(tx, orgId, { purpose: 'cli_chat', refId: 'big' }),
    );
    // $0.80 of Opus input ×1.5 = 120 credits, against a 30-credit hold and a 60-credit cap.
    const settled = await withTenant(db, orgId, (tx) =>
      capped.settle(tx, orgId, { purpose: 'cli_chat', refId: 'big', usage: opus(200_000, 0) }),
    );
    expect(settled.credits).toBe(60);
    const usage = await withTenant(db, orgId, (tx) =>
      tx.aiUsageEvent.findFirstOrThrow({ where: { orgId, refId: 'big' } }),
    );
    expect(usage).toMatchObject({ credits: 60, shortfall: 60 });
  });

  it('keeps the ledger append-only for the application role', async () => {
    const orgId = await studio();
    await balance(orgId);
    const outcome = await code(
      withTenant(db, orgId, (tx) => tx.creditLedgerEntry.deleteMany({ where: { orgId } })),
    );
    expect(outcome).toMatch(/permission denied/i);
  });
});
