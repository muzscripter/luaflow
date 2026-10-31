import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type ExperienceCandidateDto,
  type ExperienceCandidateListDto,
  type ExperienceCandidateStatusDto,
  type ExperienceSetupStepDto,
  type ProjectDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type ExperienceCandidate } from '@luaflow/db';
import { canSeeGame, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { Authorizer } from './authorizer.js';
import type { ProjectsService } from './projects.service.js';

/** Public facts about a Roblox game. Implemented over Roblox's public endpoints. */
export interface RobloxGameInfo {
  universeId: string;
  name: string;
  iconUrl: string | null;
}

export interface GameLookup {
  /** The game a place belongs to, or null when Roblox doesn't say (unpublished, offline). */
  universeOfPlace(placeId: string): Promise<string | null>;
  /** Name and icon, or null when Roblox doesn't answer. */
  game(universeId: string): Promise<RobloxGameInfo | null>;
}

export interface ProposeInput {
  source: 'STUDIO' | 'MCP';
  /** The Studio connection's label or the AI tool's token label. */
  sourceLabel: string;
  placeId: string | null;
  universeId: string | null;
  /** The place name Studio reports, or the name an AI tool suggests. Roblox's own name wins. */
  name: string | null;
}

/** What happened to a proposal: already in the studio, a waiting candidate, or nothing to add. */
export type ProposeResult =
  | { kind: 'existing'; project: { id: string; name: string } }
  | { kind: 'candidate'; candidate: ExperienceCandidateDto }
  | { kind: 'dismissed' }
  | { kind: 'unpublished' };

export interface ExperienceCandidatesOptions {
  clock?: () => Date;
  /** Pending candidates kept per studio; the oldest are dropped. */
  maxPending?: number;
}

const NOT_FOUND = 'That suggestion was not found.';
const STEP_LABEL: Record<ExperienceSetupStepDto['key'], string> = {
  studio: 'Studio connected',
  mcp: 'AI tool connected',
  place: 'Place ID found',
  universe: 'Game found',
  details: 'Name and icon from Roblox',
};

/**
 * Experiences shipLua noticed (Studio has a place open, an AI tool named one) but nobody has added.
 * Proposals only ever create a candidate; a member with project.create accepts it, which creates the
 * experience. Steps are recorded as the server does them, so the website can show real progress.
 */
export class ExperienceCandidatesService {
  private readonly clock: () => Date;
  private readonly maxPending: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: Authorizer,
    private readonly projects: ProjectsService,
    private readonly games: GameLookup,
    options: ExperienceCandidatesOptions = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.maxPending = options.maxPending ?? 20;
  }

  /**
   * Called for a connected Studio or an AI tool. The caller has already authenticated `ctx`; any
   * member who can read the studio may propose, since proposing changes nothing by itself.
   */
  async propose(ctx: MembershipContext, input: ProposeInput): Promise<ProposeResult> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    const orgId = ctx.org.id;
    const steps: ExperienceSetupStepDto[] = [];
    const step = (
      key: ExperienceSetupStepDto['key'],
      state: ExperienceSetupStepDto['state'],
      detail: string | null = null,
    ) => steps.push({ key, label: STEP_LABEL[key], state, at: this.clock().toISOString(), detail });

    step(input.source === 'STUDIO' ? 'studio' : 'mcp', 'done', input.sourceLabel);
    const placeId = input.placeId && input.placeId !== '0' ? input.placeId : null;
    let universeId = input.universeId && input.universeId !== '0' ? input.universeId : null;
    if (!placeId && !universeId) {
      return { kind: 'unpublished' };
    }
    if (placeId) step('place', 'done', placeId);
    if (!universeId && placeId) {
      universeId = await this.games.universeOfPlace(placeId).catch(() => null);
    }
    if (!universeId) {
      step('universe', 'failed', 'Roblox has no published game for this place yet.');
    } else {
      step('universe', 'done', universeId);
      const existing = await this.projectFor(orgId, universeId);
      if (existing) {
        return { kind: 'existing', project: existing };
      }
    }
    const info = universeId ? await this.games.game(universeId).catch(() => null) : null;
    if (universeId) {
      step(
        'details',
        info ? 'done' : 'failed',
        info ? info.name : 'Roblox did not answer; using the name from Studio.',
      );
    }
    const name = (info?.name ?? input.name ?? 'Untitled experience').slice(0, 100);

    return withTenant(this.db, orgId, async (tx) => {
      // One candidate per game: a repeat proposal refreshes it instead of stacking up.
      const same = await tx.experienceCandidate.findFirst({
        where: {
          orgId,
          ...(universeId
            ? { universeId: BigInt(universeId) }
            : { placeId: BigInt(placeId!), universeId: null }),
        },
        orderBy: { createdAt: 'desc' },
      });
      if (same?.status === 'DISMISSED') {
        return { kind: 'dismissed' } as const;
      }
      if (same && same.status === 'PENDING') {
        const row = await tx.experienceCandidate.update({
          where: { id: same.id },
          data: {
            name,
            iconUrl: info?.iconUrl ?? same.iconUrl,
            steps,
            sourceLabel: input.sourceLabel.slice(0, 100),
            placeId: placeId ? BigInt(placeId) : same.placeId,
          },
        });
        return { kind: 'candidate', candidate: toDto(row, null) } as const;
      }
      const pending = await tx.experienceCandidate.findMany({
        where: { orgId, status: 'PENDING' },
        orderBy: { updatedAt: 'desc' },
        select: { id: true },
        skip: this.maxPending - 1,
      });
      if (pending.length > 0) {
        await tx.experienceCandidate.deleteMany({
          where: { id: { in: pending.map((p) => p.id) } },
        });
      }
      const row = await tx.experienceCandidate.create({
        data: {
          id: uuidv7(),
          orgId,
          source: input.source,
          sourceLabel: input.sourceLabel.slice(0, 100),
          placeId: placeId ? BigInt(placeId) : null,
          universeId: universeId ? BigInt(universeId) : null,
          name,
          iconUrl: info?.iconUrl ?? null,
          steps,
          proposedById: ctx.membership.userId,
        },
      });
      return { kind: 'candidate', candidate: toDto(row, null) } as const;
    });
  }

  async list(
    ctx: MembershipContext,
    status?: ExperienceCandidateStatusDto,
  ): Promise<ExperienceCandidateListDto> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.experienceCandidate.findMany({
        where: { orgId, ...(status ? { status: status.toUpperCase() as Status } : {}) },
        orderBy: { updatedAt: 'desc' },
        take: 50,
      });
      const universes = rows.flatMap((row) => (row.universeId ? [row.universeId] : []));
      const projects = universes.length
        ? await tx.project.findMany({
            where: { orgId, deletedAt: null, robloxUniverseId: { in: universes } },
            select: { id: true, robloxUniverseId: true },
          })
        : [];
      const byUniverse = new Map(
        projects
          .filter((p) => canSeeGame(ctx, p.id))
          .map((p) => [String(p.robloxUniverseId), p.id]),
      );
      return {
        items: rows
          .filter((row) => row.projectId === null || canSeeGame(ctx, row.projectId))
          .map((row) =>
            toDto(row, row.universeId ? (byUniverse.get(String(row.universeId)) ?? null) : null),
          ),
      };
    });
  }

  /** Adds the experience, or links the one already there. Needs project.create. */
  async accept(
    ctx: MembershipContext,
    candidateId: string,
    request: RequestMeta,
  ): Promise<ProjectDto> {
    await this.authorizer.assertAllowed(ctx, 'project.create', {}, request);
    const orgId = ctx.org.id;
    const row = await this.pending(orgId, candidateId);
    if (!row.universeId) {
      throw new AppError(
        'conflict',
        'This place is not published yet. Publish it once in Studio, then add it.',
      );
    }
    const universeId = String(row.universeId);
    const existing = await this.projectFor(orgId, universeId);
    let project: ProjectDto;
    if (existing) {
      project = await this.projects.get(ctx, existing.id);
    } else {
      try {
        project = await this.projects.create(
          ctx,
          { name: row.name, robloxUniverseId: universeId },
          request,
          { via: row.source, label: row.sourceLabel },
        );
      } catch (error) {
        // Someone added it in the meantime.
        const raced = await this.projectFor(orgId, universeId);
        if (!(error instanceof AppError && error.code === 'conflict') || !raced) throw error;
        project = await this.projects.get(ctx, raced.id);
      }
    }
    await this.decide(ctx, row.id, 'ACCEPTED', project.id);
    await this.audit.record({
      orgId,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'experience_candidate.accepted',
      targetType: 'project',
      targetId: project.id,
      metadata: { candidateId: row.id, source: row.source },
      request,
    });
    return project;
  }

  async dismiss(ctx: MembershipContext, candidateId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'project.create', {}, request);
    const row = await this.pending(ctx.org.id, candidateId);
    await this.decide(ctx, row.id, 'DISMISSED', null);
    await this.audit.record({
      orgId: ctx.org.id,
      actor: { type: 'USER', userId: ctx.membership.userId },
      action: 'experience_candidate.dismissed',
      targetType: 'experience_candidate',
      targetId: row.id,
      request,
    });
  }

  private async pending(orgId: string, candidateId: string): Promise<ExperienceCandidate> {
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.experienceCandidate.findFirst({ where: { id: candidateId, orgId, status: 'PENDING' } }),
    );
    if (!row) throw new AppError('not_found', NOT_FOUND);
    return row;
  }

  private async decide(
    ctx: MembershipContext,
    id: string,
    status: 'ACCEPTED' | 'DISMISSED',
    projectId: string | null,
  ): Promise<void> {
    const orgId = ctx.org.id;
    const { count } = await withTenant(this.db, orgId, (tx) =>
      tx.experienceCandidate.updateMany({
        where: { id, orgId, status: 'PENDING' },
        data: { status, projectId, decidedById: ctx.membership.userId, decidedAt: this.clock() },
      }),
    );
    if (count !== 1) throw new AppError('not_found', NOT_FOUND);
  }

  private projectFor(orgId: string, universeId: string) {
    return this.projects.findByUniverse(orgId, universeId);
  }
}

type Status = ExperienceCandidate['status'];

function toDto(row: ExperienceCandidate, existingProjectId: string | null): ExperienceCandidateDto {
  return {
    id: row.id,
    placeId: row.placeId?.toString() ?? null,
    universeId: row.universeId?.toString() ?? null,
    name: row.name,
    iconUrl: row.iconUrl,
    source: row.source === 'STUDIO' ? 'studio' : 'mcp',
    sourceLabel: row.sourceLabel,
    status: row.status.toLowerCase() as ExperienceCandidateDto['status'],
    steps: Array.isArray(row.steps) ? (row.steps as unknown as ExperienceSetupStepDto[]) : [],
    unpublished: row.universeId === null,
    projectId: row.projectId,
    existingProjectId: row.status === 'PENDING' ? existingProjectId : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
