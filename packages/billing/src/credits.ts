import { AppError } from '@luaflow/contracts';
import {
  Prisma,
  withPlatformAdmin,
  withTenant,
  type BillingAccount,
  type BillingPlan,
  type CompPlan,
  type CreditBucket,
  type CreditBucketKind,
  type CreditEntryKind,
  type DatabaseClient,
  type TransactionClient,
} from '@luaflow/db';
import type { StaffAccess } from './staff.js';
import { uuidv7 } from '@luaflow/security';
import {
  DEFAULT_FREE_AUDIT_CREDITS,
  PAST_DUE_GRACE_DAYS,
  TRIAL_CREDITS,
  higherPlan,
} from './catalog.js';
import {
  HOLD_CREDITS,
  costMicros,
  creditsFor,
  type MeterPurpose,
  type MeteredUsage,
} from './pricing.js';
import {
  aiTermsFor,
  hostedAiAccess,
  type AiTermsOverrides,
  type CliAccess,
} from './ai-access.js';

/**
 * What AI services call around a hosted model job. Each method takes the caller's tenant
 * transaction, so a run and its credit hold are created or settled atomically.
 */
export interface AiMeter {
  /** Holds credits for a job. Throws AppError when the studio cannot start it. */
  reserve(tx: TransactionClient, orgId: string, input: ReserveInput): Promise<void>;
  /** Charges the measured cost and releases the rest. Safe to call twice. */
  settle(tx: TransactionClient, orgId: string, input: SettleInput): Promise<{ credits: number }>;
  /** Returns the whole hold, e.g. when a job failed before calling a model. */
  release(
    tx: TransactionClient,
    orgId: string,
    purpose: MeterPurpose,
    refId: string,
    reason: string,
  ): Promise<void>;
}

export interface ReserveInput {
  purpose: MeterPurpose;
  refId: string;
  actorUserId?: string | null;
}

export interface SettleInput {
  purpose: MeterPurpose;
  refId: string;
  usage: MeteredUsage;
  actorUserId?: string | null;
}

export interface CreditsOptions {
  clock?: () => Date;
  /** Credits charged per cent of provider list cost. */
  markup?: number;
  /** AI jobs one studio may run at once. */
  maxConcurrentJobs?: number;
  /** How long a hold lives before the sweeper returns it. */
  holdTtlMs?: number;
  /** Studios owned by the shipLua team are never held to credit limits (see StaffAccess). */
  staff?: StaffAccess;
  /** Free AI-review runs granted when a billing row is first created. */
  freeAuditAllowance?: number;
  /** Per-plan hosted-AI terms (AI_PLAN_TERMS): allowance, hard spend cap, setup credit. */
  aiTerms?: AiTermsOverrides;
  /** Grant Free studios their one-time setup credit on their first hosted-AI job. */
  setupCredits?: boolean;
}

interface Hold {
  bucketId: string;
  amount: number;
}

/** The fewest credits a studio needs to start any job; smaller balances cannot start one. */
export const MIN_START_CREDITS = 5;

const SPEND_ORDER: Record<CreditBucketKind, number> = { MONTHLY: 0, PROMO: 1, PURCHASED: 2 };

export function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

/** A billing row plus the studio's gifted plan, when lock() loaded one. */
export type BillingAccountView = BillingAccount & {
  comp?: Pick<CompPlan, 'plan' | 'until' | 'source'> | null;
};

/** The plan the studio pays for right now, after trials, grace periods and cancellations. */
export function paidPlan(account: BillingAccount, now: Date): BillingPlan {
  switch (account.status) {
    case 'ACTIVE':
    case 'TRIALING':
      return account.plan;
    case 'PAST_DUE': {
      const since = account.pastDueSince ?? now;
      const graceEnds = since.getTime() + PAST_DUE_GRACE_DAYS * 86_400_000;
      return now.getTime() < graceEnds ? account.plan : 'FREE';
    }
    default:
      return 'FREE';
  }
}

/** A gifted plan that has not run out yet. */
export function activeComp(account: BillingAccountView, now: Date) {
  return account.comp && account.comp.until > now ? account.comp : null;
}

