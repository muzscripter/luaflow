import type { AiTermsOverrides } from './ai-access.js';
import { createHash } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  CREDIT_PACKS,
  hasHostedAi,
  START_NOW_CONSENT_VERSION,
  type BillingCatalogDto,
  type BillingOverviewDto,
  type CheckoutRequest,
  type CreditPackId,
  type GiftCheckoutRequest,
  type GiftCodeDto,
  type PaymentMethodsDto,
  type RedeemResultDto,
  type LedgerEntryDto,
  type MeterPurposeDto,
  type UsageSummaryDto,
} from '@luaflow/contracts';
import {
  isUniqueViolation,
  withTenant,
  type BillingAccount,
  type BillingPlan,
  type DatabaseClient,
  type Organization,
  type SubscriptionStatus,
  type TransactionClient,
} from '@luaflow/db';
import type { Action, AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import {
  DEFAULT_FREE_AUDIT_CREDITS,
  GIFT_PLAN_MONTHS,
  PAST_DUE_GRACE_DAYS,
  PLAN_RANK,
  PLANS,
  PROMO_CREDIT_VALIDITY_DAYS,
  PURCHASED_CREDIT_VALIDITY_DAYS,
  TOP_UP_PACKS,
  TRIAL_CREDITS,
  TRIAL_DAYS,
  planById,
  type PlanLimits,
} from './catalog.js';
import { notIncluded, planKeyLimits } from './plan-cards.js';
import {
  activeComp,
  addMonths,
  effectivePlan,
  type BillingAccountView,
  type CreditsService,
} from './credits.js';
import { entitlementsForPlan } from './entitlements.js';
import { normalizeCode } from './access.js';
import { giftDto, isGiftCode, newGiftCode, quoteGift } from './gifts.js';
import { HOLD_CREDITS, PURPOSE_LABEL } from './pricing.js';
import { buildPublicCatalog, type PublicCatalogPurchasable } from './public-catalog.js';
import type { StaffAccess } from './staff.js';
import type { NoticePoster } from './notices.js';
import { verifyStripeWebhook, type StripeEvent, type StripePort } from './stripe.js';

const DAY_MS = 86_400_000;

/** The caller's verified membership (structurally the orgs package's MembershipContext). */
export interface BillingMemberContext {
  readonly org: Organization;
  readonly membership: { userId: string; role: string };
}

export interface BillingAuthorizer {
  assertAllowed(
    ctx: BillingMemberContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

export type PriceIds = Partial<Record<Exclude<BillingPlan, 'FREE'> | CreditPackId, string>>;

export interface BillingServiceOptions {
  stripe: StripePort | null;
  webhookSecret: string | null;
  prices: PriceIds;
  /** Base URL of the web app, for checkout return links. */
  appUrl: string;
  metering: boolean;
  /** Full access for studios the shipLua team owns (see StaffAccess). */
  staff?: StaffAccess | null;
  /** Emails studio owners about billing events; off unless the owner enables billing emails. */
  notify?: ((notice: BillingNotice) => Promise<void>) | null;
  /**
   * Emails the buyer a lasting copy of the "start now" request after a completed plan or
   * credits checkout. Runs even when BILLING_EMAILS is off: it is the consumer-law record.
   */
  confirmPurchase?: ((confirmation: PurchaseConfirmation) => Promise<void>) | null;
  /** Runs in the webhook transaction after a studio's real (non-zero) payment, e.g. referrals. */
  onPaid?: ((tx: TransactionClient, orgId: string, now: Date) => Promise<void>) | null;
  /** Tells the studio's owners and admins about a gift or grant, in the same transaction. */
  notices?: NoticePoster | null;
  clock?: () => Date;
  /** Overrides catalog FREE freeAuditCredits (env FREE_AUDIT_ALLOWANCE). */
  freeAuditAllowance?: number;
  /** Limited demo experience is available on this server (separate from Early Access). */
  /** Per-plan hosted-AI terms (AI_PLAN_TERMS), shown on the pricing page. */
  aiTerms?: AiTermsOverrides;
  demoEnabled?: boolean;
  /** How long startDemo() lasts when demo is enabled. */
  demoDurationDays?: number;
}

export type BillingNotice =
  | { kind: 'payment_failed'; orgId: string; graceEndsAt: Date }
  | { kind: 'trial_ending'; orgId: string; plan: BillingPlan; endsAt: Date }
  | { kind: 'subscription_ended'; orgId: string }
  | { kind: 'ai_paused'; orgId: string };

/** What the buyer asked for at checkout, repeated by email after Stripe confirms it. */
export interface PurchaseConfirmation {
  orgId: string;
  /** The member who started the checkout, from its audit row; null sends to the owners. */
  buyerUserId: string | null;
  kind: 'plan' | 'credits';
  /** Plan id or credit pack id. */
  item: string;
  /** "the Pro plan" or "1,000 credits", for the email. */
  label: string;
  /** Charged today, in USD; 0 when a free trial started. */
  amountUsd: number;
  trial: boolean;
  consentVersion: string;
  purchasedAt: Date;
}

/** Normalizes a typed beta code (case, spaces, dashes) and hashes it; codes are stored hashed. */
export function hashBetaCode(code: string): string {
  const normalized = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return createHash('sha256').update(normalized).digest('hex');
}

/**
 * Plans, balances, checkout and the Stripe webhook. Credits only ever change from a verified
 * webhook, an admin grant with a reason, a beta code, or the metering in CreditsService —
 * never from a browser redirect.
 */
export class BillingService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: BillingAuthorizer,
    private readonly credits: CreditsService,
    private readonly options: BillingServiceOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  get paymentsEnabled(): boolean {
    return this.options.stripe !== null;
  }

  // ───────────────────────────── Reading ─────────────────────────────

  /**
   * Whether this studio's plan includes shipLua-hosted AI (or it is staff/beta). Purchased credit
   * left from a downgrade doesn't count: it stays spendable but doesn't reopen sales.
   */
  private async runsHostedAi(tx: TransactionClient, orgId: string): Promise<boolean> {
    return hasHostedAi(await this.credits.planModelAccess(tx, orgId));
  }

  async overview(ctx: BillingMemberContext): Promise<BillingOverviewDto> {
    await this.authorizer.assertAllowed(ctx, 'billing.read');
    const orgId = ctx.org.id;
    const now = this.clock();
    const { account, balances, held, spent, staff, hostedAi } = await withTenant(
      this.db,
      orgId,
      async (tx) => {
        const locked = await this.credits.lock(tx, orgId);
        return {
          staff: await this.credits.isStaffStudio(tx, orgId),
          hostedAi: await this.runsHostedAi(tx, orgId),
          account: locked,
          balances: await this.credits.balances(tx, orgId),
          held: await this.credits.heldCredits(tx, orgId),
          spent: await this.credits.spentThisPeriod(tx, orgId, locked.periodStart),
        };
      },
    );
    const stripe = this.options.stripe;
    const prices = this.options.prices;
    return {
      plan: account.plan,
      effectivePlan: effectivePlan(account, now),
      status: account.status,
      periodStart: account.periodStart.toISOString(),
      periodEnd: account.periodEnd.toISOString(),
      cancelAtPeriodEnd: account.cancelAtPeriodEnd,
      trialEndsAt: account.trialEndsAt?.toISOString() ?? null,
      trialAvailable: account.trialUsedAt === null && !hasLiveSubscription(account),
      pastDueSince: account.pastDueSince?.toISOString() ?? null,
      graceEndsAt: account.pastDueSince
        ? new Date(account.pastDueSince.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS).toISOString()
        : null,
      frozen: account.frozenAt !== null,
      balances: {
        monthly: balances.MONTHLY,
        promo: balances.PROMO,
        purchased: balances.PURCHASED,
        held,
        total: balances.total,
      },
      spentThisPeriod: spent,
      monthlySpendLimit: account.monthlySpendLimit,
      payments: {
        enabled: stripe !== null,
        mode: stripe?.mode ?? null,
        portal: stripe !== null && account.stripeCustomerId !== null,
      },
      plans: PLANS.map((plan) => {
        const freeAuditAllowance = this.options.freeAuditAllowance ?? DEFAULT_FREE_AUDIT_CREDITS;
        const resolved = entitlementsForPlan(plan.id, {
          freeAuditAllowance:
            plan.id === 'FREE' ? freeAuditAllowance : plan.limits.freeAuditCredits,
        });
        return {
          id: plan.id,
          name: plan.name,
          priceUsdMonthly: plan.priceUsdMonthly,
          monthlyCredits: plan.monthlyCredits,
          summary: plan.summary,
          highlights: [...plan.highlights],
          keyLimits: planKeyLimits(plan.id, this.options.aiTerms),
          notIncluded: notIncluded(plan.id, this.options.aiTerms),
          limits: { ...resolved.limits },
          purchasable: plan.id !== 'FREE' && stripe !== null && Boolean(prices[plan.id]),
        };
      }),
      packs: TOP_UP_PACKS.filter((pack): pack is typeof pack & { id: CreditPackId } =>
        (CREDIT_PACKS as readonly string[]).includes(pack.id),
      ).map((pack) => ({
        id: pack.id,
        credits: pack.credits,
        priceUsd: pack.priceUsd,
        // Credits only run shipLua-hosted AI, which Individual doesn't include.
        purchasable: hostedAi && stripe !== null && Boolean(prices[pack.id]),
      })),
      holdEstimates: { ...HOLD_CREDITS },
      terms: {
        purchasedValidityDays: PURCHASED_CREDIT_VALIDITY_DAYS,
        promoValidityDays: PROMO_CREDIT_VALIDITY_DAYS,
        trialDays: TRIAL_DAYS,
        trialCredits: TRIAL_CREDITS,
      },
      canManage: ctx.membership.role === 'OWNER',
      metering: this.options.metering,
      nextPayment: nextPayment(account),
      comp: (() => {
        const comp = activeComp(account, now);
        return comp
          ? { plan: comp.plan, until: comp.until.toISOString(), source: comp.source }
          : null;
      })(),
      gifts: { enabled: stripe !== null, months: [...GIFT_PLAN_MONTHS] },
      staffAccess: staff,
      freeAudit: {
        remaining: account.freeAuditCreditsRemaining,
        granted: account.freeAuditCreditsGranted,
      },
      demo: account.demoUntil !== null && account.demoUntil > now,
    };
  }

  /** Public plan catalog for pricing and unlock screens — no studio secrets. */
  catalog(): BillingCatalogDto {
    const stripe = this.options.stripe;
    const prices = this.options.prices;
    const purchasable: PublicCatalogPurchasable = {};
    if (stripe !== null) {
      for (const plan of PLANS) {
        if (plan.id !== 'FREE' && prices[plan.id]) purchasable[plan.id] = true;
      }
      for (const pack of TOP_UP_PACKS) {
        if (
          (CREDIT_PACKS as readonly string[]).includes(pack.id) &&
          prices[pack.id as CreditPackId]
        ) {
          purchasable[pack.id as CreditPackId] = true;
        }
      }
    }
    return buildPublicCatalog({
      purchasable,
      freeAuditAllowance: this.options.freeAuditAllowance,
      demoEnabled: this.options.demoEnabled,
      ...(this.options.aiTerms ? { aiTerms: this.options.aiTerms } : {}),
    });
  }

  /**
   * Starts the limited demo overlay on this studio. Does not replace Early Access / invite-only.
   * Tight Market and AI caps come from entitlementsForPlan(..., { demo: true }).
   */
  async startDemo(
    ctx: BillingMemberContext,
    request: RequestMeta = {},
  ): Promise<{ demoUntil: string }> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage');
    if (!this.options.demoEnabled) {
      throw new AppError(
        'provider_unavailable',
        'The limited demo is not available on this server.',
      );
    }
    const days = this.options.demoDurationDays ?? 7;
    const now = this.clock();
    const demoUntil = new Date(now.getTime() + days * DAY_MS);
    await withTenant(this.db, ctx.org.id, async (tx) => {
      await this.credits.lock(tx, ctx.org.id);
      await tx.billingAccount.update({
        where: { orgId: ctx.org.id },
        data: { demoUntil },
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'billing.demo_started',
          targetType: 'organization',
          targetId: ctx.org.id,
          metadata: { demoUntil: demoUntil.toISOString(), days },
          request,
        },
        tx,
      );
    });
    return { demoUntil: demoUntil.toISOString() };
  }

  /**
   * The highest plan across the studios a person belongs to, for limits on things that are not
   * tied to one studio (Market). Reads only; never creates billing rows.
   */
  async limitsForUser(userId: string): Promise<{ plan: BillingPlan; limits: PlanLimits }> {
    const now = this.clock();
    const freeAuditAllowance = this.options.freeAuditAllowance ?? DEFAULT_FREE_AUDIT_CREDITS;
    if (await this.options.staff?.isStaffUser(userId)) {
      return entitlementsForPlan('STUDIO_PRO');
    }
    const memberships = await this.db.membership.findMany({
      where: { userId },
      select: { orgId: true },
      take: 50,
    });
    let best: BillingPlan = 'FREE';
    let demo = false;
    for (const { orgId } of memberships) {
      const row = await withTenant(this.db, orgId, async (tx) => {
        const account = await tx.billingAccount.findUnique({ where: { orgId } });
        if (!account) return { plan: 'FREE' as const, demo: false };
        const comp = await tx.compPlan.findUnique({ where: { orgId } });
        return {
          plan: effectivePlan({ ...account, comp }, now),
          demo: account.demoUntil !== null && account.demoUntil > now,
        };
      });
      if (PLAN_RANK[row.plan] > PLAN_RANK[best]) best = row.plan;
      if (row.demo) demo = true;
    }
    return entitlementsForPlan(best, {
      demo,
      freeAuditAllowance:
        best === 'FREE' ? freeAuditAllowance : planById(best).limits.freeAuditCredits,
    });
  }

  /** The owner's saved cards, from Stripe. Never stored here. */
  async paymentMethods(ctx: BillingMemberContext): Promise<PaymentMethodsDto> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage');
    const stripe = this.options.stripe;
    if (!stripe) return { available: false, cards: [] };
    const account = await this.db.billingAccount.findUnique({ where: { orgId: ctx.org.id } });
    if (!account?.stripeCustomerId) return { available: true, cards: [] };
    try {
      const cards = await stripe.listCards(account.stripeCustomerId);
      return {
        available: true,
        cards: cards.map(({ brand, last4, expMonth, expYear, isDefault }) => ({
          brand,
          last4,
          expMonth,
          expYear,
          isDefault,
        })),
      };
    } catch {
      return { available: false, cards: [] };
    }
  }

  // ───────────────────────────── Gifts ─────────────────────────────

  async gifts(ctx: BillingMemberContext): Promise<GiftCodeDto[]> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage');
    const rows = await this.db.giftCode.findMany({
      where: { buyerOrgId: ctx.org.id, status: { not: 'PENDING' } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map(giftDto);
  }

  /** Starts a Stripe checkout for a gift. The code becomes usable only after the paid webhook. */
  async giftCheckout(
    ctx: BillingMemberContext,
    input: GiftCheckoutRequest,
    ownerEmail: string,
    request: RequestMeta = {},
  ): Promise<{ url: string }> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage', {}, request);
    const stripe = this.requireStripe();
    const orgId = ctx.org.id;
    const quote = quoteGift(input);
    if (!quote || quote.amountCents <= 0) {
      throw new AppError('conflict', 'That gift is not on sale.');
    }
    const account = await withTenant(this.db, orgId, (tx) => this.credits.lock(tx, orgId));
    if (account.frozenAt) {
      throw new AppError(
        'forbidden',
        'Billing is on hold for this studio. Contact shipLua support.',
      );
    }
    const since = new Date(this.clock().getTime() - DAY_MS);
    const pending = await this.db.giftCode.count({
      where: { buyerOrgId: orgId, status: 'PENDING', createdAt: { gte: since } },
    });
    if (pending >= 20) {
      throw new AppError('rate_limited', 'Too many unfinished gift checkouts today. Try tomorrow.');
    }
    const gift = await this.db.giftCode.create({
      data: {
        id: uuidv7(),
        code: newGiftCode(),
        kind: quote.kind,
        plan: quote.plan,
        months: quote.months,
        credits: quote.credits,
        amountCents: quote.amountCents,
        buyerOrgId: orgId,
        buyerUserId: ctx.membership.userId,
        message: input.message ? input.message : null,
      },
    });
    const customer = await this.ensureCustomer(ctx, account, ownerEmail);
    const base = `${this.options.appUrl}/app/${ctx.org.slug}/billing`;
    const session = await stripe.createCheckoutSession({
      mode: 'payment',
      customer,
      price: { amountCents: quote.amountCents, name: quote.label },
      orgId,
      item: `gift:${gift.id}`,
      successUrl: `${base}?gift=returned#gifts`,
      cancelUrl: `${base}?checkout=canceled#gifts`,
      idempotencyKey: `gift-${gift.id}`,
    });
    await this.audit.record({
      orgId,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'billing.gift_checkout_started',
      targetType: 'gift_code',
      targetId: gift.id,
      metadata: { kind: quote.kind, plan: quote.plan, months: quote.months, mode: stripe.mode },
      request,
    });
    return { url: session.url };
  }

  async usage(ctx: BillingMemberContext, days = 30): Promise<UsageSummaryDto> {
    await this.authorizer.assertAllowed(ctx, 'billing.read');
    const orgId = ctx.org.id;
    const since = new Date(this.clock().getTime() - days * DAY_MS);
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.aiUsageEvent.findMany({
        where: { orgId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
    );
    const byPurpose = new Map<MeterPurposeDto, { credits: number; jobs: number }>();
    const byDay = new Map<string, number>();
    for (const row of rows) {
      const purpose = row.purpose as MeterPurposeDto;
      const entry = byPurpose.get(purpose) ?? { credits: 0, jobs: 0 };
      entry.credits += row.credits;
      entry.jobs += 1;
      byPurpose.set(purpose, entry);
      const day = row.createdAt.toISOString().slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + row.credits);
    }
    return {
      events: rows.slice(0, 100).map((row) => ({
        id: row.id,
        purpose: row.purpose as MeterPurposeDto,
        label: PURPOSE_LABEL[row.purpose as MeterPurposeDto] ?? row.purpose,
        model: row.model,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        credits: row.credits,
        createdAt: row.createdAt.toISOString(),
      })),
      byPurpose: [...byPurpose.entries()]
        .map(([purpose, value]) => ({ purpose, label: PURPOSE_LABEL[purpose], ...value }))
        .sort((a, b) => b.credits - a.credits),
      byDay: [...byDay.entries()]
        .map(([day, credits]) => ({ day, credits }))
        .sort((a, b) => a.day.localeCompare(b.day)),
    };
  }

  async ledger(ctx: BillingMemberContext): Promise<LedgerEntryDto[]> {
    await this.authorizer.assertAllowed(ctx, 'billing.read');
    const orgId = ctx.org.id;
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.creditLedgerEntry.findMany({
        where: { orgId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
      }),
    );
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      amount: row.amount,
      balanceAfter: row.balanceAfter,
      reason: row.reason,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  // ───────────────────────────── Owner actions ─────────────────────────────

  async setSpendLimit(
    ctx: BillingMemberContext,
    limit: number | null,
    request: RequestMeta = {},
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const before = await this.credits.lock(tx, orgId);
      await tx.billingAccount.update({ where: { orgId }, data: { monthlySpendLimit: limit } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'billing.spend_limit_changed',
          targetType: 'billing_account',
          targetId: orgId,
          metadata: { from: before.monthlySpendLimit, to: limit },
          request,
        },
        tx,
      );
    });
  }

  async checkout(
    ctx: BillingMemberContext,
    input: CheckoutRequest,
    ownerEmail: string,
    request: RequestMeta = {},
  ): Promise<{ url: string }> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage', {}, request);
    const stripe = this.requireStripe();
    const orgId = ctx.org.id;
    const item = input.kind === 'plan' ? input.plan : input.pack;
    const price = this.options.prices[item];
    if (!price) {
      throw new AppError('conflict', 'That option is not on sale yet.');
    }
    const { account, hostedAi } = await withTenant(this.db, orgId, async (tx) => ({
      account: await this.credits.lock(tx, orgId),
      hostedAi: await this.runsHostedAi(tx, orgId),
    }));
    if (input.kind === 'credits' && !hostedAi) {
      throw new AppError(
        'plan_limit_reached',
        'Credit packs run shipLua AI, which this plan doesn’t include. Upgrade first, or use your own AI key.',
      );
    }
    if (input.kind === 'plan' && hasLiveSubscription(account)) {
      throw new AppError(
        'conflict',
        'This studio already has a subscription. Change plans from "Manage payment".',
      );
    }
    if (account.frozenAt) {
      throw new AppError(
        'forbidden',
        'Billing is on hold for this studio. Contact shipLua support.',
      );
    }
    const customer = await this.ensureCustomer(ctx, account, ownerEmail);
    const base = `${this.options.appUrl}/app/${ctx.org.slug}/billing`;
    const session = await stripe.createCheckoutSession({
      mode: input.kind === 'plan' ? 'subscription' : 'payment',
      customer,
      price,
      orgId,
      item,
      // The return page only says "confirming"; credits arrive with the verified webhook.
      successUrl: `${base}?checkout=returned`,
      cancelUrl: `${base}?checkout=canceled`,
      ...(input.kind === 'plan' && account.trialUsedAt === null ? { trialDays: TRIAL_DAYS } : {}),
      startNowConsent: START_NOW_CONSENT_VERSION,
      idempotencyKey: `checkout-${uuidv7()}`,
    });
    // The append-only audit row is the record of the buyer's "start now" request.
    await this.audit.record({
      orgId,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'billing.checkout_started',
      targetType: 'billing_account',
      targetId: orgId,
      metadata: {
        item,
        mode: stripe.mode,
        checkoutSessionId: session.id,
        startNowConsent: START_NOW_CONSENT_VERSION,
      },
      request,
    });
    return { url: session.url };
  }

  async portal(ctx: BillingMemberContext, request: RequestMeta = {}): Promise<{ url: string }> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage', {}, request);
    const stripe = this.requireStripe();
    const account = await this.db.billingAccount.findUnique({ where: { orgId: ctx.org.id } });
    if (!account?.stripeCustomerId) {
      throw new AppError('conflict', 'There is nothing to manage yet: no payment has been made.');
    }
    const session = await stripe.createPortalSession({
      customer: account.stripeCustomerId,
      returnUrl: `${this.options.appUrl}/app/${ctx.org.slug}/billing`,
    });
    await this.audit.record({
      orgId: ctx.org.id,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'billing.portal_opened',
      targetType: 'billing_account',
      targetId: ctx.org.id,
      request,
    });
    return session;
  }

  /** One beta code per studio, ever. Codes are compared by hash; wrong codes say the same thing. */
  async redeemCode(
    ctx: BillingMemberContext,
    code: string,
    request: RequestMeta = {},
  ): Promise<RedeemResultDto> {
    await this.authorizer.assertAllowed(ctx, 'billing.manage', {}, request);
    if (isGiftCode(code)) return this.redeemGift(ctx, normalizeCode(code), request);
    const orgId = ctx.org.id;
    const now = this.clock();
    const invalid = new AppError('not_found', 'That code is not valid or has been used up.');
    const found = await this.db.betaCode.findUnique({ where: { codeHash: hashBetaCode(code) } });
    if (!found || found.disabledAt || (found.expiresAt && found.expiresAt <= now)) {
      throw invalid;
    }
    const expiresAt = new Date(now.getTime() + PROMO_CREDIT_VALIDITY_DAYS * DAY_MS);
    try {
      await withTenant(this.db, orgId, async (tx) => {
        await this.credits.lock(tx, orgId);
        const claimed = await tx.betaCode.updateMany({
          where: { id: found.id, disabledAt: null, uses: { lt: found.maxUses } },
          data: { uses: { increment: 1 } },
        });
        if (claimed.count === 0) throw invalid;
        await tx.betaRedemption.create({
          data: {
            id: uuidv7(),
            codeId: found.id,
            orgId,
            userId: ctx.membership.userId,
            createdAt: now,
          },
        });
        await this.credits.grant(tx, orgId, {
          kind: 'PROMO',
          amount: found.credits,
          source: `beta:${found.id}`,
          expiresAt,
          reason: `Beta code ${found.prefix}…`,
          actorUserId: ctx.membership.userId,
        });
        await this.audit.record(
          {
            orgId,
            actor: { type: 'USER', userId: ctx.membership.userId },
            action: 'billing.beta_code_redeemed',
            targetType: 'beta_code',
            targetId: found.id,
            metadata: { credits: found.credits },
            request,
          },
          tx,
        );
        await this.options.notices?.(
          tx,
          { orgId },
          {
            kind: 'GIFT',
            title: `${found.credits} credits added`,
            body: `A beta code added ${found.credits} credits to ${ctx.org.name}. They expire on ${expiresAt.toISOString().slice(0, 10)}.`,
          },
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('conflict', 'This studio has already used a beta code.');
      }
      throw error;
    }
    return { kind: 'credits', credits: found.credits, expiresAt: expiresAt.toISOString() };
  }

  /** A paid gift, redeemed once by whichever studio types the code first. */
  private async redeemGift(
    ctx: BillingMemberContext,
    code: string,
    request: RequestMeta,
  ): Promise<RedeemResultDto> {
    const orgId = ctx.org.id;
    const now = this.clock();
    const invalid = new AppError('not_found', 'That code is not valid or has been used up.');
    const gift = await this.db.giftCode.findUnique({
      where: { code },
      include: { buyerOrg: { select: { name: true } } },
    });
    if (!gift || gift.status !== 'PAID') throw invalid;
    const source = `Gift from ${gift.buyerOrg.name}`.slice(0, 120);
    return withTenant(this.db, orgId, async (tx) => {
      const account = await this.credits.lock(tx, orgId);
      let result: RedeemResultDto;
      if (gift.kind === 'PLAN' && gift.plan && gift.months) {
        if (hasLiveSubscription(account)) {
          throw new AppError(
            'conflict',
            'This studio already pays for a plan. Redeem the gift in another studio, or after the subscription ends.',
          );
        }
        const current = activeComp(account, now);
        if (current && current.plan !== gift.plan) {
          throw new AppError(
            'conflict',
            `This studio already has a gifted ${planById(current.plan).name} plan until ${current.until.toISOString().slice(0, 10)}.`,
          );
        }
        // A second gift of the same plan adds its months on top.
        const until = addMonths(current ? current.until : now, gift.months);
        await this.claimGift(tx, gift.id, ctx, now, invalid);
        await tx.compPlan.upsert({
          where: { orgId },
          create: { orgId, plan: gift.plan, until, source },
          update: { plan: gift.plan, until, source },
        });
        // Locking again grants the new plan's included credits for this period.
        await this.credits.lock(tx, orgId);
        result = { kind: 'plan', plan: gift.plan, until: until.toISOString() };
      } else if (gift.kind === 'CREDITS' && gift.credits) {
        // Credits only run shipLua AI. Refuse before claiming, so the code stays redeemable
        // after an upgrade or in another studio.
        if (!(await this.runsHostedAi(tx, orgId))) {
          throw new AppError(
            'plan_limit_reached',
            'Gifted credits run shipLua AI, which this plan doesn’t include. Upgrade first, or redeem the code in a studio on Pro or up. The code stays unused.',
          );
        }
        await this.claimGift(tx, gift.id, ctx, now, invalid);
        const expiresAt = new Date(now.getTime() + PURCHASED_CREDIT_VALIDITY_DAYS * DAY_MS);
        await this.credits.grant(tx, orgId, {
          kind: 'PURCHASED',
          amount: gift.credits,
          source: `gift:${gift.id}`,
          expiresAt,
          reason: source,
          actorUserId: ctx.membership.userId,
        });
        result = { kind: 'credits', credits: gift.credits, expiresAt: expiresAt.toISOString() };
      } else {
        throw invalid;
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'billing.gift_redeemed',
          targetType: 'gift_code',
          targetId: gift.id,
          metadata: {
            kind: gift.kind,
            plan: gift.plan,
            months: gift.months,
            credits: gift.credits,
          },
          request,
        },
        tx,
      );
      await this.options.notices?.(
        tx,
        { orgId },
        result.kind === 'plan'
          ? {
              kind: 'GIFT',
              title: `Gift: ${planById(result.plan).name}`,
              body: `${source} upgraded ${ctx.org.name} to ${planById(result.plan).name} until ${result.until.slice(0, 10)}.`,
            }
          : {
              kind: 'GIFT',
              title: `Gift: ${result.credits} credits`,
              body: `${source} added ${result.credits} credits to ${ctx.org.name}. They expire on ${result.expiresAt.slice(0, 10)}.`,
            },
      );
      return result;
    });
  }

  private async claimGift(
    tx: TransactionClient,
    id: string,
    ctx: BillingMemberContext,
    now: Date,
    invalid: AppError,
  ): Promise<void> {
    const claimed = await tx.giftCode.updateMany({
      where: { id, status: 'PAID' },
      data: {
        status: 'REDEEMED',
        redeemedOrgId: ctx.org.id,
        redeemedByUserId: ctx.membership.userId,
        redeemedAt: now,
      },
    });
    if (claimed.count === 0) throw invalid;
  }

  // ───────────────────────────── Stripe webhook ─────────────────────────────

  /**
   * Verifies and applies one Stripe event. Each event is applied once: the stripe_events row
   * is marked processed in the same transaction as the credit change it caused.
   */
  async handleWebhook(rawBody: string, signature: string | undefined): Promise<{ status: string }> {
    const stripe = this.options.stripe;
    const secret = this.options.webhookSecret;
    if (!stripe || !secret) {
      throw new AppError('not_found', 'Payments are not set up on this server.');
    }
    const event = verifyStripeWebhook(rawBody, signature, secret, this.clock());
    if (event.livemode !== (stripe.mode === 'live')) {
      // A test event on a live server (or the reverse) is never applied.
      return { status: 'ignored' };
    }
    const seen = await this.db.stripeEvent.findUnique({ where: { id: event.id } });
    if (seen && (seen.status === 'processed' || seen.status === 'ignored')) {
      return { status: 'duplicate' };
    }
    if (!seen) {
      await this.db.stripeEvent.createMany({
        data: [{ id: event.id, type: event.type.slice(0, 64), status: 'processing' }],
        skipDuplicates: true,
      });
    }
    const object = event.data.object;
    const customer = stringField(object, 'customer');
    const account = customer
      ? await this.db.billingAccount.findUnique({ where: { stripeCustomerId: customer } })
      : null;
    if (!account) {
      await this.markEvent(this.db, event.id, 'ignored', null, 'No studio has this customer.');
      return { status: 'ignored' };
    }
    try {
      const status = await withTenant(this.db, account.orgId, async (tx) => {
        // Serialize with other events and jobs for this studio.
        const locked = await this.credits.lock(tx, account.orgId);
        const applied = await this.apply(tx, locked, event);
        await this.markEvent(tx, event.id, applied, account.orgId, null);
        return applied;
      });
      if (status === 'processed') {
        await this.sendNotice(account, event);
        await this.sendPurchaseConfirmation(account, event);
      }
      return { status };
    } catch (error) {
      const message = error instanceof AppError ? error.message : 'Processing failed';
      await this.markEvent(this.db, event.id, 'failed', account.orgId, message);
      throw error;
    }
  }

  private async apply(
    tx: TransactionClient,
    account: BillingAccount,
    event: StripeEvent,
  ): Promise<'processed' | 'ignored' | 'needs_review'> {
    const object = event.data.object;
    const orgId = account.orgId;
    const now = this.clock();
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        if (object.mode === 'subscription') {
          const subscription = stringField(object, 'subscription');
          if (subscription && !account.stripeSubscriptionId) {
            await tx.billingAccount.update({
              where: { orgId },
              data: { stripeSubscriptionId: subscription },
            });
          }
          return 'processed';
        }
        if (object.payment_status !== 'paid') return 'ignored';
        const item = stringField(metadataOf(object), 'item');
        if (item?.startsWith('gift:')) {
          return this.applyGiftPaid(tx, orgId, item.slice(5), object, now);
        }
        const pack = TOP_UP_PACKS.find((candidate) => candidate.id === item);
        if (!pack) return 'needs_review';
        // Only grant what was actually paid for, at the listed price.
        if (object.currency !== 'usd' || object.amount_total !== pack.priceUsd * 100) {
          return 'needs_review';
        }
        const paymentRef = stringField(object, 'payment_intent');
        const { created } = await this.credits.grant(tx, orgId, {
          kind: 'PURCHASED',
          amount: pack.credits,
          source: `stripe:${String(object.id)}`,
          paymentRef,
          expiresAt: new Date(now.getTime() + PURCHASED_CREDIT_VALIDITY_DAYS * DAY_MS),
          reason: `Bought ${pack.credits.toLocaleString('en-US')} credits`,
        });
        if (created) {
          await this.options.onPaid?.(tx, orgId, now);
          await this.audit.record(
            {
              orgId,
              actor: { type: 'SYSTEM' },
              action: 'billing.credits_purchased',
              targetType: 'billing_account',
              targetId: orgId,
              metadata: { credits: pack.credits, pack: pack.id },
            },
            tx,
          );
        }
        return 'processed';
      }

      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const subscriptionId = String(object.id);
        if (account.stripeSubscriptionId && account.stripeSubscriptionId !== subscriptionId) {
          // An older subscription's late event must not overwrite the current one.
          if (event.type === 'customer.subscription.deleted') return 'ignored';
        }
        const plan = this.planForSubscription(object) ?? account.plan;
        const status =
          event.type === 'customer.subscription.deleted'
            ? 'CANCELED'
            : mapSubscriptionStatus(String(object.status));
        const period = subscriptionPeriod(object);
        const trialEnd = numberField(object, 'trial_end');
        const data = {
          plan: status === 'CANCELED' ? ('FREE' as const) : plan,
          status,
          stripeSubscriptionId: subscriptionId,
          cancelAtPeriodEnd: object.cancel_at_period_end === true,
          trialEndsAt: trialEnd ? new Date(trialEnd * 1000) : null,
          trialUsedAt: account.trialUsedAt ?? (status === 'TRIALING' ? now : null),
          pastDueSince:
            status === 'PAST_DUE'
              ? (account.pastDueSince ?? now)
              : status === 'ACTIVE'
                ? null
                : account.pastDueSince,
          // Trials start their own window; paid periods move on invoice.paid.
          ...(status === 'TRIALING' && period
            ? { periodStart: period.start, periodEnd: period.end }
            : {}),
        };
        const updated = await tx.billingAccount.update({ where: { orgId }, data });
        if (status === 'TRIALING') {
          await this.credits.grantMonthly(tx, updated, now);
        }
        // An upgrade during an active period adds the difference in included credits now.
        if (
          account.status === 'ACTIVE' &&
          status === 'ACTIVE' &&
          planById(plan).monthlyCredits > planById(account.plan).monthlyCredits
        ) {
          await this.credits.grant(tx, orgId, {
            kind: 'MONTHLY',
            amount: planById(plan).monthlyCredits - planById(account.plan).monthlyCredits,
            source: `upgrade:${subscriptionId}:${updated.periodStart.toISOString()}:${plan}`,
            expiresAt: updated.periodEnd,
            reason: `Upgraded to ${planById(plan).name}`,
          });
        }
        if (account.plan !== data.plan || account.status !== status) {
          await this.audit.record(
            {
              orgId,
              actor: { type: 'SYSTEM' },
              action: 'billing.subscription_changed',
              targetType: 'billing_account',
              targetId: orgId,
              metadata: {
                fromPlan: account.plan,
                toPlan: data.plan,
                fromStatus: account.status,
                toStatus: status,
              },
            },
            tx,
          );
        }
        return 'processed';
      }

      case 'invoice.paid': {
        const reason = stringField(object, 'billing_reason');
        if (reason !== 'subscription_create' && reason !== 'subscription_cycle') return 'ignored';
        if (numberField(object, 'amount_paid') === 0) return 'ignored'; // the $0 trial invoice
        const line = firstLine(object);
        const start = numberField(line?.period ?? {}, 'start');
        const end = numberField(line?.period ?? {}, 'end');
        if (!start || !end) return 'needs_review';
        const price = priceIdOf(line);
        const plan = (price ? this.planForPrice(price) : null) ?? account.plan;
        const updated = await tx.billingAccount.update({
          where: { orgId },
          data: {
            plan,
            status: 'ACTIVE',
            pastDueSince: null,
            periodStart: new Date(start * 1000),
            periodEnd: new Date(end * 1000),
            trialEndsAt: null,
          },
        });
        await this.credits.grantMonthly(tx, updated, now);
        await this.options.onPaid?.(tx, orgId, now);
        return 'processed';
      }

      case 'invoice.payment_failed': {
        await tx.billingAccount.update({
          where: { orgId },
          data: { status: 'PAST_DUE', pastDueSince: account.pastDueSince ?? now },
        });
        await this.audit.record(
          {
            orgId,
            actor: { type: 'SYSTEM' },
            action: 'billing.payment_failed',
            targetType: 'billing_account',
            targetId: orgId,
            metadata: { graceDays: PAST_DUE_GRACE_DAYS },
          },
          tx,
        );
        return 'processed';
      }

      case 'charge.refunded':
      case 'charge.dispute.created': {
        const paymentRef = stringField(object, 'payment_intent');
        if (!paymentRef) return 'ignored';
        const disputed = event.type === 'charge.dispute.created';
        const result = await this.credits.revokePayment(
          tx,
          orgId,
          paymentRef,
          disputed ? 'Payment disputed' : 'Payment refunded',
        );
        // An unredeemed gift paid with this payment stops working.
        const revokedGifts = await tx.giftCode.updateMany({
          where: { buyerOrgId: orgId, paymentRef, status: 'PAID' },
          data: { status: 'REVOKED' },
        });
        if (disputed) {
          // Hosted AI pauses; the studio's data, tasks and releases are untouched.
          await tx.billingAccount.update({
            where: { orgId },
            data: { frozenAt: now, frozenReason: 'A payment was disputed' },
          });
        }
        await this.audit.record(
          {
            orgId,
            actor: { type: 'SYSTEM' },
            action: 'billing.payment_reversed',
            targetType: 'billing_account',
            targetId: orgId,
            metadata: {
              disputed,
              revoked: result.revoked,
              alreadySpent: result.alreadySpent,
              giftsRevoked: revokedGifts.count,
            },
          },
          tx,
        );
        return 'processed';
      }

      case 'customer.subscription.trial_will_end':
        // Stripe sends this three days before a trial ends; the notice goes out after commit.
        return 'processed';

      default:
        return 'ignored';
    }
  }

  private async applyGiftPaid(
    tx: TransactionClient,
    orgId: string,
    giftId: string,
    object: Record<string, unknown>,
    now: Date,
  ): Promise<'processed' | 'ignored' | 'needs_review'> {
    const gift = await tx.giftCode.findFirst({ where: { id: giftId, buyerOrgId: orgId } });
    if (!gift) return 'needs_review';
    if (gift.status !== 'PENDING') return 'ignored';
    // Only a payment of exactly the quoted amount makes the code usable.
    if (object.currency !== 'usd' || object.amount_total !== gift.amountCents) {
      return 'needs_review';
    }
    await tx.giftCode.update({
      where: { id: gift.id },
      data: { status: 'PAID', paymentRef: stringField(object, 'payment_intent') },
    });
    await this.options.onPaid?.(tx, orgId, now);
    await this.audit.record(
      {
        orgId,
        actor: { type: 'SYSTEM' },
        action: 'billing.gift_purchased',
        targetType: 'gift_code',
        targetId: gift.id,
        metadata: { kind: gift.kind, plan: gift.plan, months: gift.months, credits: gift.credits },
      },
      tx,
    );
    return 'processed';
  }

  /** Best effort: a failed email never fails the webhook (Stripe would retry and double-apply). */
  private async sendNotice(account: BillingAccount, event: StripeEvent): Promise<void> {
    const notify = this.options.notify;
    if (!notify) return;
    const orgId = account.orgId;
    const object = event.data.object;
    let notice: BillingNotice | null = null;
    switch (event.type) {
      case 'invoice.payment_failed':
        if (!account.pastDueSince) {
          notice = {
            kind: 'payment_failed',
            orgId,
            graceEndsAt: new Date(this.clock().getTime() + PAST_DUE_GRACE_DAYS * DAY_MS),
          };
        }
        break;
      case 'customer.subscription.trial_will_end': {
        const end = numberField(object, 'trial_end');
        if (end) {
          notice = {
            kind: 'trial_ending',
            orgId,
            plan: this.planForSubscription(object) ?? account.plan,
            endsAt: new Date(end * 1000),
          };
        }
        break;
      }
      case 'customer.subscription.deleted':
        notice = { kind: 'subscription_ended', orgId };
        break;
      case 'charge.dispute.created':
        notice = { kind: 'ai_paused', orgId };
        break;
    }
    if (!notice) return;
    try {
      await notify(notice);
    } catch {
      // Logged by the notifier; the event itself is already applied.
    }
  }

  /** Best effort, like sendNotice: the purchase is already applied. */
  private async sendPurchaseConfirmation(
    account: BillingAccount,
    event: StripeEvent,
  ): Promise<void> {
    const confirm = this.options.confirmPurchase;
    if (!confirm) return;
    if (
      event.type !== 'checkout.session.completed' &&
      event.type !== 'checkout.session.async_payment_succeeded'
    ) {
      return;
    }
    const object = event.data.object;
    const metadata = metadataOf(object);
    const consentVersion = stringField(metadata, 'start_now_consent');
    const item = stringField(metadata, 'item');
    // Gifts have no start-now request; old checkouts without the field get nothing.
    if (!consentVersion || !item || item.startsWith('gift:')) return;
    // An unpaid (async) completion is confirmed later by async_payment_succeeded: send once.
    if (object.payment_status !== 'paid' && object.payment_status !== 'no_payment_required') return;
    const kind = object.mode === 'subscription' ? 'plan' : 'credits';
    const plan = PLANS.find((candidate) => candidate.id === item);
    const pack = TOP_UP_PACKS.find((candidate) => candidate.id === item);
    const label =
      kind === 'plan' && plan
        ? `the ${plan.name} plan`
        : kind === 'credits' && pack
          ? `${pack.credits.toLocaleString('en-US')} credits`
          : null;
    if (!label) return;
    const amountUsd = (numberField(object, 'amount_total') ?? 0) / 100;
    const sessionId = String(object.id);
    try {
      const started = await withTenant(this.db, account.orgId, (tx) =>
        tx.auditLog.findFirst({
          where: {
            orgId: account.orgId,
            action: 'billing.checkout_started',
            metadata: { path: ['checkoutSessionId'], equals: sessionId },
          },
          select: { actorUserId: true },
        }),
      );
      await confirm({
        orgId: account.orgId,
        buyerUserId: started?.actorUserId ?? null,
        kind,
        item,
        label,
        amountUsd,
        trial: kind === 'plan' && amountUsd === 0,
        consentVersion,
        purchasedAt: this.clock(),
      });
    } catch {
      // Logged by the sender; the purchase itself is already applied.
    }
  }

  // ───────────────────────────── Helpers ─────────────────────────────

  private requireStripe(): StripePort {
    if (!this.options.stripe) {
      throw new AppError(
        'conflict',
        'Payments are not switched on yet. Your studio keeps its free credits meanwhile.',
      );
    }
    return this.options.stripe;
  }

  private async ensureCustomer(
    ctx: BillingMemberContext,
    account: BillingAccount,
    email: string,
  ): Promise<string> {
    const stripe = this.requireStripe();
    const stored = account.stripeCustomerId;
    // A customer deleted on Stripe, or made in the other mode, answers resource_missing: make a
    // new one (with a fresh idempotency key, or Stripe would hand back the missing one).
    if (stored && (!stripe.customerExists || (await stripe.customerExists(stored)))) return stored;
    const created = await stripe.createCustomer({
      orgId: ctx.org.id,
      name: ctx.org.name,
      email,
      ...(stored ? { attempt: String(this.clock().getTime()) } : {}),
    });
    // Stripe's idempotency key makes a concurrent second call return the same customer.
    await this.db.billingAccount.updateMany({
      where: { orgId: ctx.org.id, stripeCustomerId: stored },
      data: { stripeCustomerId: created.id },
    });
    return created.id;
  }

  private planForPrice(price: string): BillingPlan | null {
    for (const plan of ['CREATOR', 'STUDIO', 'STUDIO_PRO'] as const) {
      if (this.options.prices[plan] === price) return plan;
    }
    return null;
  }

  private planForSubscription(object: Record<string, unknown>): BillingPlan | null {
    const items = (object.items as { data?: unknown[] } | undefined)?.data ?? [];
    for (const item of items) {
      const price = priceIdOf(item as Record<string, unknown>);
      const plan = price ? this.planForPrice(price) : null;
      if (plan) return plan;
    }
    return null;
  }

  private async markEvent(
    client: DatabaseClient | TransactionClient,
    id: string,
    status: string,
    orgId: string | null,
    error: string | null,
  ): Promise<void> {
    await client.stripeEvent.update({
      where: { id },
      data: { status, orgId, error: error?.slice(0, 500) ?? null, processedAt: this.clock() },
    });
  }
}

