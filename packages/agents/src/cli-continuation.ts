import { createHash } from 'node:crypto';
import type { TransactionClient } from '@luaflow/db';
import { generateToken, hashToken, uuidv7 } from '@luaflow/security';

/** How long the CLI has to run its tools and come back. */
const TTL_MS = 30 * 60_000;
/** Model steps one counted message may take; matches the CLI's own step cap. */
export const MAX_STEPS_PER_MESSAGE = 20;

/** JSON with object keys sorted, so the same conversation always hashes the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * SHA-256 of a conversation: the tools offered and the messages up to and including the server's
 * tool calls.
 */
export interface Conversation {
  tools: readonly unknown[];
  messages: readonly unknown[];
}

export function historyHash(conversation: Conversation): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash('sha256').update(canonical(conversation)).digest());
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

export interface Continuation {
  id: string;
  steps: number;
}

/** Issues a single-use token proving the next request answers these tool calls. */
export async function issueContinuation(
  tx: TransactionClient,
  orgId: string,
  userId: string,
  history: Conversation,
  toolUseIds: string[],
  steps: number,
  now: Date,
): Promise<string> {
  const token = generateToken(32);
  await tx.cliChatContinuation.create({
    data: {
      id: uuidv7(),
      orgId,
      userId,
      tokenHash: hashToken(token),
      historyHash: historyHash(history),
      toolUseIds,
      steps,
      expiresAt: new Date(now.getTime() + TTL_MS),
    },
  });
  return token;
}

/**
 * Uses up a continuation token when it belongs to this studio and member, is live, the earlier
 * messages are exactly the conversation it was issued for, and the request answers exactly the
 * tool calls it was issued for. Returns null otherwise: the request then counts as a
 * new message, so a made-up conversation can't run the hosted model for free.
 */
export async function consumeContinuation(
  tx: TransactionClient,
  orgId: string,
  userId: string,
  token: string,
  /** The tools and every message before the tool results (ending with the server's tool calls). */
  history: Conversation,
  toolResultIds: string[],
  now: Date,
): Promise<Continuation | null> {
  const row = await tx.cliChatContinuation.findUnique({ where: { tokenHash: hashToken(token) } });
  if (
    !row ||
    row.orgId !== orgId ||
    row.userId !== userId ||
    row.consumedAt !== null ||
    row.expiresAt <= now ||
    !sameBytes(row.historyHash, historyHash(history))
  ) {
    return null;
  }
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
