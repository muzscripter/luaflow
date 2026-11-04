import {
  AppError,
  HomePinSchema,
  type HomePinDto,
  type MemberLayoutDto,
  type UpdateMemberLayoutRequest,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { canSeeGame, type MembershipContext } from '@luaflow/orgs';
import type { LibraryAuthorizer } from './library.service.js';

type Range = NonNullable<MemberLayoutDto['range']>;
const RANGES: readonly string[] = ['7d', '14d', '28d', '90d'];

/**
 * One member's own layout in one studio: Home pins, familiarity with Roblox analytics, density
 * and the range game pages open on. Pins are checked on write (the game or agent must be one
 * the member can see) and again on read, so a deleted game's pin quietly disappears.
 */
export class MemberLayoutService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: LibraryAuthorizer,
  ) {}

  async get(ctx: MembershipContext): Promise<MemberLayoutDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const row = await tx.memberLayout.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
      });
      const pins = parsePins(row?.homePins);
      return {
        homePins: await visiblePins(tx, ctx, pins),
        familiarity: asFamiliarity(row?.familiarity),
        familiarityAsked: row?.familiarityAsked ?? false,
        density: row?.density === 'compact' ? 'compact' : 'roomy',
        range: row?.range && RANGES.includes(row.range) ? (row.range as Range) : null,
      };
    });
  }

  async update(ctx: MembershipContext, input: UpdateMemberLayoutRequest): Promise<MemberLayoutDto> {
    await this.authorizer.assertAllowed(ctx, 'org.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    await withTenant(this.db, orgId, async (tx) => {
      let homePins: HomePinDto[] | undefined;
      if (input.homePins) {
        homePins = dedupe(input.homePins);
        const visible = await visiblePins(tx, ctx, homePins);
        if (visible.length !== homePins.length) {
          throw new AppError('not_found', 'That game or agent was not found.');
        }
      }
      const data = {
        ...(homePins ? { homePins } : {}),
        ...(input.familiarity !== undefined
          ? { familiarity: input.familiarity, familiarityAsked: true }
          : {}),
        ...(input.density ? { density: input.density } : {}),
        ...(input.range !== undefined ? { range: input.range } : {}),
      };
      await tx.memberLayout.upsert({
        where: { orgId_userId: { orgId, userId } },
        create: { orgId, userId, ...data },
        update: data,
      });
    });
    return this.get(ctx);
  }
}

function parsePins(value: unknown): HomePinDto[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const pin = HomePinSchema.safeParse(item);
    return pin.success ? [pin.data] : [];
  });
}

const key = (pin: HomePinDto) =>
  pin.kind === 'metric' ? `m:${pin.projectId}:${pin.metric}` : `a:${pin.agentId}`;

function dedupe(pins: HomePinDto[]): HomePinDto[] {
  const seen = new Set<string>();
  return pins.filter((pin) => {
    const k = key(pin);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The pins whose game or agent still exists in this studio and is one the member can see. */
async function visiblePins(
  tx: TransactionClient,
  ctx: MembershipContext,
  pins: HomePinDto[],
): Promise<HomePinDto[]> {
  if (pins.length === 0) return [];
  const orgId = ctx.org.id;
  const projectIds = [...new Set(pins.flatMap((p) => (p.kind === 'metric' ? [p.projectId] : [])))];
  const agentIds = [...new Set(pins.flatMap((p) => (p.kind === 'agent' ? [p.agentId] : [])))];
  const [projects, agents] = await Promise.all([
    projectIds.length
      ? tx.project.findMany({
          where: { orgId, id: { in: projectIds }, deletedAt: null },
          select: { id: true },
        })
      : [],
    agentIds.length
      ? tx.agent.findMany({ where: { orgId, id: { in: agentIds } }, select: { id: true } })
      : [],
  ]);
  const games = new Set(projects.map((p) => p.id).filter((id) => canSeeGame(ctx, id)));
  const agentSet = new Set(agents.map((a) => a.id));
  return pins.filter((p) =>
    p.kind === 'metric' ? games.has(p.projectId) : agentSet.has(p.agentId),
  );
}

function asFamiliarity(value: string | null | undefined): MemberLayoutDto['familiarity'] {
  return value === 'new' || value === 'some' || value === 'pro' ? value : null;
}