/** The next charge: a renewal, or the first charge when a trial ends. */
function nextPayment(account: BillingAccountView): BillingOverviewDto['nextPayment'] {
  if (!account.stripeSubscriptionId || account.cancelAtPeriodEnd) return null;
  const amountUsd = planById(account.plan).priceUsdMonthly;
  if (account.status === 'TRIALING' && account.trialEndsAt) {
    return { date: account.trialEndsAt.toISOString(), amountUsd, reason: 'trial_end' };
  }
  if (account.status === 'ACTIVE' || account.status === 'PAST_DUE') {
    return { date: account.periodEnd.toISOString(), amountUsd, reason: 'renewal' };
  }
  return null;
}

function hasLiveSubscription(account: BillingAccount): boolean {
  return (
    account.stripeSubscriptionId !== null &&
    (account.status === 'ACTIVE' || account.status === 'TRIALING' || account.status === 'PAST_DUE')
  );
}

function mapSubscriptionStatus(status: string): SubscriptionStatus {
  switch (status) {
    case 'trialing':
      return 'TRIALING';
    case 'active':
      return 'ACTIVE';
    case 'past_due':
    case 'unpaid':
      return 'PAST_DUE';
    case 'canceled':
    case 'incomplete_expired':
      return 'CANCELED';
    default:
      return 'NONE';
  }
}

