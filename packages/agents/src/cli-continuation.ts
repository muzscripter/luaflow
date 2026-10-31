import type { TransactionClient } from '@luaflow/db';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';

/** How long the CLI has to run its tools and come back. */
const TTL_MS = 30 * 60_000;
/** Model steps one counted message may take; matches the CLI's own step cap. */
export const MAX_STEPS_PER_MESSAGE = 20;

export interface Continuation {
  id: string;
  steps: number;
}

/** Issues a single-use token proving the next request answers these tool calls. */
export async function issueContinuation(
  tx: TransactionClient,
  orgId: string,
  toolUseIds: string[],
  steps: number,
  now: Date,
): Promise<string> {
  const token = generateToken(32);
  await tx.cliChatContinuation.create({
    data: {
      id: uuidv7(),
      orgId,
      tokenHash: hashToken(token),
      toolUseIds,
      steps,
      expiresAt: new Date(now.getTime() + TTL_MS),
    },
  });
  return token;
}

/**
 * Uses up a continuation token when it belongs to this studio, is live, and the request answers
 * exactly the tool calls it was issued for. Returns null otherwise: the request then counts as a
 * new message, so a made-up conversation can't run the hosted model for free.
 */
export async function consumeContinuation(
  tx: TransactionClient,
  orgId: string,
  token: string,
  toolResultIds: string[],
  now: Date,
): Promise<Continuation | null> {
  const row = await tx.cliChatContinuation.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!row || row.orgId !== orgId || row.consumedAt !== null || row.expiresAt <= now) return null;
  const expected = [...row.toolUseIds].sort();
  const answered = [...new Set(toolResultIds)].sort();
  if (expected.length !== answered.length || expected.some((id, i) => id !== answered[i])) {
    return null;
  }
  const taken = await tx.cliChatContinuation.updateMany({
    where: { id: row.id, consumedAt: null },
    data: { consumedAt: now },
  });
  return taken.count === 1 ? { id: row.id, steps: row.steps } : null;
}

/** Puts a continuation back when the turn that used it failed before the model answered. */
export async function restoreContinuation(tx: TransactionClient, id: string): Promise<void> {
  await tx.cliChatContinuation.updateMany({ where: { id }, data: { consumedAt: null } });
}
