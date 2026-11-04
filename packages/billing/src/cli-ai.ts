import {
  AppError,
  type AiModeDto,
  type CliAiStatusDto,
  type CliFeaturesDto,
  type CliMessagesDto,
} from '@luaflow/contracts';
import type { OrgRole } from '@luaflow/policy';
import type { Allowance } from './account-limits.js';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import {
  aiTermsFor,
  cliAccess,
  cliMessageLimit,
  type AiTermsOverrides,
  type CliAccess,
} from './ai-access.js';
import type { BillingAuthorizer, BillingMemberContext } from './billing.service.js';
import { planById } from './catalog.js';
import { buildCliFeatures } from './cli-features.js';
import { effectivePlan, type CreditsService } from './credits.js';
import { claimMessage, messagesUsed, refundMessage } from './message-allowance.js';

export interface CliAiOptions {
  aiTerms?: AiTermsOverrides;
  /** The model credits mode runs on; null when this server has no hosted AI. */
  hostedModel: string | null;
  /** Where "upgrade" points people, e.g. https://shiplua.com/pricing. */
  pricingUrl?: string;
  clock?: () => Date;
  /** For the CLI feature list: two-step state and the game allowance. */
  features?: {
    twoStepEnabled: (userId: string) => Promise<boolean>;
    /** MFA_REQUIRE_PRIVILEGED: owners and admins are refused until two-step is on. */
    twoStepRequired: boolean;
    games: (orgId: string) => Promise<Allowance>;
  };
}

/** A counted message, kept so a failed turn can give it back. */
export interface MessageClaim {
  periodStart: Date;
  messages: CliMessagesDto;
}

/**
 * The AI mode for a studio's own background AI (no member asking): `own` when any of its owners,
 * who manage its billing, picked their own key, so shipLua credits are not spent for them.
 */
export async function studioAiMode(tx: TransactionClient, orgId: string): Promise<AiModeDto> {
  const owners = await tx.membership.findMany({
    where: { orgId, role: 'OWNER' },
    select: { userId: true },
  });
  const own = await tx.memberPreference.count({
    where: { orgId, userId: { in: owners.map((o) => o.userId) }, aiMode: 'OWN' },
  });
  return own > 0 ? 'own' : 'credits';
}

const dayMonth = (date: Date) =>
  date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * The member's AI mode and what `shiplua chat` may do in this studio: plan, access, credits left
 * and the hard cap. Read by the CLI's status line and the dashboard toggle.
 */
