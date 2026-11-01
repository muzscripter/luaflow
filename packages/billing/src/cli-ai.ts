import {
  AppError,
  type CliAiStatusDto,
  type AiModeDto,
  type CliFeaturesDto,
} from '@luaflow/contracts';
import type { OrgRole } from '@luaflow/policy';
import type { Allowance } from './account-limits.js';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import {
  aiTermsFor,
  cliAccess,
  hostedAiAccess,
  type AiTermsOverrides,
  type CliAccess,
} from './ai-access.js';
import type { BillingAuthorizer, BillingMemberContext } from './billing.service.js';
import { planById } from './catalog.js';
import { buildCliFeatures } from './cli-features.js';
import { effectivePlan, type CreditsService } from './credits.js';

export interface CliAiOptions {
  aiTerms?: AiTermsOverrides;
  /** The model credits mode runs on; null when this server has no hosted AI. */
  hostedModel: string | null;
  clock?: () => Date;
  /** For the CLI feature list: two-step state and the game allowance. */
  features?: {
    twoStepEnabled: (userId: string) => Promise<boolean>;
    /** MFA_REQUIRE_PRIVILEGED: owners and admins are refused until two-step is on. */
    twoStepRequired: boolean;
    games: (orgId: string) => Promise<Allowance>;
  };
}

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
        hostedAi: hostedAiAccess({ plan, betaTester, staff }, this.options.aiTerms),
        credits: {
          available: await this.credits.available(tx, orgId),
          spentThisPeriod: await this.credits.spentThisPeriod(tx, orgId, account.periodStart),
          hardCap: aiTermsFor(plan, this.options.aiTerms).hardSpendCap,
          periodEnd: account.periodEnd.toISOString(),
        },
        hostedModel: this.options.hostedModel,
      };
    });
  }

  /**
   * Whether the shipLua CLI may use this studio's server features: sign-in approval and the CLI's
   * hosted-MCP calls. Checked per call, so it only reads (no account lock, roll-over or grants);
   * a studio without a billing account yet is on Free.
   */
  async access(ctx: BillingMemberContext): Promise<CliAccess> {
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
      return cliAccess({ plan, betaTester, staff }, this.options.aiTerms);
    });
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
