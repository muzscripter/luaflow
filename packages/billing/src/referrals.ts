import type { AuditLogService } from '@luaflow/audit-log';
import type { MyReferralDto } from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import { REFERRAL_RULES, randomCode } from './access.js';
import { PROMO_CREDIT_VALIDITY_DAYS } from './catalog.js';
import type { CreditsService } from './credits.js';

const DAY_MS = 86_400_000;

/**
 * Referral rewards. A sign-up with a code is only recorded (AccessService); it earns nothing
 * until the new studio makes a real payment, and that payment then has to stand for
 * REFERRAL_RULES.holdDays without a refund or dispute before either side gets credits.
 */
export class ReferralService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly credits: CreditsService,
    private readonly options: { appUrl: string; clock?: () => Date },
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async mine(userId: string): Promise<MyReferralDto> {
    const code = await this.db.referralCode.findUnique({ where: { userId } });
    const rows = code
      ? await this.db.referral.groupBy({
          by: ['status'],
          where: { referrerUserId: userId },
          _count: { _all: true },
          _sum: { referrerCredits: true },
        })
      : [];
    const count = (status: string) => rows.find((row) => row.status === status)?._count._all ?? 0;
    return {
      code: code?.code ?? null,
      link: code ? this.linkFor(code.code) : null,
      disabled: (code?.disabledAt ?? null) !== null,
      rules: REFERRAL_RULES,
      counts: {
        signedUp: rows.reduce((total, row) => total + row._count._all, 0),
        waiting: count('PENDING') + count('QUALIFIED'),
        rewarded: count('REWARDED'),
      },
      creditsEarned: rows.reduce((total, row) => total + (row._sum.referrerCredits ?? 0), 0),
    };
  }

  /** Creates the caller's code the first time they ask for one. */
  async ensureCode(userId: string): Promise<MyReferralDto> {
    const existing = await this.db.referralCode.findUnique({ where: { userId } });
    if (!existing) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const created = await this.db.referralCode.createMany({
          data: [{ id: uuidv7(), userId, code: `REF-${randomCode(6)}` }],
          skipDuplicates: true,
        });
        if (created.count === 1) break;
        // A clash on userId means another request made it; on code, try another.
        if (await this.db.referralCode.findUnique({ where: { userId } })) break;
      }
    }
    return this.mine(userId);
  }

  /** Hash fragment only — invite codes must not appear in query strings (logs, Referer). */
  linkFor(code: string): string {
    return `${this.options.appUrl}/signup#invite=${encodeURIComponent(code)}`;
  }

  /**
   * Called inside the billing webhook transaction when a studio makes a real payment. Starts
   * the holding period for whoever referred the studio's owner. Idempotent.
   */
  async qualify(tx: TransactionClient, orgId: string, now: Date): Promise<void> {
    const owners = await tx.membership.findMany({
      where: { orgId, role: 'OWNER' },
      select: { userId: true },
    });
    if (owners.length === 0) return;
    await tx.referral.updateMany({
      where: { referredUserId: { in: owners.map((owner) => owner.userId) }, status: 'PENDING' },
      data: {
        status: 'QUALIFIED',
        referredOrgId: orgId,
        qualifiedAt: now,
        payableAt: new Date(now.getTime() + REFERRAL_RULES.holdDays * DAY_MS),
      },
    });
  }

  /** Pays referrals whose holding period is over. Run by the worker; safe to repeat. */
  async payDue(limit = 20): Promise<{ rewarded: number; rejected: number }> {
    const now = this.clock();
    const due = await this.db.referral.findMany({
      where: { status: 'QUALIFIED', payableAt: { lte: now } },
      orderBy: { payableAt: 'asc' },
      take: limit,
    });
    let rewarded = 0;
    let rejected = 0;
    for (const referral of due) {
      const outcome = await this.payOne(referral.id, now);
      if (outcome === 'rewarded') rewarded += 1;
      if (outcome === 'rejected') rejected += 1;
    }
    return { rewarded, rejected };
  }

  private async payOne(id: string, now: Date): Promise<'rewarded' | 'rejected' | 'skipped'> {
    const referral = await this.db.referral.findUnique({ where: { id } });
    if (referral?.status !== 'QUALIFIED' || !referral.referredOrgId || !referral.qualifiedAt) {
      return 'skipped';
    }
    const referredOrgId = referral.referredOrgId;
    const qualifiedAt = referral.qualifiedAt;
    const expiresAt = new Date(now.getTime() + PROMO_CREDIT_VALIDITY_DAYS * DAY_MS);
    const source = `referral:${referral.id}`;

    // The new studio's side: refused if its payment was refunded or disputed since it qualified.
    const problem = await withTenant(this.db, referredOrgId, async (tx) => {
      const account = await this.credits.lock(tx, referredOrgId);
      if (account.frozenAt) return 'The studio’s payment was disputed';
      const reversed = await tx.creditLedgerEntry.count({
        where: {
          orgId: referredOrgId,
          kind: 'REVOKE',
          createdAt: { gte: qualifiedAt },
          reason: { in: ['Payment refunded', 'Payment disputed'] },
        },
      });
      if (reversed > 0) return 'The studio’s payment was refunded';
      await this.credits.grant(tx, referredOrgId, {
        kind: 'PROMO',
        amount: REFERRAL_RULES.referredCredits,
        source,
        expiresAt,
        reason: 'Referral bonus for joining shipLua',
      });
      return null;
    });
    if (problem) {
      await this.db.referral.updateMany({
        where: { id, status: 'QUALIFIED' },
        data: { status: 'REJECTED', note: problem },
      });
      return 'rejected';
    }

    // The referrer's side goes to the oldest studio they own, up to the reward limit.
    const [alreadyRewarded, studio] = await Promise.all([
      this.db.referral.count({
        where: {
          referrerUserId: referral.referrerUserId,
          status: 'REWARDED',
          referrerCredits: { gt: 0 },
        },
      }),
      this.db.membership.findFirst({
        where: {
          userId: referral.referrerUserId,
          role: 'OWNER',
          org: { deletedAt: null },
          user: { status: 'ACTIVE' },
        },
        orderBy: { createdAt: 'asc' },
        select: { orgId: true },
      }),
    ]);
    let referrerCredits = 0;
    let note: string | null = null;
    if (alreadyRewarded >= REFERRAL_RULES.maxRewardsPerReferrer) {
      note = 'The referrer has reached the reward limit';
    } else if (!studio || studio.orgId === referredOrgId) {
      note = 'The referrer has no other studio to receive credits';
    } else {
      const referrerOrgId = studio.orgId;
      await withTenant(this.db, referrerOrgId, async (tx) => {
        await this.credits.lock(tx, referrerOrgId);
        await this.credits.grant(tx, referrerOrgId, {
          kind: 'PROMO',
          amount: REFERRAL_RULES.referrerCredits,
          source,
          expiresAt,
          reason: 'Referral reward: someone you invited joined shipLua',
          actorUserId: referral.referrerUserId,
        });
        await this.audit.record(
          {
            orgId: referrerOrgId,
            actor: { type: 'SYSTEM' },
            action: 'billing.referral_rewarded',
            targetType: 'referral',
            targetId: referral.id,
            metadata: { credits: REFERRAL_RULES.referrerCredits },
          },
          tx,
        );
      });
      referrerCredits = REFERRAL_RULES.referrerCredits;
    }
    await this.db.referral.updateMany({
      where: { id, status: 'QUALIFIED' },
      data: { status: 'REWARDED', rewardedAt: now, referrerCredits, note },
    });
    return 'rewarded';
  }
}
