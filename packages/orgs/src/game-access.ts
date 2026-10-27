import { AppError } from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';

/**
 * The games a member may open in a studio: null for every game, or the ids of the games whose
 * team they are on. Owners and admins always see every game; anyone else sees every game until
 * an owner or admin limits them (a game_access_limits row).
 */
export type GameScope = ReadonlySet<string> | null;

const UNLIMITED_ROLES: ReadonlySet<string> = new Set(['OWNER', 'ADMIN']);

/** Same message as a missing experience, so a game outside the member's teams stays unseen. */
export const GAME_NOT_FOUND = 'Experience not found.';

export async function loadGameScope(
  db: DatabaseClient | TransactionClient,
  orgId: string,
  userId: string,
  role: string,
): Promise<GameScope> {
  if (UNLIMITED_ROLES.has(role)) return null;
  const read = async (tx: TransactionClient): Promise<GameScope> => {
    const limit = await tx.gameAccessLimit.findUnique({
      where: { orgId_userId: { orgId, userId } },
      select: { orgId: true },
    });
    if (!limit) return null;
    const rows = await tx.projectMember.findMany({
      where: { orgId, userId },
      select: { projectId: true },
    });
    return new Set(rows.map((row) => row.projectId));
  };
  return '$transaction' in db ? withTenant(db, orgId, read) : read(db);
}

/** Whether the member may open this game. */
export function canSeeGame(ctx: { games: GameScope }, projectId: string): boolean {
  return ctx.games === null || ctx.games.has(projectId);
}

/** Throws the usual "not found" for a game outside the member's teams. */
export function assertGame(ctx: { games: GameScope }, projectId: string): void {
  if (!canSeeGame(ctx, projectId)) throw new AppError('not_found', GAME_NOT_FOUND);
}

/** Prisma filter on a `projectId` column: nothing for every game, else the member's games. */
export function gameWhere(ctx: { games: GameScope }): { projectId?: { in: string[] } } {
  return ctx.games === null ? {} : { projectId: { in: [...ctx.games] } };
}

/**
 * Same, for tables where the game is optional (studio-wide rows have no projectId): a limited
 * member still sees the studio-wide rows. Wrapped in AND so it never replaces a caller's OR.
 */
export function optionalGameWhere(ctx: { games: GameScope }): {
  AND?: [{ OR: [{ projectId: null }, { projectId: { in: string[] } }] }];
} {
  return ctx.games === null
    ? {}
    : { AND: [{ OR: [{ projectId: null }, { projectId: { in: [...ctx.games] } }] }] };
}

/** Whether a row with an optional game is visible: studio-wide rows always are. */
export function canSeeOptionalGame(ctx: { games: GameScope }, projectId: string | null): boolean {
  return projectId === null || canSeeGame(ctx, projectId);
}

/** Prisma filter on the Project table itself. */
export function projectWhere(ctx: { games: GameScope }): { id?: { in: string[] } } {
  return ctx.games === null ? {} : { id: { in: [...ctx.games] } };
}
