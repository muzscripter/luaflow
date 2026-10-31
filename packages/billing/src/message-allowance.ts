import type { TransactionClient } from '@luaflow/db';

/** Where a counted AI message was sent from. Only shiplua chat is counted today. */
export type MessageSurface = 'cli';

/** Messages used, the plan's allowance for the period, and when it starts again. */
export interface MessageAllowance {
  used: number;
  limit: number;
  resetsAt: Date;
}

export async function messagesUsed(
  tx: TransactionClient,
  orgId: string,
  surface: MessageSurface,
  periodStart: Date,
): Promise<number> {
  const row = await tx.aiMessageCount.findUnique({
    where: { orgId_surface_periodStart: { orgId, surface, periodStart } },
    select: { count: true },
  });
  return row?.count ?? 0;
}

/**
 * Counts one message if the period still has room, in one statement so parallel requests can't
 * both take the last one. Returns the new count, or null when the allowance is used up.
 */
export async function claimMessage(
  tx: TransactionClient,
  orgId: string,
  surface: MessageSurface,
  periodStart: Date,
  limit: number,
): Promise<number | null> {
  if (limit <= 0) return null;
  const rows = await tx.$queryRaw<{ count: number }[]>`
    INSERT INTO ai_message_counts (org_id, surface, period_start, count, updated_at)
    VALUES (${orgId}::uuid, ${surface}, ${periodStart}, 1, now())
    ON CONFLICT (org_id, surface, period_start) DO UPDATE
      SET count = ai_message_counts.count + 1, updated_at = now()
      WHERE ai_message_counts.count < ${limit}
    RETURNING count`;
  return rows[0]?.count ?? null;
}

/** Gives a message back when its turn failed before the model answered. */
export async function refundMessage(
  tx: TransactionClient,
  orgId: string,
  surface: MessageSurface,
  periodStart: Date,
): Promise<void> {
  await tx.aiMessageCount.updateMany({
    where: { orgId, surface, periodStart, count: { gt: 0 } },
    data: { count: { decrement: 1 } },
  });
}
