import type { GameStoreDto, StoreSectionDto } from '@luaflow/contracts';
import {
  RobloxApiError,
  type RobloxCredential,
  type RobloxPort,
  type StoreItemPage,
} from '@luaflow/connections';
import { withTenant, type Capability, type DatabaseClient } from '@luaflow/db';
import { AppError } from '@luaflow/contracts';
import type { MembershipContext } from '@luaflow/orgs';
import type { HealthAuthorizer, HealthCredentials } from './health.service.js';

export interface StoreServiceOptions {
  roblox: RobloxPort | null;
  credentials: HealthCredentials | null;
  clock?: () => Date;
}

/** Roblox allows 10 list calls a second per grant; a page view reuses a read this recent. */
const CACHE_MS = 5 * 60_000;
/** "Read again" within this window of the last read reuses it. */
const MIN_REFRESH_MS = 30_000;
const MAX_CACHED = 500;

type Kind = 'gamePasses' | 'developerProducts';

const KINDS: { kind: Kind; capability: Capability; noun: string; scope: string }[] = [
  {
    kind: 'gamePasses',
    capability: 'GAME_PASS_READ',
    noun: 'game passes',
    scope: 'game-pass:read',
  },
  {
    kind: 'developerProducts',
    capability: 'DEVELOPER_PRODUCT_READ',
    noun: 'developer products',
    scope: 'developer-product:read',
  },
];

const section = (
  state: StoreSectionDto['state'],
  detail: string,
  page?: StoreItemPage,
): StoreSectionDto => ({
  state,
  detail,
  items: page?.items ?? [],
  truncated: page?.truncated ?? false,
});

/**
 * A game's game passes and developer products, read live from Roblox's creator list endpoints
 * with the connection the person approved. Read-only: shipLua never changes a price or an item.
 * Nothing is stored in the database; a short in-memory copy keeps page views inside Roblox's
 * rate limit.
 */
export class StoreService {
  private readonly clock: () => Date;
  private readonly cache = new Map<string, { at: number; value: GameStoreDto }>();

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly options: StoreServiceOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async list(
    ctx: MembershipContext,
    projectId: string,
    { refresh }: { refresh: boolean } = { refresh: false },
  ): Promise<GameStoreDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const state = await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
      });
      if (!project) {
        throw new AppError('not_found', 'Experience not found.');
      }
      const ready = await tx.capabilityStatus.findMany({
        where: {
          orgId,
          projectId,
          capability: { in: KINDS.map((k) => k.capability) },
          state: 'AVAILABLE',
        },
        orderBy: { checkedAt: 'desc' },
        include: { connection: { select: { isMock: true } } },
      });
      const linked = await tx.projectConnection.count({ where: { orgId, projectId } });
      return { universeId: project.robloxUniverseId?.toString() ?? null, ready, linked };
    });

    // Keyed by org too, so one studio's copy can never answer another's request.
    const key = `${orgId}:${projectId}`;
    const now = this.clock().getTime();
    const cached = this.cache.get(key);
    if (
      cached &&
      state.ready.length > 0 &&
      now - cached.at < (refresh ? MIN_REFRESH_MS : CACHE_MS)
    ) {
      return cached.value;
    }

    const { roblox, credentials } = this.options;
    let isMock = false;
    let readAny = false;
    const sections = {} as Record<Kind, StoreSectionDto>;
    for (const { kind, capability, noun, scope } of KINDS) {
      if (state.universeId === null) {
        sections[kind] = section(
          'needs_universe',
          `Add the Roblox universe ID in this game’s settings to list its ${noun}.`,
        );
        continue;
      }
      const grant = state.ready.find((r) => r.capability === capability);
      if (!grant || !roblox || !credentials) {
        sections[kind] =
          state.linked > 0 || grant
            ? section(
                'needs_scope',
                `The linked Roblox connection cannot read ${noun}. Reconnect Roblox and leave “${scope}” on for this game.`,
              )
            : section(
                'needs_connection',
                `Connect Roblox on Integrations and link it to this game to list its ${noun}.`,
              );
        continue;
      }
      const universeId = state.universeId;
      try {
        const credential = await credentials.getAccessCredential(orgId, grant.connectionId);
        const page = await credential.use((c: RobloxCredential) =>
          kind === 'gamePasses'
            ? roblox.listGamePasses(c, universeId)
            : roblox.listDeveloperProducts(c, universeId),
        );
        readAny = true;
        isMock ||= grant.connection.isMock || roblox.isMock;
        sections[kind] = section('ready', `Read from Roblox with ${scope}.`, page);
      } catch (error) {
        sections[kind] = section(
          'error',
          error instanceof RobloxApiError || error instanceof AppError
            ? error.message
            : `Roblox did not return the ${noun}. Try again shortly.`,
        );
      }
    }

    const value: GameStoreDto = {
      gamePasses: sections.gamePasses,
      developerProducts: sections.developerProducts,
      fetchedAt: readAny ? new Date(now).toISOString() : null,
      isMock,
    };
    const failed = KINDS.some(({ kind }) => sections[kind].state === 'error');
    if (readAny && !failed) {
      if (this.cache.size >= MAX_CACHED) {
        const oldest = this.cache.keys().next().value;
        if (oldest !== undefined) this.cache.delete(oldest);
      }
      this.cache.set(key, { at: now, value });
    }
    return value;
  }
}
