import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  DEFAULT_FEEDBACK_RETENTION_DAYS,
  type GameFeedbackItemDto,
  type GameFeedbackListDto,
  type GameFeedbackQuery,
  type GameFeedbackSettings,
  type GameFeedbackStatusDto,
  type GameFeedbackThemesDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { assertGame, type MembershipContext } from '@luaflow/orgs';
import { ensureSettings } from '../ingest/ingest.service.js';
import type { AnalyticsAuthorizer } from '../ingest/sdk.service.js';
import { feedbackTerms } from './themes.js';

/** Items read for themes: enough for counts to mean something, small enough to stay fast. */
const THEME_SAMPLE = 2000;
const THEME_RECENT = 40;

const averageOf = (values: number[]) =>
  values.length === 0
    ? null
    : Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;

const DAY = 86_400_000;
const PROJECT_NOT_FOUND = 'That experience was not found.';
const FEEDBACK_NOT_FOUND = 'That feedback was not found.';

type Row = {
  id: string;
  status: GameFeedbackStatusDto;
  environment: 'LIVE' | 'TEST';
  category: string;
  rating: number | null;
  body: string;
  playerKey: string;
  build: string | null;
  placeVersion: number | null;
  platform: string | null;
  country: string | null;
  properties: unknown;
  occurredAt: Date;
  receivedAt: Date;
};

const toDto = (row: Row, retentionDays: number): GameFeedbackItemDto => ({
  id: row.id,
  status: row.status,
  environment: row.environment,
  category: row.category,
  rating: row.rating,
  body: row.body,
  player: row.playerKey.slice(0, 8),
  build: row.build,
  placeVersion: row.placeVersion,
  platform: row.platform,
  country: row.country,
  properties: (row.properties as Record<string, unknown> | null) ?? null,
  occurredAt: row.occurredAt.toISOString(),
  receivedAt: row.receivedAt.toISOString(),
  deletesAt: new Date(row.receivedAt.getTime() + retentionDays * DAY).toISOString(),
});

/**
 * The in-game feedback inbox: what players wrote in the game's own UI. Members triage it
 * (new, reviewed, archived); the maintenance sweep deletes items after the experience's
 * feedback retention. Players appear only as an 8-character pseudonymous key.
 */
