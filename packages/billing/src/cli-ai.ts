import type { CliAiStatusDto, AiModeDto } from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import { aiTermsFor, cliAccess, type AiTermsOverrides, type CliAccess } from './ai-access.js';
import type { BillingAuthorizer, BillingMemberContext } from './billing.service.js';
import { planById } from './catalog.js';
import { effectivePlan, type CreditsService } from './credits.js';

export interface CliAiOptions {
  aiTerms?: AiTermsOverrides;
  /** The model credits mode runs on; null when this server has no hosted AI. */
  hostedModel: string | null;
  clock?: () => Date;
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
   * Whether the CLI may use this studio's server features. Checked on every CLI call, so it only
   * reads: no account lock, no period roll-over, no grants. A studio without a billing account
   * yet is on Free.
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