/** The plan whose allowance and limits apply now: the paid plan or a live gift, whichever is higher. */
export function effectivePlan(account: BillingAccountView, now: Date): BillingPlan {
  const paid = paidPlan(account, now);
  const comp = activeComp(account, now);
  return comp ? higherPlan(paid, comp.plan) : paid;
}

export function monthlyAllowance(
  account: BillingAccountView,
  now: Date,
  overrides: AiTermsOverrides = {},
): number {
  if (account.status === 'TRIALING') return TRIAL_CREDITS;
  return aiTermsFor(effectivePlan(account, now), overrides).monthlyCredits;
}

/** Stripe-managed subscriptions roll their period on invoice.paid, not on the clock. */
function rollsOnClock(account: BillingAccount): boolean {
  return (
    !account.stripeSubscriptionId || account.status === 'CANCELED' || account.status === 'NONE'
  );
}

/** One included-credits grant per period and allowance (a trial and the plan after it differ). */
export const monthlySource = (account: BillingAccountView, now: Date) =>
  `monthly:${account.periodStart.toISOString()}:${account.status === 'TRIALING' ? 'TRIAL' : effectivePlan(account, now)}`;

export class CreditsService implements AiMeter {
  private readonly clock: () => Date;
  private readonly markup: number;
  private readonly maxConcurrentJobs: number;
  private readonly holdTtlMs: number;
  private readonly staff: StaffAccess | null;
  private readonly freeAuditAllowance: number;
  private readonly aiTerms: AiTermsOverrides;
  private readonly setupCredits: boolean;

  constructor(
    private readonly db: DatabaseClient,
    options: CreditsOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.markup = options.markup ?? 1.5;
    this.maxConcurrentJobs = options.maxConcurrentJobs ?? 3;
    this.holdTtlMs = options.holdTtlMs ?? 60 * 60_000;
    this.staff = options.staff ?? null;
    this.freeAuditAllowance = options.freeAuditAllowance ?? DEFAULT_FREE_AUDIT_CREDITS;
    this.aiTerms = options.aiTerms ?? {};
    this.setupCredits = options.setupCredits ?? false;
  }

  /** True for a studio owned by the shipLua team: no holds, no charges, usage still recorded. */
  async isStaffStudio(tx: TransactionClient, orgId: string): Promise<boolean> {
    return this.staff ? this.staff.isStaffStudio(tx, orgId) : false;
  }

  get creditMarkup(): number {
    return this.markup;
  }

  /**
   * Which hosted models a studio may use: its effective plan, and whether it is exempt from plan
   * gating (staff studios and beta testers keep every model). A plain read without the row lock;
   * a studio with no billing row yet is on Free. Database errors propagate so callers fail loudly.
   */
  async hostedModelAccess(
    tx: TransactionClient,
    orgId: string,
  ): Promise<{ plan: BillingPlan; unrestricted: boolean; hostedAi: boolean }> {
    const account = await tx.billingAccount.findUnique({ where: { orgId } });
    const plan = account
      ? effectivePlan(
          { ...account, comp: await tx.compPlan.findUnique({ where: { orgId } }) },
          this.clock(),
        )
      : 'FREE';
    const unrestricted =
      (await this.isStaffStudio(tx, orgId)) ||
      (await tx.betaRedemption.count({ where: { orgId } })) > 0;
    return { plan, unrestricted, hostedAi: aiTermsFor(plan, this.aiTerms).hostedAi };
  }

  /**
   * Whether shipLua-hosted AI may run for this studio (off on Individual unless beta or staff),
   * with the upgrade-or-own-key reason when not. A plain read, like hostedModelAccess.
   */
  async hostedAi(tx: TransactionClient, orgId: string): Promise<CliAccess> {
    const { plan, unrestricted } = await this.hostedModelAccess(tx, orgId);
    return hostedAiAccess({ plan, betaTester: unrestricted, staff: false }, this.aiTerms);
  }

  /** Throws plan_limit_reached with that reason when hosted AI is off for the studio. */
  async assertHostedAi(tx: TransactionClient, orgId: string): Promise<void> {
    const access = await this.hostedAi(tx, orgId);
    if (!access.allowed) {
      throw new AppError(
        'plan_limit_reached',
        access.reason ?? 'shipLua-hosted AI is not included in this plan.',
      );
    }
  }

  // ───────────────────────────── Account and period ─────────────────────────────