export class CliAiService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly credits: CreditsService,
    private readonly authorizer: BillingAuthorizer,
    private readonly options: CliAiOptions,
  ) {}

  async status(ctx: BillingMemberContext): Promise<CliAiStatusDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const now = (this.options.clock ?? (() => new Date()))();
    return withTenant(this.db, orgId, async (tx) => {
      const account = await this.credits.lock(tx, orgId);
      const plan = effectivePlan(account, now);
      const pref = await tx.memberPreference.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
        select: { aiMode: true },
      });
      const betaTester = (await tx.betaRedemption.count({ where: { orgId } })) > 0;
      const staff = await this.credits.isStaffStudio(tx, orgId);
      return {
        mode: pref?.aiMode === 'OWN' ? 'own' : 'credits',
        plan: { id: plan, name: planById(plan).name },
        access: cliAccess({ plan, betaTester, staff }, this.options.aiTerms),
        credits: {
          available: await this.credits.available(tx, orgId),
          spentThisPeriod: await this.credits.spentThisPeriod(tx, orgId, account.periodStart),
          hardCap: aiTermsFor(plan, this.options.aiTerms).hardSpendCap,
          periodEnd: account.periodEnd.toISOString(),
        },
        hostedModel: this.options.hostedModel,
        messages: {
          used: await messagesUsed(tx, orgId, 'cli', account.periodStart),
          limit: cliMessageLimit(plan, betaTester, this.options.aiTerms),
          resetsAt: account.periodEnd.toISOString(),
          counted: !staff,
        },
      };
    });
  }

  /**
   * Whether this studio may sign the shipLua CLI in: beta testers, staff and plans with the CLI
   * (Pro and up). Read only; an own AI key does not open it.
   */
  async signInAccess(ctx: BillingMemberContext): Promise<CliAccess> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const now = (this.options.clock ?? (() => new Date()))();
    return withTenant(this.db, orgId, async (tx) => {
      const account = await tx.billingAccount.findUnique({ where: { orgId } });
      const plan = account
        ? effectivePlan(
            { ...account, comp: await tx.compPlan.findUnique({ where: { orgId } }) },
            now,
          )
        : 'FREE';
      const betaTester = (await tx.betaRedemption.count({ where: { orgId } })) > 0;
      const staff = await this.credits.isStaffStudio(tx, orgId);
      if (cliAccess({ plan, betaTester, staff }, this.options.aiTerms).allowed) {
        return { allowed: true, reason: null };
      }
      return {
        allowed: false,
        reason: `The shipLua CLI is for beta testers and the Pro plan and up, and this studio is on ${planById(plan).name}. Upgrade on the Billing page, or keep using the Studio plugin and the hosted MCP for your own AI tools.`,
      };
    });
  }

  /**
   * Counts one hosted chat message against the plan's monthly allowance, or refuses with a plain
   * one-line reason, the reset date and where to get more. Staff studios are not counted.
   */
  async claimMessage(ctx: BillingMemberContext): Promise<MessageClaim> {
    const orgId = ctx.org.id;
    const now = (this.options.clock ?? (() => new Date()))();
    return withTenant(this.db, orgId, async (tx) => {
      const account = await this.credits.lock(tx, orgId);
      const plan = effectivePlan(account, now);
      const betaTester = (await tx.betaRedemption.count({ where: { orgId } })) > 0;
      const limit = cliMessageLimit(plan, betaTester, this.options.aiTerms);
      const resetsAt = account.periodEnd.toISOString();
      if (await this.credits.isStaffStudio(tx, orgId)) {
        const used = await messagesUsed(tx, orgId, 'cli', account.periodStart);
        return {
          periodStart: account.periodStart,
          messages: { used, limit, resetsAt, counted: false },
        };
      }
      const used = await claimMessage(tx, orgId, 'cli', account.periodStart, limit);
      if (used === null) {
        const where = this.options.pricingUrl ? ` at ${this.options.pricingUrl}` : '';
        throw new AppError(
          'plan_limit_reached',
          `You've used all ${limit.toLocaleString('en-US')} hosted chat messages on ${planById(plan).name} this month. They reset on ${dayMonth(account.periodEnd)}. Upgrade for more${where}, or keep going with your own AI key: shiplua ai use own`,
        );
      }
      return {
        periodStart: account.periodStart,
        messages: { used, limit, resetsAt, counted: true },
      };
    });
  }

  /** Gives a message back when the turn failed before the model answered. */
  async refundMessage(ctx: BillingMemberContext, claim: MessageClaim): Promise<void> {
    await withTenant(this.db, ctx.org.id, (tx) =>
      refundMessage(tx, ctx.org.id, 'cli', claim.periodStart),
    );
  }

  /**
   * The dashboard's features for `shiplua chat` (/features and the shiplua_features tool). Read
   * only. When the two-step gate refuses this member, the list still comes back (plan only, no
   * credits) so the CLI can say why everything is locked.
   */
  async features(ctx: BillingMemberContext): Promise<CliFeaturesDto> {
    const extra = this.options.features;
    const userId = ctx.membership.userId;
    const twoStep = {
      enabled: extra ? await extra.twoStepEnabled(userId) : false,
      required: extra?.twoStepRequired ?? false,
    };
    let status: CliAiStatusDto | null = null;
    try {
      status = await this.status(ctx);
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'mfa_required') throw error;
    }
    const now = (this.options.clock ?? (() => new Date()))();
    const plan =
      status?.plan.id ??
      (await withTenant(this.db, ctx.org.id, async (tx) =>
        effectivePlan(await this.credits.lock(tx, ctx.org.id), now),
      ));
    let games: Allowance | null = null;
    if (status && extra) {
      try {
        games = await extra.games(ctx.org.id);
      } catch {
        games = null;
      }
    }
    return buildCliFeatures({
      plan,
      role: ctx.membership.role as OrgRole,
      twoStep,
      credits: status?.credits ?? null,
      games,
    });
  }

  /** `shiplua ai use own|credits` and the dashboard toggle; one setting per member and studio. */
  async setMode(ctx: BillingMemberContext, mode: AiModeDto): Promise<CliAiStatusDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const aiMode = mode === 'own' ? 'OWN' : 'CREDITS';
    await withTenant(this.db, orgId, (tx) =>
      tx.memberPreference.upsert({
        where: { orgId_userId: { orgId, userId } },
        create: { orgId, userId, aiMode },
        update: { aiMode },
      }),
    );
    return this.status(ctx);
  }
}