function stringField(object: unknown, key: string): string | null {
  const value = (object as Record<string, unknown> | null)?.[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function numberField(object: unknown, key: string): number | null {
  const value = (object as Record<string, unknown> | null)?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function metadataOf(object: Record<string, unknown>): Record<string, unknown> {
  return (object.metadata as Record<string, unknown> | undefined) ?? {};
}

function priceIdOf(item: Record<string, unknown> | null | undefined): string | null {
  if (!item) return null;
  const price = item.price as Record<string, unknown> | string | undefined;
  if (typeof price === 'string') return price;
  if (price && typeof price.id === 'string') return price.id;
  // Newer invoice line shape: pricing.price_details.price
  const details = (item.pricing as { price_details?: { price?: string } } | undefined)
    ?.price_details;
  return details?.price ?? null;
}

function firstLine(
  invoice: Record<string, unknown>,
): (Record<string, unknown> & { period?: Record<string, unknown> }) | null {
  const lines = (invoice.lines as { data?: unknown[] } | undefined)?.data ?? [];
  return (lines[0] as Record<string, unknown> & { period?: Record<string, unknown> }) ?? null;
}

function subscriptionPeriod(object: Record<string, unknown>): { start: Date; end: Date } | null {
  const item = ((object.items as { data?: unknown[] } | undefined)?.data ?? [])[0] as
    Record<string, unknown> | undefined;
  const start =
    numberField(object, 'current_period_start') ?? numberField(item, 'current_period_start');
  const end = numberField(object, 'current_period_end') ?? numberField(item, 'current_period_end');
  return start && end ? { start: new Date(start * 1000), end: new Date(end * 1000) } : null;
}
