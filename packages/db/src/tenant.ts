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

interface TransactionCapable {
  $transaction<R>(
    fn: (tx: TransactionClient) => Promise<R>,
    options?: { timeout?: number },
  ): Promise<R>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs `fn` in a transaction scoped to one organization. Row-level security policies on tenant
 * tables only return and accept rows whose org_id matches. Always use this for tenant tables.
 */
export async function withTenant<R>(
  db: TransactionCapable,
  orgId: string,
  fn: (tx: TransactionClient) => Promise<R>,
  options: { timeoutMs?: number } = {},
): Promise<R> {
  if (!UUID.test(orgId)) {
    throw new Error('withTenant requires a UUID organization id');
  }
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.org_id', ${orgId}, true)`;
      return fn(tx);
    },
    { timeout: options.timeoutMs ?? 15_000 },
  );
}

/**
 * Runs `fn` in a read-only transaction that platform admins use for cross-studio totals. The
 * credit, usage and run tables have a SELECT-only policy for app.platform_admin; writes still
 * need withTenant. Callers must have checked the platform admin allowlist and MFA first.
 */
export async function withPlatformAdmin<R>(
  db: TransactionCapable,
  fn: (tx: TransactionClient) => Promise<R>,
): Promise<R> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      await tx.$executeRaw`SELECT set_config('app.platform_admin', 'on', true)`;
      return fn(tx);
    },
    { timeout: 15_000 },
  );
}

/**
 * Runs `fn` in a transaction that can see Roblox connections granted by one user, including
 * outside the studios they still belong to. Callers must also filter the query by that user.
 * `robloxUserId` is empty when the person never linked a Roblox account.
 */
export async function withErasureScope<R>(
  db: TransactionCapable,
  scope: { userId: string; robloxUserId: string },
  fn: (tx: TransactionClient) => Promise<R>,
): Promise<R> {
  if (!UUID.test(scope.userId)) {
    throw new Error('withErasureScope requires a UUID user id');
  }
  if (scope.robloxUserId !== '' && !/^\d{1,20}$/.test(scope.robloxUserId)) {
    throw new Error('withErasureScope requires a numeric Roblox user id');
  }
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.erasure_user_id', ${scope.userId}, true)`;
      await tx.$executeRaw`SELECT set_config('app.erasure_roblox_id', ${scope.robloxUserId}, true)`;
      return fn(tx);
    },
    { timeout: 15_000 },
  );
}
