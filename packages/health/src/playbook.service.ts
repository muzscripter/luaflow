import {
  AppError,
  type PlaybookAnswerValueDto,
  type PlaybookCheckDto,
  type SetPlaybookAnswerRequest,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import { assertGame, type MembershipContext } from '@luaflow/orgs';
import { PLAYBOOK_ANSWER_IDS, PLAYBOOK_NOTE, checkGame } from '@luaflow/playbook';
import type { HealthAuthorizer } from './health.service.js';
import type { InsightsService } from './insights.service.js';
import { metricRef } from './insights.js';

const KNOWN = new Set<string>(PLAYBOOK_ANSWER_IDS);

/**
 * The playbook check for one game: its stored Roblox numbers and the team's answers about the
 * game, compared with @luaflow/playbook. It reads what ShipLua already stored and never asks
 * Roblox; ideas the team marked as not a fit are left out.
 */
export class PlaybookService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly insights: Pick<InsightsService, 'overview'>,
  ) {}

  async check(ctx: MembershipContext, projectId: string): Promise<PlaybookCheckDto> {
    assertGame(ctx, projectId);
    const overview = await this.insights.overview(ctx, projectId);
    const answers = await this.answers(ctx.org.id, projectId);
    const medians = new Map(
      overview.benchmarks.map((b) => [
        b.metric,
        b.percentiles.find((p) => p.percentile === '50')?.value ?? null,
      ]),
    );
    const result = checkGame({
      metrics: overview.metrics.map((m) => ({
        metric: m.metric,
        label: m.label,
        unit: m.unit,
        better: m.better,
        recent: m.recent,
        days: m.points.length,
        median: medians.get(m.metric) ?? null,
      })),
      answers,
    });
    return {
      project: overview.project,
      availability: overview.availability,
      isMock: overview.isMock,
      ...result,
      measured: result.measured.map((m) => ({ ...m, ref: metricRef(projectId, m.metric) })),
      answers,
      note: PLAYBOOK_NOTE,
    };
  }

  /** Records one answer about the game, or clears it. */
  async answer(
    ctx: MembershipContext,
    projectId: string,
    input: SetPlaybookAnswerRequest,
  ): Promise<PlaybookCheckDto> {
    assertGame(ctx, projectId);
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    if (!KNOWN.has(input.itemId))
      throw new AppError('validation_failed', 'Unknown playbook question.');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
        select: { id: true },
      });
      if (!project) throw new AppError('not_found', 'Experience not found.');
      const key = { orgId_projectId_itemId: { orgId, projectId, itemId: input.itemId } };
      if (input.answer === null) {
        await tx.playbookAnswer.deleteMany({ where: { orgId, projectId, itemId: input.itemId } });
      } else {
        await tx.playbookAnswer.upsert({
          where: key,
          create: {
            orgId,
            projectId,
            itemId: input.itemId,
            answer: input.answer,
            updatedById: ctx.membership.userId,
          },
          update: { answer: input.answer, updatedById: ctx.membership.userId },
        });
      }
    });
    return this.check(ctx, projectId);
  }

  private async answers(
    orgId: string,
    projectId: string,
  ): Promise<Record<string, PlaybookAnswerValueDto>> {
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.playbookAnswer.findMany({
        where: { orgId, projectId },
        select: { itemId: true, answer: true },
      }),
    );
    return Object.fromEntries(
      rows.filter((row) => KNOWN.has(row.itemId)).map((row) => [row.itemId, row.answer]),
    );
  }
}
