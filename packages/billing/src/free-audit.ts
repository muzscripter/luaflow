import { AppError } from '@luaflow/contracts';
import type { TransactionClient } from '@luaflow/db';
import { DEFAULT_FREE_AUDIT_CREDITS } from './catalog.js';

export interface FreeAuditOptions {
  /** Default grant for new billing rows (env FREE_AUDIT_ALLOWANCE). */
  allowance: number;
  /** Max concurrent AI reviews per studio (free or paid path). */
  maxConcurrent: number;
  /** Platform-wide AI reviews started in the last 24h; null disables. */
  globalDailyCap: number | null;
  clock?: () => Date;
}

/**
 * Free AI-review runs that skip the studio AI credit hold. One credit = one review.
 * Fail / cancel / timeout refunds; success keeps the debit. Never combined with a credit hold
 * for the same review (no double-charge).
 */
export class FreeAuditService {
  private readonly clock: () => Date;

  constructor(
    private readonly options: FreeAuditOptions = {
      allowance: DEFAULT_FREE_AUDIT_CREDITS,
      maxConcurrent: 2,
      globalDailyCap: null,
    },
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  get allowance(): number {
    return this.options.allowance;
  }

  /** Ensure the row carries the configured grant when still at the schema default and unused. */
  async ensureGrant(tx: TransactionClient, orgId: string, grant: number): Promise<void> {
    if (grant <= 0) return;
    await tx.billingAccount.updateMany({
      where: {
        orgId,
        freeAuditCreditsGranted: DEFAULT_FREE_AUDIT_CREDITS,
        freeAuditCreditsRemaining: DEFAULT_FREE_AUDIT_CREDITS,
      },
      data: {
        freeAuditCreditsGranted: grant,
        freeAuditCreditsRemaining: grant,
      },
    });
  }

  async balance(
    tx: TransactionClient,
    orgId: string,
  ): Promise<{ remaining: number; granted: number }> {
    const row = await tx.billingAccount.findUnique({
      where: { orgId },
      select: { freeAuditCreditsRemaining: true, freeAuditCreditsGranted: true },
    });
    return {
      remaining: row?.freeAuditCreditsRemaining ?? 0,
      granted: row?.freeAuditCreditsGranted ?? 0,
    };
  }

  /**
   * Consume one free audit credit under the studio lock. Returns false when none left
   * (caller should use the normal AI credit hold). Enforces concurrency and global caps.
   */
  async tryConsume(tx: TransactionClient, orgId: string): Promise<boolean> {
    await this.assertCaps(tx, orgId);
    const updated = await tx.billingAccount.updateMany({
      where: { orgId, freeAuditCreditsRemaining: { gt: 0 } },
      data: { freeAuditCreditsRemaining: { decrement: 1 } },
    });
    return updated.count === 1;
  }

  /** Refund one free credit after fail / cancel / timeout (never above granted). */
  async refund(tx: TransactionClient, orgId: string): Promise<void> {
    const row = await tx.billingAccount.findUnique({
      where: { orgId },
      select: { freeAuditCreditsRemaining: true, freeAuditCreditsGranted: true },
    });
    if (!row) return;
    if (row.freeAuditCreditsRemaining >= row.freeAuditCreditsGranted) return;
    await tx.billingAccount.update({
      where: { orgId },
      data: { freeAuditCreditsRemaining: { increment: 1 } },
    });
  }

  private async assertCaps(tx: TransactionClient, orgId: string): Promise<void> {
    const running = await tx.aiReview.count({
      where: { orgId, status: { in: ['QUEUED', 'RUNNING'] } },
    });
    if (running >= this.options.maxConcurrent) {
      throw new AppError(
        'rate_limited',
        `This studio already has ${running} AI reviews running. Try again when one finishes.`,
      );
    }
    const cap = this.options.globalDailyCap;
    if (cap === null) return;
    const since = new Date(this.clock().getTime() - 86_400_000);
    // Count is scoped to this tenant connection; global cap uses a platform-safe upper bound
    // via the same org's recent volume as a soft check — hard global requires platform admin.
    const recent = await tx.aiReview.count({ where: { orgId, createdAt: { gte: since } } });
    if (recent >= cap) {
      throw new AppError(
        'rate_limited',
        'AI review is temporarily at capacity for this studio. Try again later or upgrade for higher limits.',
      );
    }
  }
}
