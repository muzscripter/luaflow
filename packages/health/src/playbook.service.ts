import {
  AppError,
  InventorySchema,
  type PlaybookAnswerValueDto,
  type PlaybookCheckDto,
  type PlaybookSuggestionDto,
  type SetPlaybookAnswerRequest,
  type SuggestPlaybookAnswers,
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
 * game, compared with @luaflow/playbook. It reads what shipLua already stored and never asks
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
    const { suggestions, placeScannedAt } = await this.suggestions(ctx.org.id, projectId, answers);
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
      suggestions,
      placeScannedAt,
      note: PLAYBOOK_NOTE,
    };
  }

  /**
   * Saves the AI's suggested answers for questions nobody answered yet. They wait for a member
   * to accept them and never count before that; answered or unknown questions are skipped.
   */
  async suggest(
    ctx: MembershipContext,
    projectId: string,
    input: SuggestPlaybookAnswers,
    origin: { agentRunId?: string | null },
  ): Promise<{ saved: string[]; skipped: { itemId: string; reason: string }[] }> {
    assertGame(ctx, projectId);
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    const orgId = ctx.org.id;
    const answers = await this.answers(orgId, projectId);
    const saved: string[] = [];
    const skipped: { itemId: string; reason: string }[] = [];
    await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
        select: { id: true },
      });
      if (!project) throw new AppError('not_found', 'Experience not found.');
      for (const item of input.answers) {
        if (!KNOWN.has(item.itemId)) {
          skipped.push({ itemId: item.itemId, reason: 'Unknown playbook question.' });
          continue;
        }
        if (answers[item.itemId]) {
          skipped.push({ itemId: item.itemId, reason: 'A member already answered it.' });
          continue;
        }
        const data = {
          answer: item.answer,
          evidence: item.evidence,
          createdById: ctx.membership.userId,
          agentRunId: origin.agentRunId ?? null,
        };
        await tx.playbookSuggestion.upsert({
          where: { orgId_projectId_itemId: { orgId, projectId, itemId: item.itemId } },
          create: { orgId, projectId, itemId: item.itemId, ...data },
          update: { ...data, createdAt: new Date() },
        });
        saved.push(item.itemId);
      }
    });
    return { saved, skipped };
  }

  /** Removes the AI's suggestion for one question without answering it. */
  async dismissSuggestion(
    ctx: MembershipContext,
    projectId: string,
    itemId: string,
  ): Promise<PlaybookCheckDto> {
    assertGame(ctx, projectId);
    await this.authorizer.assertAllowed(ctx, 'project.notes');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
        select: { id: true },
      });
      if (!project) throw new AppError('not_found', 'Experience not found.');
      await tx.playbookSuggestion.deleteMany({ where: { orgId, projectId, itemId } });
    });
    return this.check(ctx, projectId);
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
      // Answering settles the question, so a waiting suggestion for it goes.
      await tx.playbookSuggestion.deleteMany({ where: { orgId, projectId, itemId: input.itemId } });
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

  /**
   * Suggestions for unanswered questions: the AI's, then what the newest scan of the place's
   * code showed (yes-only signals kept with the audit's inventory).
   */
  private async suggestions(
    orgId: string,
    projectId: string,
    answers: Record<string, PlaybookAnswerValueDto>,
  ): Promise<{ suggestions: PlaybookSuggestionDto[]; placeScannedAt: string | null }> {
    const [rows, audit] = await withTenant(this.db, orgId, (tx) =>
      Promise.all([
        tx.playbookSuggestion.findMany({
          where: { orgId, projectId },
          orderBy: { createdAt: 'desc' },
          select: { itemId: true, answer: true, evidence: true, createdAt: true },
        }),
        tx.auditRun.findFirst({
          where: { orgId, projectId, status: 'SUCCEEDED' },
          orderBy: { createdAt: 'desc' },
          select: { inventory: true, finishedAt: true, createdAt: true },
        }),
      ]),
    );
    const open = (itemId: string) => KNOWN.has(itemId) && !answers[itemId];
    const out: PlaybookSuggestionDto[] = rows
      .filter((row) => open(row.itemId))
      .map((row) => ({
        itemId: row.itemId,
        answer: row.answer,
        evidence: row.evidence,
        source: 'AI' as const,
        createdAt: row.createdAt.toISOString(),
      }));
    const stored = audit?.inventory;
    const signals = InventorySchema.shape.playbook.safeParse(
      stored && typeof stored === 'object' && !Array.isArray(stored) ? stored.playbook : undefined,
    );
    const scannedAt = audit ? (audit.finishedAt ?? audit.createdAt).toISOString() : null;
    for (const signal of signals.success ? (signals.data ?? []) : []) {
      if (!open(signal.itemId) || out.some((item) => item.itemId === signal.itemId)) continue;
      out.push({
        itemId: signal.itemId,
        answer: 'YES',
        evidence: signal.evidence,
        source: 'PLACE',
        createdAt: scannedAt,
      });
    }
    return { suggestions: out, placeScannedAt: scannedAt };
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