export class GameFeedbackService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: AnalyticsAuthorizer,
    private readonly audit: AuditLogService,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async list(
    ctx: MembershipContext,
    projectId: string,
    query: GameFeedbackQuery,
  ): Promise<GameFeedbackListDto> {
    await this.authorizer.assertAllowed(ctx, 'feedback.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const retentionDays = await this.retentionDays(tx, orgId, projectId);
      const scope = {
        orgId,
        projectId,
        ...(query.environment ? { environment: query.environment } : {}),
      };
      const rows = await tx.playerFeedback.findMany({
        where: {
          ...scope,
          status: query.status,
          ...(query.category ? { category: query.category } : {}),
          ...(query.before ? { id: { lt: query.before } } : {}),
        },
        orderBy: { id: 'desc' },
        take: query.limit + 1,
      });
      const byStatus = await tx.playerFeedback.groupBy({
        by: ['status'],
        where: scope,
        _count: { _all: true },
      });
      const categories = await tx.playerFeedback.groupBy({
        by: ['category'],
        where: { ...scope, status: query.status },
        _count: { _all: true },
        orderBy: { _count: { category: 'desc' } },
        take: 20,
      });
      const rating = await tx.playerFeedback.aggregate({
        where: {
          orgId,
          projectId,
          environment: 'LIVE',
          rating: { not: null },
          receivedAt: { gte: new Date(this.clock().getTime() - 30 * DAY) },
        },
        _avg: { rating: true },
      });
      const count = (status: GameFeedbackStatusDto) =>
        byStatus.find((s) => s.status === status)?._count._all ?? 0;
      return {
        items: rows.slice(0, query.limit).map((row) => toDto(row, retentionDays)),
        hasMore: rows.length > query.limit,
        counts: { NEW: count('NEW'), REVIEWED: count('REVIEWED'), ARCHIVED: count('ARCHIVED') },
        categories: categories.map((c) => ({ category: c.category, count: c._count._all })),
        averageRating:
          rating._avg.rating === null ? null : Math.round(rating._avg.rating * 10) / 10,
        retentionDays,
      };
    });
  }

  /** What live players keep raising over the last `days` days: categories, repeated terms, recent items. */
  async themes(
    ctx: MembershipContext,
    projectId: string,
    days: number,
  ): Promise<GameFeedbackThemesDto> {
    await this.authorizer.assertAllowed(ctx, 'feedback.read');
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const rows = await tx.playerFeedback.findMany({
        where: {
          orgId,
          projectId,
          environment: 'LIVE',
          status: { not: 'ARCHIVED' },
          occurredAt: { gte: new Date(this.clock().getTime() - days * DAY) },
        },
        orderBy: { occurredAt: 'desc' },
        take: THEME_SAMPLE,
        select: { category: true, rating: true, body: true, occurredAt: true },
      });
      const byCategory = new Map<string, { count: number; ratings: number[] }>();
      for (const row of rows) {
        const entry = byCategory.get(row.category) ?? { count: 0, ratings: [] };
        entry.count++;
        if (row.rating !== null) entry.ratings.push(row.rating);
        byCategory.set(row.category, entry);
      }
      return {
        days,
        total: rows.length,
        averageRating: averageOf(rows.flatMap((row) => (row.rating === null ? [] : [row.rating]))),
        categories: [...byCategory.entries()]
          .sort((a, b) => b[1].count - a[1].count)
          .slice(0, 20)
          .map(([category, entry]) => ({
            category,
            count: entry.count,
            averageRating: averageOf(entry.ratings),
          })),
        terms: feedbackTerms(rows),
        recent: rows.slice(0, THEME_RECENT).map((row) => ({
          category: row.category,
          rating: row.rating,
          body: row.body.slice(0, 240),
          occurredAt: row.occurredAt.toISOString(),
        })),
      };
    });
  }

  async setStatus(
    ctx: MembershipContext,
    projectId: string,
    feedbackId: string,
    status: GameFeedbackStatusDto,
    request: RequestMeta,
  ): Promise<GameFeedbackItemDto> {
    await this.authorizer.assertAllowed(ctx, 'feedback.write', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.playerFeedback.findFirst({
        where: { orgId, projectId, id: feedbackId },
        select: { id: true },
      });
      if (!existing) throw new AppError('not_found', FEEDBACK_NOT_FOUND);
      const row = await tx.playerFeedback.update({
        where: { id: existing.id },
        data:
          status === 'NEW'
            ? { status, reviewedAt: null, reviewedById: null }
            : { status, reviewedAt: this.clock(), reviewedById: ctx.membership.userId },
      });
      return toDto(row, await this.retentionDays(tx, orgId, projectId));
    });
  }

  async remove(
    ctx: MembershipContext,
    projectId: string,
    feedbackId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'feedback.write', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const deleted = await tx.playerFeedback.deleteMany({
        where: { orgId, projectId, id: feedbackId },
      });
      if (deleted.count === 0) throw new AppError('not_found', FEEDBACK_NOT_FOUND);
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'analytics.feedback.deleted',
          targetType: 'player_feedback',
          targetId: feedbackId,
          metadata: { projectId },
          request,
        },
        tx,
      );
    });
  }

  async setRetention(
    ctx: MembershipContext,
    projectId: string,
    input: GameFeedbackSettings,
    request: RequestMeta,
  ): Promise<{ retentionDays: number }> {
    await this.authorizer.assertAllowed(ctx, 'analytics.sdk.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.assertProject(tx, orgId, projectId);
      const before = await this.retentionDays(tx, orgId, projectId);
      await ensureSettings(tx, orgId, projectId);
      await tx.analyticsSettings.update({
        where: { orgId_projectId: { orgId, projectId } },
        data: { feedbackRetentionDays: input.retentionDays },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'analytics.feedback_retention.changed',
          targetType: 'project',
          targetId: projectId,
          metadata: { from: before, to: input.retentionDays },
          request,
        },
        tx,
      );
      return { retentionDays: input.retentionDays };
    });
  }

  private async retentionDays(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
  ): Promise<number> {
    const settings = await tx.analyticsSettings.findUnique({
      where: { orgId_projectId: { orgId, projectId } },
      select: { feedbackRetentionDays: true },
    });
    return settings?.feedbackRetentionDays ?? DEFAULT_FEEDBACK_RETENTION_DAYS;
  }

  private async assertProject(tx: TransactionClient, orgId: string, projectId: string) {
    const project = await tx.project.findFirst({
      where: { orgId, id: projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) throw new AppError('not_found', PROJECT_NOT_FOUND);
  }
}
