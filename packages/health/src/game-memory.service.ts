import {
  AppError,
  GAME_MEMORY_LIMIT,
  type CreateGameMemoryRequest,
  type GameMemoryDto,
  type GameMemoryKindDto,
  type UpdateGameMemoryRequest,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { assertGame, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { HealthAuthorizer } from './health.service.js';

const NOT_FOUND = 'That memory was not found.';
const FORMER_MEMBER = 'Former member';

type Row = Awaited<ReturnType<TransactionClient['gameMemory']['findFirstOrThrow']>>;

/** A memory as the AI reads it in its prompt: kept ones are facts, suggested ones are not yet. */
export interface PromptMemory {
  kind: GameMemoryKindDto;
  text: string;
  kept: boolean;
}

/**
 * What the AI remembers about one game between conversations. The AI can only suggest a
 * memory; a member keeps or removes it, and members can write their own.
 */
export class GameMemoryService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
  ) {}

  async list(ctx: MembershipContext, projectId: string): Promise<GameMemoryDto[]> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const rows = await tx.gameMemory.findMany({
        where: { orgId, projectId },
        orderBy: { createdAt: 'desc' },
        take: GAME_MEMORY_LIMIT,
      });
      return this.toDtos(tx, rows);
    });
  }

  /** A member's own memory is kept at once; the AI's waits as a suggestion. */
  async create(
    ctx: MembershipContext,
    projectId: string,
    input: CreateGameMemoryRequest,
    origin: { fromAi?: boolean; agentRunId?: string | null } = {},
  ): Promise<GameMemoryDto> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    const fromAi = origin.fromAi ?? Boolean(origin.agentRunId);
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const count = await tx.gameMemory.count({ where: { orgId, projectId } });
      if (count >= GAME_MEMORY_LIMIT) {
        throw new AppError(
          'conflict',
          `This game already has ${GAME_MEMORY_LIMIT} memories. Remove some first.`,
        );
      }
      const row = await tx.gameMemory.create({
        data: {
          id: uuidv7(),
          orgId,
          projectId,
          kind: input.kind,
          text: input.text,
          status: fromAi ? 'SUGGESTED' : 'KEPT',
          createdById: ctx.membership.userId,
          agentRunId: origin.agentRunId ?? null,
        },
      });
      const [dto] = await this.toDtos(tx, [row]);
      return dto as GameMemoryDto;
    });
  }

  async update(
    ctx: MembershipContext,
    projectId: string,
    memoryId: string,
    input: UpdateGameMemoryRequest,
  ): Promise<GameMemoryDto> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.gameMemory.findFirst({ where: { orgId, projectId, id: memoryId } });
      if (!existing) throw new AppError('not_found', NOT_FOUND);
      const row = await tx.gameMemory.update({
        where: { id: existing.id },
        // Editing a suggestion keeps it: a member has now written it.
        data: {
          ...(input.text !== undefined ? { text: input.text, status: 'KEPT' as const } : {}),
          ...(input.status ? { status: input.status } : {}),
        },
      });
      const [dto] = await this.toDtos(tx, [row]);
      return dto as GameMemoryDto;
    });
  }

  async remove(ctx: MembershipContext, projectId: string, memoryId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const deleted = await tx.gameMemory.deleteMany({ where: { orgId, projectId, id: memoryId } });
      if (deleted.count === 0) throw new AppError('not_found', NOT_FOUND);
    });
  }

  /** The memories the AI reads for a game, kept ones first. Runs as the member's run. */
  async forPrompt(orgId: string, projectId: string): Promise<PromptMemory[]> {
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.gameMemory.findMany({
        where: { orgId, projectId },
        // Kept before suggested (enum order is SUGGESTED, KEPT).
        orderBy: [{ status: 'desc' }, { createdAt: 'desc' }],
        take: 60,
        select: { kind: true, text: true, status: true },
      });
      return rows.map((row) => ({ kind: row.kind, text: row.text, kept: row.status === 'KEPT' }));
    });
  }

  private async toDtos(tx: TransactionClient, rows: Row[]): Promise<GameMemoryDto[]> {
    const users = await tx.user.findMany({
      where: { id: { in: [...new Set(rows.map((row) => row.createdById))] } },
      select: { id: true, displayName: true },
    });
    const names = new Map(users.map((user) => [user.id, user.displayName]));
    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      text: row.text,
      status: row.status,
      fromAi: row.agentRunId !== null || row.status === 'SUGGESTED',
      createdBy: { id: row.createdById, displayName: names.get(row.createdById) ?? FORMER_MEMBER },
      createdAt: row.createdAt.toISOString(),
    }));
  }

  private async assertProject(tx: TransactionClient, orgId: string, projectId: string) {
    const project = await tx.project.findFirst({
      where: { orgId, id: projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw new AppError('not_found', 'Experience not found.');
  }
}
