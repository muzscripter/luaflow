import {
  AppError,
  type MarketSavedGameDto,
  type MarketSavedIds,
  type MarketSavedResponse,
  type MarketWatchlistDto,
  type SaveMarketGameRequest,
  type UpdateMarketSaveRequest,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import type { Action } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import { cardDto } from './discovery.service.js';
import { percentChange } from './scoring.js';

const DAY_MS = 86_400_000;
const MAX_SAVES = 500;
const MAX_LISTS = 50;
const ALERT_LIMIT = 50;

export interface MarketAuthorizer {
  assertAllowed(ctx: MembershipContext, action: Action): Promise<void>;
}

const NOT_FOUND = 'That list was not found.';

/**
 * One member's saved Market games, named lists, notes and alerts. Rows carry the studio's org id
 * (row-level security) and the member's user id; nobody else in the studio sees them.
 */
export class MarketWatchService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: MarketAuthorizer,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  private async scope<R>(
    ctx: MembershipContext,
    fn: (tx: TransactionClient, userId: string) => Promise<R>,
  ): Promise<R> {
    await this.authorizer.assertAllowed(ctx, 'market.watch');
    return withTenant(this.db, ctx.org.id, (tx) => fn(tx, ctx.membership.userId));
  }

  async ids(ctx: MembershipContext): Promise<MarketSavedIds> {
    return this.scope(ctx, async (tx, userId) => {
      const saves = await tx.marketSave.findMany({
        where: { orgId: ctx.org.id, userId },
        select: { universeId: true },
      });
      const unread = await tx.marketAlert.count({
        where: { orgId: ctx.org.id, userId, readAt: null },
      });
      return { ids: saves.map((s) => s.universeId), unread };
    });
  }

  async saved(ctx: MembershipContext): Promise<MarketSavedResponse> {
    const now = this.clock();
    return this.scope(ctx, async (tx, userId) => {
      const orgId = ctx.org.id;
      const saves = await tx.marketSave.findMany({
        where: { orgId, userId },
        include: { universe: true },
        orderBy: { savedAt: 'desc' },
      });
      const lists = await tx.marketList.findMany({
        where: { orgId, userId },
        include: { items: { select: { universeId: true } } },
        orderBy: { createdAt: 'asc' },
      });
      const alerts = await tx.marketAlert.findMany({
        where: { orgId, userId },
        orderBy: { createdAt: 'desc' },
        take: ALERT_LIMIT,
      });
      const unread = await tx.marketAlert.count({ where: { orgId, userId, readAt: null } });
      const earliest = saves.reduce<Date | null>(
        (min, s) => (min === null || s.savedAt < min ? s.savedAt : min),
        null,
      );
      const daily = earliest
        ? await tx.marketDaily.findMany({
            where: {
              universeId: { in: saves.map((s) => s.universeId) },
              day: { gte: new Date(earliest.getTime() - 30 * DAY_MS) },
            },
            orderBy: { day: 'asc' },
          })
        : [];
      const listIds = new Map<string, string[]>();
      for (const l of lists) {
        for (const item of l.items) {
          listIds.set(item.universeId, [...(listIds.get(item.universeId) ?? []), l.id]);
        }
      }
      const names = new Map(saves.map((s) => [s.universeId, s.universe]));
      const saved: MarketSavedGameDto[] = saves
        .filter((s) => !s.universe.hiddenAt)
        .map((s) => {
          const since = s.savedAt.getTime() - 30 * DAY_MS;
          const game = cardDto(s.universe, now);
          const byAvg = percentChange(s.universe.avg7, s.avg7AtSave);
          return {
            game,
            savedAt: s.savedAt.toISOString(),
            playingAtSave: s.playingAtSave,
            avg7AtSave: s.avg7AtSave,
            visitsAtSave: s.visitsAtSave === null ? null : Number(s.visitsAtSave),
            changeSinceSave: byAvg ?? percentChange(game.playing, s.playingAtSave),
            note: s.note,
            alerts: s.alerts,
            listIds: listIds.get(s.universeId) ?? [],
            daily: daily
              .filter((d) => d.universeId === s.universeId && d.day.getTime() >= since)
              .map((d) => ({
                day: d.day.toISOString().slice(0, 10),
                avg: Math.round(d.avg * 10) / 10,
                peak: d.peak,
                low: d.low,
              })),
          };
        });
      return {
        saved,
        lists: lists.map((l): MarketWatchlistDto => ({
          id: l.id,
          name: l.name,
          games: l.items.length,
          createdAt: l.createdAt.toISOString(),
        })),
        alerts: alerts.map((a) => {
          const u = names.get(a.universeId);
          return {
            id: a.id,
            universeId: a.universeId,
            gameName: u?.name ?? 'Removed game',
            iconUrl: u?.iconUrl ?? null,
            kind: a.kind as 'spike' | 'drop' | 'peak' | 'milestone',
            message: a.message,
            createdAt: a.createdAt.toISOString(),
            read: a.readAt !== null,
          };
        }),
        unread,
      };
    });
  }

  async save(ctx: MembershipContext, body: SaveMarketGameRequest): Promise<void> {
    await this.scope(ctx, async (tx, userId) => {
      const orgId = ctx.org.id;
      const u = await tx.marketUniverse.findFirst({
        where: { universeId: body.universeId, hiddenAt: null },
      });
      if (!u) throw new AppError('not_found', 'This experience is not tracked.');
      const count = await tx.marketSave.count({ where: { orgId, userId } });
      if (count >= MAX_SAVES) {
        throw new AppError('validation_failed', `You can save up to ${MAX_SAVES} games.`);
      }
      await tx.marketSave.upsert({
        where: { orgId_userId_universeId: { orgId, userId, universeId: u.universeId } },
        create: {
          orgId,
          userId,
          universeId: u.universeId,
          playingAtSave: u.playing,
          avg7AtSave: u.avg7,
          visitsAtSave: u.visits,
        },
        update: {},
      });
      if (body.listId) await this.addToList(tx, orgId, userId, body.listId, u.universeId);
    });
  }

  async unsave(ctx: MembershipContext, universeId: string): Promise<void> {
    await this.scope(ctx, async (tx, userId) => {
      const orgId = ctx.org.id;
      await tx.marketSave.deleteMany({ where: { orgId, userId, universeId } });
      const lists = await tx.marketList.findMany({
        where: { orgId, userId },
        select: { id: true },
      });
      await tx.marketListItem.deleteMany({
        where: { orgId, universeId, listId: { in: lists.map((l) => l.id) } },
      });
    });
  }

  async update(
    ctx: MembershipContext,
    universeId: string,
    body: UpdateMarketSaveRequest,
  ): Promise<void> {
    await this.scope(ctx, async (tx, userId) => {
      const updated = await tx.marketSave.updateMany({
        where: { orgId: ctx.org.id, userId, universeId },
        data: {
          ...(body.note !== undefined ? { note: body.note || null } : {}),
          ...(body.alerts !== undefined ? { alerts: body.alerts } : {}),
        },
      });
      if (updated.count === 0) throw new AppError('not_found', 'That game is not saved.');
    });
  }

  async createList(ctx: MembershipContext, name: string): Promise<MarketWatchlistDto> {
    return this.scope(ctx, async (tx, userId) => {
      const orgId = ctx.org.id;
      if ((await tx.marketList.count({ where: { orgId, userId } })) >= MAX_LISTS) {
        throw new AppError('validation_failed', `You can have up to ${MAX_LISTS} lists.`);
      }
      if (await tx.marketList.findFirst({ where: { orgId, userId, name } })) {
        throw new AppError('conflict', 'You already have a list with that name.');
      }
      const list = await tx.marketList.create({ data: { id: uuidv7(), orgId, userId, name } });
      return { id: list.id, name: list.name, games: 0, createdAt: list.createdAt.toISOString() };
    });
  }

  private async ownList(tx: TransactionClient, orgId: string, userId: string, listId: string) {
    const list = await tx.marketList.findFirst({ where: { orgId, userId, id: listId } });
    if (!list) throw new AppError('not_found', NOT_FOUND);
    return list;
  }

  async renameList(ctx: MembershipContext, listId: string, name: string): Promise<void> {
    await this.scope(ctx, async (tx, userId) => {
      const orgId = ctx.org.id;
      await this.ownList(tx, orgId, userId, listId);
      const clash = await tx.marketList.findFirst({
        where: { orgId, userId, name, id: { not: listId } },
      });
      if (clash) throw new AppError('conflict', 'You already have a list with that name.');
      await tx.marketList.update({ where: { id: listId }, data: { name } });
    });
  }

  async deleteList(ctx: MembershipContext, listId: string): Promise<void> {
    await this.scope(ctx, async (tx, userId) => {
      await this.ownList(tx, ctx.org.id, userId, listId);
      await tx.marketList.delete({ where: { id: listId } });
    });
  }

  private async addToList(
    tx: TransactionClient,
    orgId: string,
    userId: string,
    listId: string,
    universeId: string,
  ) {
    await this.ownList(tx, orgId, userId, listId);
    await tx.marketListItem.upsert({
      where: { orgId_listId_universeId: { orgId, listId, universeId } },
      create: { orgId, listId, universeId },
      update: {},
    });
  }

  /** Adds a game to a list, saving it first so list games are always followed. */
  async addListItem(ctx: MembershipContext, listId: string, universeId: string): Promise<void> {
    await this.save(ctx, { universeId, listId });
  }

  async removeListItem(ctx: MembershipContext, listId: string, universeId: string): Promise<void> {
    await this.scope(ctx, async (tx, userId) => {
      await this.ownList(tx, ctx.org.id, userId, listId);
      await tx.marketListItem.deleteMany({ where: { orgId: ctx.org.id, listId, universeId } });
    });
  }

  async markAlertsRead(ctx: MembershipContext): Promise<void> {
    await this.scope(ctx, async (tx, userId) => {
      await tx.marketAlert.updateMany({
        where: { orgId: ctx.org.id, userId, readAt: null },
        data: { readAt: this.clock() },
      });
    });
  }
}
