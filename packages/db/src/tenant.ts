import type { PrismaClient } from './generated/prisma/client.js';

/**
 * Passed to every tenant-scoped service and repository call. Built by the API from the
 * route's orgId and the caller's verified membership; never from request bodies.
 */
export interface TenantContext {
  readonly orgId: string;
  readonly actorUserId: string;
}

/** The client type available inside `$transaction(async (tx) => ...)`. */
export type TransactionClient = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'
>;
