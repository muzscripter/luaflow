import { randomBytes } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import { AppError } from '@luaflow/contracts';
import { withPlatformAdmin, withTenant, type BillingPlan, type DatabaseClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { PROMO_CREDIT_VALIDITY_DAYS } from './catalog.js';
import { INVITE_ONLY_FLAG, randomCode } from './access.js';
import { hashBetaCode } from './billing.service.js';
import { addMonths, type CreditsService } from './credits.js';
import type { StripePort } from './stripe.js';

const DAY_MS = 86_400_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I

export interface PlatformAdmin {
  userId: string;
  email: string;
}

export interface AdminOptions {
  /** Lower-cased allowlist from PLATFORM_ADMIN_EMAILS. */
  admins: readonly string[];
  /** Null when payments are not set up; subscription and refund tools then say so. */
  stripe?: StripePort | null;
  /** Base URL of the web app, for invite links. */
  appUrl?: string;
  clock?: () => Date;
}

/**
 * The ShipLua team's internal tools. Reads are platform-wide but never include private AI
 * conversations, scripts or studio documents. Every change needs a reason, is audited, and
 * refuses to act on another platform admin.
 */
export class PlatformAdminService {
  private readonly clock: () => Date;
  private readonly admins: ReadonlySet<string>;
  private readonly stripe: StripePort | null;
  private readonly appUrl: string;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly credits: CreditsService,
    options: AdminOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.admins = new Set(options.admins.map((email) => email.toLowerCase()));
    this.stripe = options.stripe ?? null;
    this.appUrl = options.appUrl ?? '';
  }

  /**
   * Admin access needs an allow-listed, verified email and a session that passed two-step
   * sign-in. Anyone else gets "not found", so the area does not advertise itself.
   */
  async authorize(userId: string, sessionId: string): Promise<PlatformAdmin> {
    const hidden = new AppError('not_found', 'Not found.');
    if (this.admins.size === 0) throw hidden;
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user || !this.admins.has(user.email.toLowerCase())) throw hidden;
    if (!user.emailVerifiedAt || user.status !== 'ACTIVE') throw hidden;
    const session = await this.db.session.findUnique({ where: { id: sessionId } });
    if (!session?.mfaVerifiedAt) {
      throw new AppError('forbidden', 'Sign in with two-step verification to use admin tools.');
    }
    return { userId: user.id, email: user.email };
  }

  isAdminEmail(email: string): boolean {
    return this.admins.has(email.toLowerCase());
  }

  // ───────────────────────────── Overview ─────────────────────────────

  async overview() {
    const now = this.clock();
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
    const dayAgo = new Date(now.getTime() - DAY_MS);
    const [users, verified, disabled, newUsers, studios, newStudios, plans, frozen, events] =
      await Promise.all([
        this.db.user.count({ where: { deletedAt: null } }),
        this.db.user.count({ where: { deletedAt: null, emailVerifiedAt: { not: null } } }),
        this.db.user.count({ where: { status: 'DISABLED' } }),
        this.db.user.count({ where: { createdAt: { gte: weekAgo } } }),
        this.db.organization.count({ where: { deletedAt: null } }),
        this.db.organization.count({ where: { createdAt: { gte: weekAgo } } }),
        this.db.billingAccount.groupBy({ by: ['plan', 'status'], _count: { _all: true } }),
        this.db.billingAccount.count({ where: { frozenAt: { not: null } } }),
        this.db.stripeEvent.groupBy({
          by: ['status'],
          where: { status: { in: ['failed', 'needs_review'] } },
          _count: { _all: true },
        }),
      ]);
    const ai = await withPlatformAdmin(this.db, async (tx) => {
      const [week, day, failedRuns] = await Promise.all([
        tx.aiUsageEvent.aggregate({
          where: { createdAt: { gte: weekAgo } },
          _sum: { credits: true, costMicros: true, shortfall: true },
          _count: { _all: true },
        }),
        tx.aiUsageEvent.aggregate({
          where: { createdAt: { gte: dayAgo } },
          _sum: { credits: true, costMicros: true },
          _count: { _all: true },
        }),
        tx.agentRun.count({ where: { status: 'FAILED', createdAt: { gte: dayAgo } } }),
      ]);
      return { week, day, failedRuns };
    });
    const flag = await this.db.featureFlag.findUnique({ where: { key: 'hosted_ai' } });
    return {
      users: { total: users, verified, disabled, newThisWeek: newUsers },
      studios: {
        total: studios,
        newThisWeek: newStudios,
        frozen,
        byPlan: plans.map((row) => ({
          plan: row.plan,
          status: row.status,
          count: row._count._all,
        })),
      },
      ai: {
        hostedAiEnabled: flag?.enabled ?? true,
        jobsToday: ai.day._count._all,
        jobsThisWeek: ai.week._count._all,
        creditsThisWeek: ai.week._sum.credits ?? 0,
        providerCostUsdToday: Number(ai.day._sum.costMicros ?? 0n) / 1_000_000,
        providerCostUsdThisWeek: Number(ai.week._sum.costMicros ?? 0n) / 1_000_000,
        uncoveredCreditsThisWeek: ai.week._sum.shortfall ?? 0,
        failedAgentRunsToday: ai.failedRuns,
      },
      payments: {
        eventsNeedingAttention: events.reduce((sum, row) => sum + row._count._all, 0),
      },
    };
  }

  // ───────────────────────────── Users ─────────────────────────────

  async searchUsers(query: string) {
    const q = query.trim();
    const rows = await this.db.user.findMany({
      where: q
        ? {
            OR: [
              { email: { contains: q.toLowerCase() } },
              { displayName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {},
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { _count: { select: { memberships: true } } },
    });
    const factors = await this.db.totpFactor.findMany({
      where: { userId: { in: rows.map((row) => row.id) }, confirmedAt: { not: null } },
      select: { userId: true },
    });
    const withMfa = new Set(factors.map((factor) => factor.userId));
    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      status: row.status,
      emailVerified: row.emailVerifiedAt !== null,
      twoStep: withMfa.has(row.id),
      studios: row._count.memberships,
      createdAt: row.createdAt.toISOString(),
      deleted: row.deletedAt !== null,
      isAdmin: this.admins.has(row.email.toLowerCase()),
    }));
  }

  /** Suspends sign-in and ends every session. Nothing the user made is deleted. */
  async setUserSuspended(
    admin: PlatformAdmin,
    userId: string,
    suspended: boolean,
    reason: string,
    request: RequestMeta = {},
  ): Promise<void> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError('not_found', 'User not found.');
    if (user.id === admin.userId || this.admins.has(user.email.toLowerCase())) {
      throw new AppError('forbidden', 'Platform admins cannot be suspended from here.');
    }
    const now = this.clock();
    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { status: suspended ? 'DISABLED' : 'ACTIVE' },
      });
      if (suspended) {
        await tx.session.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'suspended' },
        });
      }
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: suspended ? 'admin.user_suspended' : 'admin.user_restored',
          targetType: 'user',
          targetId: userId,
          metadata: { reason: reason.slice(0, 200) },
          request,
        },
        tx,
      );
    });
  }

  // ───────────────────────────── Studios ─────────────────────────────

  async searchStudios(query: string) {
    const q = query.trim();
    const rows = await this.db.organization.findMany({
      where: q
        ? {
            OR: [
              { slug: { contains: q.toLowerCase() } },
              { name: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {},
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { billingAccount: true, _count: { select: { memberships: true } } },
    });
    const balances = await withPlatformAdmin(this.db, (tx) =>
      tx.creditBucket.groupBy({
        by: ['orgId'],
        where: {
          orgId: { in: rows.map((row) => row.id) },
          OR: [{ expiresAt: null }, { expiresAt: { gt: this.clock() } }],
        },
        _sum: { remaining: true },
      }),
    );
    const balanceOf = new Map(balances.map((row) => [row.orgId, row._sum.remaining ?? 0]));
    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      members: row._count.memberships,
      plan: row.billingAccount?.plan ?? 'FREE',
      status: row.billingAccount?.status ?? 'NONE',
      frozen: row.billingAccount?.frozenAt !== null && row.billingAccount?.frozenAt !== undefined,
      credits: balanceOf.get(row.id) ?? 0,
      createdAt: row.createdAt.toISOString(),
      deleted: row.deletedAt !== null,
    }));
  }

  /** Billing and usage for one studio. No conversations, scripts or task contents. */
  async studioDetail(orgId: string) {
    const org = await this.db.organization.findUnique({
      where: { id: orgId },
      include: {
        billingAccount: true,
        memberships: { include: { user: { select: { email: true, displayName: true } } } },
      },
    });
    if (!org) throw new AppError('not_found', 'Studio not found.');
    const { ledger, usage, comp } = await withPlatformAdmin(this.db, async (tx) => ({
      comp: await tx.compPlan.findUnique({ where: { orgId } }),
      ledger: await tx.creditLedgerEntry.findMany({
        where: { orgId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
      usage: await tx.aiUsageEvent.groupBy({
        by: ['purpose', 'model'],
        where: { orgId, createdAt: { gte: new Date(this.clock().getTime() - 30 * DAY_MS) } },
        _sum: { credits: true, costMicros: true },
        _count: { _all: true },
      }),
    }));
    const account = org.billingAccount;
    return {
      id: org.id,
      slug: org.slug,
      name: org.name,
      createdAt: org.createdAt.toISOString(),
      members: org.memberships.map((membership) => ({
        id: membership.id,
        userId: membership.userId,
        email: membership.user.email,
        displayName: membership.user.displayName,
        role: membership.role,
      })),
      billing: account
        ? {
            plan: account.plan,
            status: account.status,
            periodEnd: account.periodEnd.toISOString(),
            trialUsed: account.trialUsedAt !== null,
            frozen: account.frozenAt !== null,
            frozenReason: account.frozenReason,
            monthlySpendLimit: account.monthlySpendLimit,
            stripeCustomer: account.stripeCustomerId !== null,
            subscription: account.stripeSubscriptionId !== null,
            cancelAtPeriodEnd: account.cancelAtPeriodEnd,
            comp: comp
              ? { plan: comp.plan, until: comp.until.toISOString(), source: comp.source }
              : null,
          }
        : null,
      ledger: ledger.map((entry) => ({
        id: entry.id,
        kind: entry.kind,
        amount: entry.amount,
        balanceAfter: entry.balanceAfter,
        reason: entry.reason,
        createdAt: entry.createdAt.toISOString(),
      })),
      usage: usage.map((row) => ({
        purpose: row.purpose,
        model: row.model,
        jobs: row._count._all,
        credits: row._sum.credits ?? 0,
        providerCostUsd: Number(row._sum.costMicros ?? 0n) / 1_000_000,
      })),
    };
  }

  /** Promotional credits with a reason; the slug must be typed back as confirmation. */
  async grantCredits(
    admin: PlatformAdmin,
    orgId: string,
    input: { amount: number; reason: string; confirmSlug: string },
    request: RequestMeta = {},
  ): Promise<void> {
    const org = await this.requireStudio(orgId, input.confirmSlug);
    const now = this.clock();
    await withTenant(this.db, org.id, async (tx) => {
      await this.credits.lock(tx, org.id);
      await this.credits.grant(tx, org.id, {
        kind: 'PROMO',
        amount: input.amount,
        source: `admin:${uuidv7()}`,
        expiresAt: new Date(now.getTime() + PROMO_CREDIT_VALIDITY_DAYS * DAY_MS),
        reason: `From the ShipLua team: ${input.reason}`,
        actorUserId: admin.userId,
      });
      await this.audit.record(
        {
          orgId: org.id,
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.credits_granted',
          targetType: 'organization',
          targetId: org.id,
          metadata: { amount: input.amount, reason: input.reason.slice(0, 200) },
          request,
        },
        tx,
      );
    });
  }

  /**
   * Gives a studio a plan for some months without a subscription (or takes a given plan away).
   * Its included credits follow on the studio's next billing read.
   */
  async setCompPlan(
    admin: PlatformAdmin,
    orgId: string,
    input: {
      plan: Exclude<BillingPlan, 'FREE'> | null;
      months: number;
      reason: string;
      confirmSlug: string;
    },
    request: RequestMeta = {},
  ): Promise<void> {
    const org = await this.requireStudio(orgId, input.confirmSlug);
    const now = this.clock();
    await withTenant(this.db, org.id, async (tx) => {
      await this.credits.lock(tx, org.id);
      if (input.plan === null) {
        await tx.compPlan.deleteMany({ where: { orgId: org.id } });
      } else {
        const until = addMonths(now, input.months);
        await tx.compPlan.upsert({
          where: { orgId: org.id },
          create: { orgId: org.id, plan: input.plan, until, source: 'ShipLua team' },
          update: { plan: input.plan, until, source: 'ShipLua team' },
        });
      }
      await this.audit.record(
        {
          orgId: org.id,
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.comp_plan_changed',
          targetType: 'organization',
          targetId: org.id,
          metadata: { plan: input.plan, months: input.months, reason: input.reason.slice(0, 200) },
          request,
        },
        tx,
      );
      // Re-lock so the new allowance is granted in this same transaction.
      await this.credits.lock(tx, org.id);
    });
  }

  /** Pauses or resumes hosted AI for one studio. Its data is never touched. */
  async setStudioFrozen(
    admin: PlatformAdmin,
    orgId: string,
    input: { frozen: boolean; reason: string; confirmSlug: string },
    request: RequestMeta = {},
  ): Promise<void> {
    const org = await this.requireStudio(orgId, input.confirmSlug);
    await withTenant(this.db, org.id, async (tx) => {
      await this.credits.lock(tx, org.id);
      await tx.billingAccount.update({
        where: { orgId: org.id },
        data: input.frozen
          ? { frozenAt: this.clock(), frozenReason: input.reason.slice(0, 200) }
          : { frozenAt: null, frozenReason: null },
      });
      await this.audit.record(
        {
          orgId: org.id,
          actor: { type: 'USER', userId: admin.userId },
          action: input.frozen ? 'admin.studio_frozen' : 'admin.studio_unfrozen',
          targetType: 'organization',
          targetId: org.id,
          metadata: { reason: input.reason.slice(0, 200) },
          request,
        },
        tx,
      );
    });
  }

  // ───────────────────────────── AI operations ─────────────────────────────

  async aiOperations() {
    const weekAgo = new Date(this.clock().getTime() - 7 * DAY_MS);
    const { byModel, failed } = await withPlatformAdmin(this.db, async (tx) => ({
      byModel: await tx.aiUsageEvent.groupBy({
        by: ['model'],
        where: { createdAt: { gte: weekAgo } },
        _sum: { credits: true, costMicros: true, inputTokens: true, outputTokens: true },
        _count: { _all: true },
      }),
      failed: await tx.agentRun.findMany({
        where: { status: 'FAILED', createdAt: { gte: weekAgo } },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, orgId: true, model: true, errorMessage: true, createdAt: true },
      }),
    }));
    const orgs = await this.db.organization.findMany({
      where: { id: { in: [...new Set(failed.map((run) => run.orgId))] } },
      select: { id: true, slug: true },
    });
    const slugOf = new Map(orgs.map((org) => [org.id, org.slug]));
    const flag = await this.db.featureFlag.findUnique({ where: { key: 'hosted_ai' } });
    return {
      hostedAiEnabled: flag?.enabled ?? true,
      hostedAiNote: flag?.note ?? null,
      byModel: byModel
        .map((row) => ({
          model: row.model,
          jobs: row._count._all,
          inputTokens: row._sum.inputTokens ?? 0,
          outputTokens: row._sum.outputTokens ?? 0,
          credits: row._sum.credits ?? 0,
          providerCostUsd: Number(row._sum.costMicros ?? 0n) / 1_000_000,
        }))
        .sort((a, b) => b.providerCostUsd - a.providerCostUsd),
      failedRuns: failed.map((run) => ({
        id: run.id,
        studio: slugOf.get(run.orgId) ?? run.orgId,
        model: run.model,
        error: run.errorMessage,
        createdAt: run.createdAt.toISOString(),
      })),
    };
  }

  /** The emergency stop: new hosted AI jobs are refused everywhere while it is off. */
  async setHostedAi(
    admin: PlatformAdmin,
    enabled: boolean,
    reason: string,
    request: RequestMeta = {},
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.featureFlag.upsert({
        where: { key: 'hosted_ai' },
        create: {
          key: 'hosted_ai',
          enabled,
          note: reason.slice(0, 200),
          updatedById: admin.userId,
        },
        update: { enabled, note: reason.slice(0, 200), updatedById: admin.userId },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.flag_changed',
          targetType: 'feature_flag',
          targetId: 'hosted_ai',
          metadata: { enabled, reason: reason.slice(0, 200) },
          request,
        },
        tx,
      );
    });
  }

  async paymentEvents() {
    const rows = await this.db.stripeEvent.findMany({
      where: { status: { in: ['failed', 'needs_review'] } },
      orderBy: { receivedAt: 'desc' },
      take: 50,
    });
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      orgId: row.orgId,
      error: row.error,
      receivedAt: row.receivedAt.toISOString(),
    }));
  }

  // ───────────────────────────── Beta codes ─────────────────────────────

  async listBetaCodes() {
    const rows = await this.db.betaCode.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((row) => ({
      id: row.id,
      prefix: row.prefix,
      label: row.label,
      credits: row.credits,
      uses: row.uses,
      maxUses: row.maxUses,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      disabled: row.disabledAt !== null,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** Returns the code once; only its hash is stored. */
  async createBetaCode(
    admin: PlatformAdmin,
    input: { label: string; credits: number; maxUses: number; expiresInDays: number | null },
    request: RequestMeta = {},
  ): Promise<{ id: string; code: string }> {
    const bytes = randomBytes(12);
    const body = [...bytes].map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
    const code = `SL-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
    const id = uuidv7();
    const now = this.clock();
    await this.db.$transaction(async (tx) => {
      await tx.betaCode.create({
        data: {
          id,
          codeHash: hashBetaCode(code),
          prefix: code.slice(0, 7),
          label: input.label,
          credits: input.credits,
          maxUses: input.maxUses,
          expiresAt: input.expiresInDays
            ? new Date(now.getTime() + input.expiresInDays * DAY_MS)
            : null,
          createdById: admin.userId,
          createdAt: now,
        },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.beta_code_created',
          targetType: 'beta_code',
          targetId: id,
          metadata: { label: input.label, credits: input.credits, maxUses: input.maxUses },
          request,
        },
        tx,
      );
    });
    return { id, code };
  }

  async disableBetaCode(
    admin: PlatformAdmin,
    id: string,
    request: RequestMeta = {},
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const updated = await tx.betaCode.updateMany({
        where: { id, disabledAt: null },
        data: { disabledAt: this.clock() },
      });
      if (updated.count === 0) throw new AppError('not_found', 'Code not found or already off.');
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.beta_code_disabled',
          targetType: 'beta_code',
          targetId: id,
          request,
        },
        tx,
      );
    });
  }

  // ───────────────────────────── Studio members ─────────────────────────────

  /** Takes someone out of one studio. Their account and the studio's data are untouched. */
  async removeMember(
    admin: PlatformAdmin,
    orgId: string,
    membershipId: string,
    input: { reason: string; confirmSlug: string },
    request: RequestMeta = {},
  ): Promise<void> {
    const org = await this.requireStudio(orgId, input.confirmSlug);
    await this.db.$transaction(async (tx) => {
      // Lock the studio's owners so two removals cannot leave it with none.
      await tx.$queryRaw`SELECT id FROM memberships WHERE org_id = ${org.id}::uuid AND role = 'OWNER' FOR UPDATE`;
      const target = await tx.membership.findFirst({
        where: { id: membershipId, orgId: org.id },
        include: { user: { select: { email: true } } },
      });
      if (!target) throw new AppError('not_found', 'That person isn’t in this studio.');
      if (this.isAdminEmail(target.user.email)) {
        throw new AppError('forbidden', 'Platform admins can’t be removed from here.');
      }
      if (target.role === 'OWNER') {
        const owners = await tx.membership.count({ where: { orgId: org.id, role: 'OWNER' } });
        if (owners <= 1) {
          throw new AppError(
            'conflict',
            'This is the studio’s only owner. Suspend their account instead, or add another owner first.',
          );
        }
      }
      await tx.membership.delete({ where: { id: target.id } });
      await this.audit.record(
        {
          orgId: org.id,
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.member_removed',
          targetType: 'membership',
          targetId: target.id,
          metadata: {
            targetUserId: target.userId,
            role: target.role,
            reason: input.reason.slice(0, 200),
          },
          request,
        },
        tx,
      );
    });
  }

  // ───────────────────────────── Subscriptions and refunds ─────────────────────────────

  /**
   * Cancels a studio's subscription in Stripe. The studio's plan changes when Stripe's webhook
   * confirms it, never from this call alone; its data is never touched.
   */
  async cancelSubscription(
    admin: PlatformAdmin,
    orgId: string,
    input: { atPeriodEnd: boolean; reason: string; confirmSlug: string },
    request: RequestMeta = {},
  ): Promise<{ status: string; cancelAtPeriodEnd: boolean }> {
    const stripe = this.requireStripe();
    const org = await this.requireStudio(orgId, input.confirmSlug);
    const account = await this.db.billingAccount.findUnique({ where: { orgId: org.id } });
    if (!account?.stripeSubscriptionId) {
      throw new AppError('conflict', 'This studio has no subscription to cancel.');
    }
    const result = await stripe.cancelSubscription({
      subscription: account.stripeSubscriptionId,
      atPeriodEnd: input.atPeriodEnd,
      idempotencyKey: `admin-cancel-${account.stripeSubscriptionId}-${input.atPeriodEnd ? 'end' : 'now'}`,
    });
    await this.audit.record({
      orgId: org.id,
      actor: { type: 'USER', userId: admin.userId },
      action: 'admin.subscription_canceled',
      targetType: 'billing_account',
      targetId: org.id,
      metadata: { atPeriodEnd: input.atPeriodEnd, reason: input.reason.slice(0, 200) },
      request,
    });
    return result;
  }

  /** The studio's recent Stripe payments, read live from Stripe. */
  async studioPayments(orgId: string) {
    const stripe = this.requireStripe();
    const account = await this.db.billingAccount.findUnique({ where: { orgId } });
    if (!account?.stripeCustomerId) return [];
    const payments = await stripe.listPayments(account.stripeCustomerId);
    return payments
      .filter((payment) => payment.customer === account.stripeCustomerId)
      .map((payment) => ({
        id: payment.id,
        amount: payment.amount,
        refunded: payment.refunded,
        currency: payment.currency,
        status: payment.status,
        description: payment.description,
        createdAt: payment.created.toISOString(),
      }));
  }

  /**
   * Refunds a payment the studio made. Checks with Stripe that the payment belongs to this
   * studio and that the amount is still refundable. Credits bought with it are taken back when
   * Stripe's refund webhook arrives, the same way as a refund made in the Stripe dashboard.
   */
  async refundPayment(
    admin: PlatformAdmin,
    orgId: string,
    input: { paymentId: string; amountCents: number | null; reason: string; confirmSlug: string },
    request: RequestMeta = {},
  ): Promise<{ id: string; amount: number; status: string }> {
    const stripe = this.requireStripe();
    const org = await this.requireStudio(orgId, input.confirmSlug);
    const account = await this.db.billingAccount.findUnique({ where: { orgId: org.id } });
    if (!account?.stripeCustomerId) throw new AppError('not_found', 'Payment not found.');
    const payments = await stripe.listPayments(account.stripeCustomerId);
    const payment = payments.find(
      (candidate) =>
        candidate.id === input.paymentId && candidate.customer === account.stripeCustomerId,
    );
    if (!payment || payment.status !== 'succeeded') {
      throw new AppError('not_found', 'Payment not found, or it didn’t go through.');
    }
    const refundable = payment.amount - payment.refunded;
    const amount = input.amountCents ?? refundable;
    if (refundable <= 0 || amount <= 0 || amount > refundable) {
      throw new AppError(
        'validation_failed',
        `At most ${(refundable / 100).toFixed(2)} ${payment.currency.toUpperCase()} can be refunded.`,
        [{ path: 'amountCents', message: 'More than what is left to refund' }],
      );
    }
    const refund = await stripe.createRefund({
      paymentIntent: payment.id,
      amount: input.amountCents === null ? null : amount,
      orgId: org.id,
      // The same payment and amount already refunded can't be refunded twice by a double click.
      idempotencyKey: `admin-refund-${payment.id}-${payment.refunded}-${amount}`,
    });
    await this.audit.record({
      orgId: org.id,
      actor: { type: 'USER', userId: admin.userId },
      action: 'admin.payment_refunded',
      targetType: 'payment',
      targetId: payment.id,
      metadata: { amountCents: refund.amount, reason: input.reason.slice(0, 200) },
      request,
    });
    return refund;
  }

  // ───────────────────────────── Sign-up access ─────────────────────────────

  async access() {
    const [flag, invites, referrals] = await Promise.all([
      this.db.featureFlag.findUnique({ where: { key: INVITE_ONLY_FLAG } }),
      this.db.accessInvite.findMany({ orderBy: { createdAt: 'desc' }, take: 100 }),
      this.db.referral.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { code: { select: { code: true, disabledAt: true, id: true } } },
      }),
    ]);
    const userIds = [
      ...new Set(referrals.flatMap((row) => [row.referrerUserId, row.referredUserId])),
    ];
    const users = await this.db.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, email: true },
    });
    const emailOf = (id: string) =>
      users.find((user) => user.id === id)?.email ?? 'Deleted account';
    const now = this.clock();
    return {
      inviteOnly: flag?.enabled ?? false,
      invites: invites.map((invite) => ({
        id: invite.id,
        prefix: invite.prefix,
        label: invite.label,
        email: invite.email,
        uses: invite.uses,
        maxUses: invite.maxUses,
        expiresAt: invite.expiresAt?.toISOString() ?? null,
        active:
          invite.revokedAt === null &&
          invite.uses < invite.maxUses &&
          (invite.expiresAt === null || invite.expiresAt > now),
        revoked: invite.revokedAt !== null,
        createdAt: invite.createdAt.toISOString(),
      })),
      referrals: referrals.map((row) => ({
        id: row.id,
        code: row.code.code,
        codeId: row.code.id,
        codeDisabled: row.code.disabledAt !== null,
        referrer: emailOf(row.referrerUserId),
        referred: emailOf(row.referredUserId),
        status: String(row.status),
        payableAt: row.payableAt?.toISOString() ?? null,
        referrerCredits: row.referrerCredits,
        note: row.note,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async setInviteOnly(
    admin: PlatformAdmin,
    input: { enabled: boolean; reason: string },
    request: RequestMeta = {},
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await tx.featureFlag.upsert({
        where: { key: INVITE_ONLY_FLAG },
        create: {
          key: INVITE_ONLY_FLAG,
          enabled: input.enabled,
          note: input.reason.slice(0, 200),
          updatedById: admin.userId,
        },
        update: {
          enabled: input.enabled,
          note: input.reason.slice(0, 200),
          updatedById: admin.userId,
        },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: input.enabled ? 'admin.invite_only_on' : 'admin.invite_only_off',
          targetType: 'feature_flag',
          targetId: INVITE_ONLY_FLAG,
          metadata: { reason: input.reason.slice(0, 200) },
          request,
        },
        tx,
      );
    });
  }

  /** Returns the code and link once; only the code's hash is stored. */
  async createAccessInvite(
    admin: PlatformAdmin,
    input: { label: string; email: string | null; maxUses: number; expiresInDays: number | null },
    request: RequestMeta = {},
  ): Promise<{ id: string; code: string; link: string }> {
    const body = randomCode(8);
    const code = `INV-${body.slice(0, 4)}-${body.slice(4, 8)}`;
    const id = uuidv7();
    const now = this.clock();
    await this.db.$transaction(async (tx) => {
      await tx.accessInvite.create({
        data: {
          id,
          codeHash: hashBetaCode(code),
          prefix: code.slice(0, 8),
          label: input.label,
          email: input.email,
          maxUses: input.email ? 1 : input.maxUses,
          expiresAt: input.expiresInDays
            ? new Date(now.getTime() + input.expiresInDays * DAY_MS)
            : null,
          createdById: admin.userId,
          createdAt: now,
        },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.access_invite_created',
          targetType: 'access_invite',
          targetId: id,
          metadata: { label: input.label, forEmail: input.email !== null, maxUses: input.maxUses },
          request,
        },
        tx,
      );
    });
    return { id, code, link: `${this.appUrl}/signup?invite=${encodeURIComponent(code)}` };
  }

  async revokeAccessInvite(admin: PlatformAdmin, id: string, request: RequestMeta = {}) {
    await this.db.$transaction(async (tx) => {
      const updated = await tx.accessInvite.updateMany({
        where: { id, revokedAt: null },
        data: { revokedAt: this.clock() },
      });
      if (updated.count === 0) throw new AppError('not_found', 'Invite not found or already off.');
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.access_invite_revoked',
          targetType: 'access_invite',
          targetId: id,
          request,
        },
        tx,
      );
    });
  }

  /** Turns a member's referral code off or back on. Existing referrals are not affected. */
  async setReferralCodeDisabled(
    admin: PlatformAdmin,
    codeId: string,
    input: { disabled: boolean; reason: string },
    request: RequestMeta = {},
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const updated = await tx.referralCode.updateMany({
        where: { id: codeId },
        data: { disabledAt: input.disabled ? this.clock() : null },
      });
      if (updated.count === 0) throw new AppError('not_found', 'Referral code not found.');
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: input.disabled ? 'admin.referral_code_disabled' : 'admin.referral_code_enabled',
          targetType: 'referral_code',
          targetId: codeId,
          metadata: { reason: input.reason.slice(0, 200) },
          request,
        },
        tx,
      );
    });
  }

  /** Stops a referral from paying out. Rewards already paid are not taken back. */
  async rejectReferral(
    admin: PlatformAdmin,
    id: string,
    input: { reason: string },
    request: RequestMeta = {},
  ): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const updated = await tx.referral.updateMany({
        where: { id, status: { in: ['PENDING', 'QUALIFIED'] } },
        data: { status: 'REJECTED', note: input.reason.slice(0, 200) },
      });
      if (updated.count === 0) {
        throw new AppError('conflict', 'Only referrals that haven’t paid out can be rejected.');
      }
      await this.audit.record(
        {
          actor: { type: 'USER', userId: admin.userId },
          action: 'admin.referral_rejected',
          targetType: 'referral',
          targetId: id,
          metadata: { reason: input.reason.slice(0, 200) },
          request,
        },
        tx,
      );
    });
  }

  private requireStripe(): StripePort {
    if (!this.stripe) {
      throw new AppError('not_found', 'Payments are not set up on this server.');
    }
    return this.stripe;
  }

  /** Finds a live studio and makes the caller type its slug, so a click can't hit the wrong one. */
  async requireStudioSlug(orgId: string, confirmSlug: string) {
    return this.requireStudio(orgId, confirmSlug);
  }

  private async requireStudio(orgId: string, confirmSlug: string) {
    const org = await this.db.organization.findUnique({ where: { id: orgId } });
    if (!org || org.deletedAt) throw new AppError('not_found', 'Studio not found.');
    if (org.slug !== confirmSlug.trim()) {
      throw new AppError('validation_failed', 'Type the studio’s URL name exactly to confirm.', [
        { path: 'confirmSlug', message: 'Does not match this studio' },
      ]);
    }
    return org;
  }
}