  /**
   * Locks the studio's billing row for the rest of the transaction, creating it on first use,
   * and brings its allowance window and expired grants up to date. Every credit change starts here.
   */
  async lock(tx: TransactionClient, orgId: string): Promise<BillingAccountView> {
    const now = this.clock();
    const freeGrant = Math.max(0, this.freeAuditAllowance);
    await tx.billingAccount.createMany({
      data: [
        {
          orgId,
          periodStart: now,
          periodEnd: addMonths(now, 1),
          freeAuditCreditsRemaining: freeGrant,
          freeAuditCreditsGranted: freeGrant,
        },
      ],
      skipDuplicates: true,
    });
    await tx.$queryRaw`SELECT org_id FROM billing_accounts WHERE org_id = ${orgId}::uuid FOR UPDATE`;
    let account = await tx.billingAccount.findUniqueOrThrow({ where: { orgId } });

    if (rollsOnClock(account) && now >= account.periodEnd) {
      let start = account.periodStart;
      let end = account.periodEnd;
      let steps = 0;
      while (now >= end && steps < 120) {
        start = end;
        end = addMonths(account.periodStart, ++steps + 1);
      }
      account = await tx.billingAccount.update({
        where: { orgId },
        data: { periodStart: start, periodEnd: end },
      });
    }
    await this.expireBuckets(tx, orgId, now);
    const view: BillingAccountView = {
      ...account,
      comp: await tx.compPlan.findUnique({ where: { orgId } }),
    };
    if (rollsOnClock(account) || account.status === 'TRIALING') {
      await this.grantMonthly(tx, view, now);
    }
    await this.grantSignupCredits(tx, orgId, now);
    return view;
  }

  private async grantSignupCredits(tx: TransactionClient, orgId: string, now: Date): Promise<void> {
    const owners = await tx.membership.findMany({
      where: { orgId, role: 'OWNER' },
      select: { userId: true },
    });
    const pending = await tx.accessInviteUse.findMany({
      where: {
        OR: [
          { targetOrgId: orgId },
          { targetOrgId: null, userId: { in: owners.map((o) => o.userId) } },
        ],
        credits: { gt: 0 },
        creditsOrgId: null,
      },
    });
    for (const use of pending) {
      const claimed = await tx.accessInviteUse.updateMany({
        where: { id: use.id, creditsOrgId: null },
        data: { creditsOrgId: orgId },
      });
      if (claimed.count !== 1) continue;
      await this.grant(tx, orgId, {
        kind: 'PROMO',
        amount: use.credits,
        source: `signup-invite:${use.id}`,
        expiresAt: new Date(now.getTime() + 90 * 86400000),
        reason: 'Credits included with signup invite',
        actorUserId: use.userId,
      });
    }
  }

  /** Grants this period's included credits once; the source key makes retries a no-op. */
  async grantMonthly(tx: TransactionClient, account: BillingAccountView, now: Date): Promise<void> {
    const amount = monthlyAllowance(account, now, this.aiTerms);
    if (amount <= 0) return;
    const source = monthlySource(account, now);
    const existing = await tx.creditBucket.findUnique({
      where: { orgId_source: { orgId: account.orgId, source } },
    });
    if (existing) return;
    // A new allowance replaces whatever is left of the previous one (e.g. Free → trial → plan);
    // upgrade top-ups for this same period stay.
    const stale = await tx.creditBucket.findMany({
      where: {
        orgId: account.orgId,
        kind: 'MONTHLY',
        remaining: { gt: 0 },
        NOT: { source: { contains: account.periodStart.toISOString() } },
      },
    });
    const replaced = await tx.creditBucket.findMany({
      where: {
        orgId: account.orgId,
        kind: 'MONTHLY',
        remaining: { gt: 0 },
        source: { startsWith: `monthly:${account.periodStart.toISOString()}:` },
      },
    });
    for (const bucket of [...stale, ...replaced]) {
      await tx.creditBucket.update({ where: { id: bucket.id }, data: { remaining: 0 } });
      await this.entry(tx, account.orgId, {
        kind: 'EXPIRE',
        amount: -bucket.remaining,
        bucketId: bucket.id,
        reason: 'Included credits replaced by the new allowance',
      });
    }
    await this.grant(tx, account.orgId, {
      kind: 'MONTHLY',
      amount,
      source,
      expiresAt: account.periodEnd,
      reason: `Included credits for the period starting ${account.periodStart.toISOString().slice(0, 10)}`,
    });
  }

  private async expireBuckets(tx: TransactionClient, orgId: string, now: Date): Promise<void> {
    const expired = await tx.creditBucket.findMany({
      where: { orgId, remaining: { gt: 0 }, expiresAt: { lte: now } },
    });
    for (const bucket of expired) {
      await tx.creditBucket.update({ where: { id: bucket.id }, data: { remaining: 0 } });
      await this.entry(tx, orgId, {
        kind: 'EXPIRE',
        amount: -bucket.remaining,
        bucketId: bucket.id,
        reason:
          bucket.kind === 'MONTHLY'
            ? 'Included credits reset at the end of the period'
            : `${bucket.kind === 'PROMO' ? 'Promotional' : 'Purchased'} credits expired`,
      });
    }
  }

  async available(tx: TransactionClient, orgId: string): Promise<number> {
    const now = this.clock();
    const sum = await tx.creditBucket.aggregate({
      where: { orgId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      _sum: { remaining: true },
    });
    return sum._sum.remaining ?? 0;
  }

  private async entry(
    tx: TransactionClient,
    orgId: string,
    input: {
      kind: CreditEntryKind;
      amount: number;
      reason: string;
      bucketId?: string | null;
      reservationId?: string | null;
      actorUserId?: string | null;
    },
  ): Promise<void> {
    await tx.creditLedgerEntry.create({
      data: {
        id: uuidv7(),
        orgId,
        kind: input.kind,
        amount: input.amount,
        balanceAfter: await this.available(tx, orgId),
        bucketId: input.bucketId ?? null,
        reservationId: input.reservationId ?? null,
        reason: input.reason.slice(0, 200),
        actorUserId: input.actorUserId ?? null,
        createdAt: this.clock(),
      },
    });
  }

  // ───────────────────────────── Grants and revocations ─────────────────────────────

  /**
   * Adds a bucket of credits. Idempotent per (studio, source): a repeated webhook or rollover
   * returns the existing bucket and writes nothing. Call inside lock().
   */
  async grant(
    tx: TransactionClient,
    orgId: string,
    input: {
      kind: CreditBucketKind;
      amount: number;
      source: string;
      reason: string;
      expiresAt?: Date | null;
      paymentRef?: string | null;
      actorUserId?: string | null;
    },
  ): Promise<{ bucket: CreditBucket; created: boolean }> {
    const existing = await tx.creditBucket.findUnique({
      where: { orgId_source: { orgId, source: input.source } },
    });
    if (existing) return { bucket: existing, created: false };
    const bucket = await tx.creditBucket.create({
      data: {
        id: uuidv7(),
        orgId,
        kind: input.kind,
        granted: input.amount,
        remaining: input.amount,
        source: input.source,
        expiresAt: input.expiresAt ?? null,
        paymentRef: input.paymentRef ?? null,
        createdAt: this.clock(),
      },
    });
    await this.entry(tx, orgId, {
      kind: 'GRANT',
      amount: input.amount,
      bucketId: bucket.id,
      reason: input.reason,
      actorUserId: input.actorUserId ?? null,
    });
    return { bucket, created: true };
  }

  /** Removes what is left of a purchase after a refund or dispute. Spent credits stay spent. */
  async revokePayment(
    tx: TransactionClient,
    orgId: string,
    paymentRef: string,
    reason: string,
  ): Promise<{ revoked: number; alreadySpent: number }> {
    const buckets = await tx.creditBucket.findMany({ where: { orgId, paymentRef } });
    let revoked = 0;
    let alreadySpent = 0;
    for (const bucket of buckets) {
      alreadySpent += bucket.granted - bucket.remaining;
      if (bucket.remaining === 0) continue;
      await tx.creditBucket.update({ where: { id: bucket.id }, data: { remaining: 0 } });
      revoked += bucket.remaining;
      await this.entry(tx, orgId, {
        kind: 'REVOKE',
        amount: -bucket.remaining,
        bucketId: bucket.id,
        reason,
      });
    }
    return { revoked, alreadySpent };
  }

  /** Drops whatever is left of the plan's included credits. Promo and purchased credits stay. */
  async clearMonthly(
    tx: TransactionClient,
    orgId: string,
    reason: string,
    actorUserId: string | null,
  ): Promise<number> {
    const buckets = await tx.creditBucket.findMany({
      where: { orgId, kind: 'MONTHLY', remaining: { gt: 0 } },
    });
    let cleared = 0;
    for (const bucket of buckets) {
      const amount = bucket.remaining;
      await tx.creditBucket.update({ where: { id: bucket.id }, data: { remaining: 0 } });
      cleared += amount;
      await this.entry(tx, orgId, {
        kind: 'REVOKE',
        amount: -amount,
        bucketId: bucket.id,
        reason,
        actorUserId,
      });
    }
    return cleared;
  }

  // ───────────────────────────── Metering ─────────────────────────────

  async reserve(tx: TransactionClient, orgId: string, input: ReserveInput): Promise<void> {
    const flag = await tx.featureFlag.findUnique({ where: { key: 'hosted_ai' } });
    if (flag && !flag.enabled) {
      throw new AppError(
        'provider_unavailable',
        'Hosted AI is paused across shipLua right now. Tasks, releases and connected AI tools still work.',
      );
    }
    const account = await this.lock(tx, orgId);
    const now = this.clock();
    if (account.frozenAt) {
      throw new AppError(
        'forbidden',
        'AI usage is on hold for this studio. Reply to any shipLua email or use the contact page to sort it out.',
      );
    }
    const existing = await tx.creditReservation.findUnique({
      where: { orgId_purpose_refId: { orgId, purpose: input.purpose, refId: input.refId } },
    });
    if (existing) return;
    if (await this.isStaffStudio(tx, orgId)) return;
    // Every hosted job starts here, so this is the one gate for Individual's "no hosted AI".
    await this.assertHostedAi(tx, orgId);

    const running = await tx.creditReservation.count({
      where: { orgId, status: 'HELD', expiresAt: { gt: now } },
    });
    if (running >= this.maxConcurrentJobs) {
      throw new AppError(
        'rate_limited',
        `This studio already has ${running} AI jobs running. Try again when one finishes.`,
      );
    }

    const terms = aiTermsFor(effectivePlan(account, now), this.aiTerms);
    if (this.setupCredits && terms.setupCredits > 0 && effectivePlan(account, now) === 'FREE') {
      // Once per studio: the source key makes later jobs a no-op.
      await this.grant(tx, orgId, {
        kind: 'PROMO',
        amount: terms.setupCredits,
        source: 'setup',
        reason: 'One-time setup credit',
        actorUserId: input.actorUserId ?? null,
      });
    }
    const balance = await this.available(tx, orgId);
    if (balance < MIN_START_CREDITS) {
      throw new AppError(
        'plan_limit_reached',
        `This studio is out of AI credits (${balance} left). Included credits reset on ${account.periodEnd.toISOString().slice(0, 10)}; owners can buy more on the Billing page.`,
      );
    }
    let hold = Math.min(HOLD_CREDITS[input.purpose], balance);
    const caps = [
      { limit: account.monthlySpendLimit, hard: false },
      { limit: terms.hardSpendCap, hard: true },
    ];
    let committed: number | null = null;
    for (const cap of caps) {
      if (cap.limit === null) continue;
      committed ??=
        (await this.spentThisPeriod(tx, orgId, account.periodStart)) +
        (await this.heldCredits(tx, orgId));
      const room = cap.limit - committed;
      if (room < MIN_START_CREDITS) {
        throw new AppError(
          'plan_limit_reached',
          cap.hard
            ? `This studio reached the hard monthly AI cap of ${cap.limit} credits for its plan. It resets on ${account.periodEnd.toISOString().slice(0, 10)}.`
            : `This studio reached its monthly AI spending limit of ${cap.limit} credits. An owner can raise it on the Billing page.`,
        );
      }
      hold = Math.min(hold, room);
    }

    const holds = await this.take(tx, orgId, hold);
    const reservation = await tx.creditReservation.create({
      data: {
        id: uuidv7(),
        orgId,
        purpose: input.purpose,
        refId: input.refId,
        held: hold,
        holds: holds as unknown as Prisma.InputJsonValue,
        actorUserId: input.actorUserId ?? null,
        expiresAt: new Date(now.getTime() + this.holdTtlMs),
        createdAt: now,
      },
    });
    await this.entry(tx, orgId, {
      kind: 'RESERVE',
      amount: -hold,
      reservationId: reservation.id,
      reason: `Held for ${input.purpose.replace('_', ' ')} ${input.refId.slice(0, 8)}`,
      actorUserId: input.actorUserId ?? null,
    });
  }

  /** Takes credits from spendable buckets in spending order. Caller checked the balance. */
  private async take(tx: TransactionClient, orgId: string, amount: number): Promise<Hold[]> {
    const now = this.clock();
    const buckets = (
      await tx.creditBucket.findMany({
        where: {
          orgId,
          remaining: { gt: 0 },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      })
    ).sort(
      (a, b) =>
        SPEND_ORDER[a.kind] - SPEND_ORDER[b.kind] ||
        (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity) ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );
    const holds: Hold[] = [];
    let left = amount;
    for (const bucket of buckets) {
      if (left === 0) break;
      const part = Math.min(left, bucket.remaining);
      // Conditional decrement: the CHECK constraint and this guard both refuse to go below zero.
      const updated = await tx.creditBucket.updateMany({
        where: { id: bucket.id, remaining: { gte: part } },
        data: { remaining: { decrement: part } },
      });
      if (updated.count !== 1) throw new Error('credit bucket changed under the studio lock');
      holds.push({ bucketId: bucket.id, amount: part });
      left -= part;
    }
    if (left > 0) throw new Error('not enough credits for the hold');
    return holds;
  }

  /** Gives credits back to the buckets they came from, newest hold first. */
  private async giveBack(tx: TransactionClient, holds: Hold[], amount: number): Promise<void> {
    let left = amount;
    for (const hold of [...holds].reverse()) {
      if (left === 0) break;
      const part = Math.min(left, hold.amount);
      await tx.creditBucket.update({
        where: { id: hold.bucketId },
        data: { remaining: { increment: part } },
      });
      left -= part;
    }
  }

  async settle(
    tx: TransactionClient,
    orgId: string,
    input: SettleInput,
  ): Promise<{ credits: number }> {
    const account = await this.lock(tx, orgId);
    const reservation = await tx.creditReservation.findUnique({
      where: { orgId_purpose_refId: { orgId, purpose: input.purpose, refId: input.refId } },
    });
    const micros = costMicros(input.usage);
    const credits = creditsFor(micros, this.markup);
    if (reservation && reservation.status !== 'HELD') return { credits: reservation.spent };

    if (!reservation && (await this.isStaffStudio(tx, orgId))) {
      // Recorded for cost tracking, never charged.
      await tx.aiUsageEvent.create({
        data: {
          id: uuidv7(),
          orgId,
          reservationId: null,
          purpose: input.purpose,
          refId: input.refId,
          provider: input.usage.provider,
          model: input.usage.model.slice(0, 64),
          inputTokens: input.usage.inputTokens,
          outputTokens: input.usage.outputTokens,
          cacheReadTokens: input.usage.cacheReadTokens ?? 0,
          costMicros: BigInt(micros),
          credits: 0,
          shortfall: 0,
          actorUserId: input.actorUserId ?? null,
          createdAt: this.clock(),
        },
      });
      return { credits: 0 };
    }
    const held = reservation?.held ?? 0;
    const fromHold = Math.min(credits, held);
    let extra = credits - fromHold;
    if (reservation) {
      const holds = reservation.holds as unknown as Hold[];
      const unused = held - fromHold;
      if (unused > 0) await this.giveBack(tx, holds, unused);
      await tx.creditReservation.update({
        where: { id: reservation.id },
        data: { status: 'SETTLED', spent: fromHold, settledAt: this.clock() },
      });
      if (unused > 0) {
        await this.entry(tx, orgId, {
          kind: 'RELEASE',
          amount: unused,
          reservationId: reservation.id,
          reason: `Unused hold returned; the job cost ${credits} credits`,
        });
      }
    }
    // A job that cost more than its hold takes the difference if the studio has it and the
    // owner's limit and the plan's hard cap leave room; anything beyond is recorded as shortfall
    // and never charged.
    let shortfall = 0;
    if (extra > 0) {
      const balance = await this.available(tx, orgId);
      const terms = aiTermsFor(effectivePlan(account, this.clock()), this.aiTerms);
      const limits = [account.monthlySpendLimit, terms.hardSpendCap].filter(
        (limit): limit is number => limit !== null,
      );
      let room = Infinity;
      if (limits.length > 0) {
        const committed =
          (await this.spentThisPeriod(tx, orgId, account.periodStart)) +
          (await this.heldCredits(tx, orgId)) +
          fromHold;
        room = Math.max(0, Math.min(...limits) - committed);
      }
      const taken = Math.min(extra, balance, room);
      if (taken > 0) {
        await this.take(tx, orgId, taken);
        await this.entry(tx, orgId, {
          kind: 'SPEND',
          amount: -taken,
          reservationId: reservation?.id ?? null,
          reason: `Job cost ${credits} credits, more than the ${held} held`,
        });
      }
      shortfall = extra - taken;
      extra = taken;
    }
    await tx.aiUsageEvent.create({
      data: {
        id: uuidv7(),
        orgId,
        reservationId: reservation?.id ?? null,
        purpose: input.purpose,
        refId: input.refId,
        provider: input.usage.provider,
        model: input.usage.model.slice(0, 64),
        inputTokens: input.usage.inputTokens,
        outputTokens: input.usage.outputTokens,
        cacheReadTokens: input.usage.cacheReadTokens ?? 0,
        costMicros: BigInt(micros),
        credits: fromHold + extra,
        shortfall,
        actorUserId: input.actorUserId ?? reservation?.actorUserId ?? null,
        createdAt: this.clock(),
      },
    });
    return { credits: fromHold + extra };
  }

  async release(
    tx: TransactionClient,
    orgId: string,
    purpose: MeterPurpose,
    refId: string,
    reason: string,
  ): Promise<void> {
    await this.lock(tx, orgId);
    const reservation = await tx.creditReservation.findUnique({
      where: { orgId_purpose_refId: { orgId, purpose, refId } },
    });
    if (!reservation || reservation.status !== 'HELD') return;
    await this.giveBack(tx, reservation.holds as unknown as Hold[], reservation.held);
    await tx.creditReservation.update({
      where: { id: reservation.id },
      data: { status: 'RELEASED', settledAt: this.clock() },
    });
    await this.entry(tx, orgId, {
      kind: 'RELEASE',
      amount: reservation.held,
      reservationId: reservation.id,
      reason,
    });
  }

  /** Returns holds whose job never settled (worker crash, lost job). Run by the worker. */
  async sweepExpiredHolds(): Promise<number> {
    const now = this.clock();
    const stale = await withPlatformAdmin(this.db, (tx) =>
      tx.creditReservation.findMany({
        where: { status: 'HELD', expiresAt: { lte: now } },
        select: { orgId: true, purpose: true, refId: true },
        take: 500,
      }),
    );
    for (const row of stale) {
      await withTenant(this.db, row.orgId, (tx) =>
        this.release(
          tx,
          row.orgId,
          row.purpose as MeterPurpose,
          row.refId,
          'Hold expired before the job finished',
        ),
      );
    }
    return stale.length;
  }

  // ───────────────────────────── Reads ─────────────────────────────

  async spentThisPeriod(tx: TransactionClient, orgId: string, since: Date): Promise<number> {
    const sum = await tx.aiUsageEvent.aggregate({
      where: { orgId, createdAt: { gte: since } },
      _sum: { credits: true },
    });
    return sum._sum.credits ?? 0;
  }

  async heldCredits(tx: TransactionClient, orgId: string): Promise<number> {
    const sum = await tx.creditReservation.aggregate({
      where: { orgId, status: 'HELD' },
      _sum: { held: true },
    });
    return sum._sum.held ?? 0;
  }

  async balances(
    tx: TransactionClient,
    orgId: string,
  ): Promise<Record<CreditBucketKind, number> & { total: number }> {
    const now = this.clock();
    const rows = await tx.creditBucket.groupBy({
      by: ['kind'],
      where: { orgId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      _sum: { remaining: true },
    });
    const result = { MONTHLY: 0, PROMO: 0, PURCHASED: 0, total: 0 };
    for (const row of rows) {
      result[row.kind] = row._sum.remaining ?? 0;
      result.total += row._sum.remaining ?? 0;
    }
    return result;
  }
}
