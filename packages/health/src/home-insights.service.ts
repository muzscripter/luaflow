import {
  AppError,
  type HomeInsightCardDto,
  type HomeInsightFactsDto,
  type HomeInsightsDto,
  type MetricPointDto,
} from '@luaflow/contracts';
import { Prisma, withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { gameWhere, type MembershipContext } from '@luaflow/orgs';
import { uuidv7 } from '@luaflow/security';
import type { HealthAuthorizer } from './health.service.js';
import {
  HOME_INSIGHTS_SYSTEM,
  composeCards,
  estimateTokens,
  homeInsightsPrompt,
  parseHomeInsightsAnswer,
  selectCandidates,
  type DailyFacts,
  type InsightCandidate,
  type InsightWords,
  type WrittenCard,
} from './home-insights.js';

/** One plain completion with a hard output cap. Implementations never log prompt text. */
export interface InsightWriter {
  readonly model: string;
  write(input: {
    system: string;
    user: string;
    maxTokens: number;
  }): Promise<{ text: string; inputTokens: number; outputTokens: number; model: string }>;
}

/** The slice of the billing meter the daily call uses; calls join the caller's transaction. */
export interface HomeInsightsMeter {
  reserve(
    tx: TransactionClient,
    orgId: string,
    input: { purpose: 'home_insights'; refId: string },
  ): Promise<void>;
  settle(
    tx: TransactionClient,
    orgId: string,
    input: {
      purpose: 'home_insights';
      refId: string;
      usage: { provider: 'anthropic'; model: string; inputTokens: number; outputTokens: number };
    },
  ): Promise<unknown>;
  release(
    tx: TransactionClient,
    orgId: string,
    purpose: 'home_insights',
    refId: string,
    reason: string,
  ): Promise<void>;
}

export interface HomeInsightsOptions {
  writer: InsightWriter | null;
  /** Hard cap per studio per day: prompt estimate plus output cap. 0 turns the AI words off. */
  dailyTokens: number;
  maxOutputTokens: number;
  /** Whether the studio's plan includes hosted AI (staff and beta testers always do). */
  hostedAi?: ((tx: TransactionClient, orgId: string) => Promise<boolean>) | null;
  /**
   * The studio's AI mode (the `shiplua ai use own|credits` setting). `own` studios are never
   * charged shipLua credits; the server cannot use a member's own key, so they get template words.
   */
  aiMode?: ((tx: TransactionClient, orgId: string) => Promise<'own' | 'credits'>) | null;
  meter?: HomeInsightsMeter | null;
  clock?: () => Date;
}

export type HomeInsightsOutcome =
  | { status: 'stored'; cards: number; source: 'ai' | 'template'; reason?: string }
  | { status: 'exists' | 'no_signals' };

const DAY_MS = 86_400_000;
const SERIES_DAYS = 60;
const RELEASE_DAYS = 14;
/** Yesterday's cards still show until today's are written. */
const SHOW_DAYS = 2;
const feedbackKey = (key: string) => `home:${key}`;
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const dateOf = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * Today's insights on Home: once a day per studio (a worker job), a few cards from the studio's
 * own stored data, worded by one capped AI call when the plan allows it, else by shipLua's
 * template. Members read the stored cards; nothing here calls Roblox.
 */
export class HomeInsightsService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly options: HomeInsightsOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  /** The latest day's cards the member can see, best first. Dismissed cards are left out. */
  async today(ctx: MembershipContext): Promise<HomeInsightsDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const since = dateOf(isoDay(new Date(this.clock().getTime() - (SHOW_DAYS - 1) * DAY_MS)));
    return withTenant(this.db, orgId, async (tx) => {
      const dayRow = await tx.homeInsightDay.findFirst({
        where: { orgId, day: { gte: since } },
        orderBy: { day: 'desc' },
      });
      if (!dayRow) return { day: null, cards: [] };
      const rows = await tx.homeInsightCard.findMany({
        where: {
          orgId,
          dayId: dayRow.id,
          dismissedAt: null,
          project: { deletedAt: null },
          ...gameWhere(ctx),
        },
        include: { project: { select: { id: true, name: true } } },
        orderBy: { rank: 'asc' },
      });
      const answers = await tx.insightFeedback.findMany({
        where: {
          orgId,
          userId: ctx.membership.userId,
          insightKey: { in: rows.map((r) => feedbackKey(r.key)) },
        },
        select: { insightKey: true, helpful: true },
      });
      const helpful = new Map(answers.map((a) => [a.insightKey, a.helpful]));
      return {
        day: isoDay(dayRow.day),
        cards: rows.map((r): HomeInsightCardDto => ({
          id: r.id,
          key: r.key,
          kind: r.kind as HomeInsightCardDto['kind'],
          ...labelsOf(r.facts),
          project: r.project,
          metric: r.metric,
          title: r.title,
          why: r.why,
          nextStep: r.nextStep,
          source: r.source as HomeInsightCardDto['source'],
          facts: factsOf(r.facts),
          evidencePath: r.evidencePath,
          isMock: r.isMock,
          helpful: helpful.get(feedbackKey(r.key)) ?? null,
        })),
      };
    });
  }

  /** Hides a card for the whole studio, like acknowledging an anomaly. */
  async dismiss(ctx: MembershipContext, cardId: string): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'analytics.save');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const card = await this.visibleCard(tx, ctx, cardId);
      await tx.homeInsightCard.update({
        where: { id: card.id },
        data: { dismissedAt: this.clock(), dismissedById: ctx.membership.userId },
      });
    });
  }

  /** The member's thumbs up or down, stored with the other insight feedback. */
  async rate(
    ctx: MembershipContext,
    cardId: string,
    helpful: boolean,
  ): Promise<{ helpful: boolean }> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    return withTenant(this.db, orgId, async (tx) => {
      const card = await this.visibleCard(tx, ctx, cardId);
      const insightKey = feedbackKey(card.key);
      const metric = (card.metric ?? card.kind).slice(0, 64);
      const row = await tx.insightFeedback.upsert({
        where: { orgId_insightKey_userId: { orgId, insightKey, userId } },
        create: {
          id: uuidv7(),
          orgId,
          projectId: card.projectId,
          userId,
          insightKey,
          metric,
          helpful,
        },
        update: { helpful, metric, projectId: card.projectId },
        select: { helpful: true },
      });
      return { helpful: row.helpful };
    });
  }

  /** Studios with a live game and no cards for today yet; calls `enqueue` for each. */
  async due(enqueue: (orgId: string, day: string) => Promise<void>): Promise<number> {
    const day = isoDay(this.clock());
    let queued = 0;
    let cursor: string | undefined;
    for (;;) {
      const orgs = await this.db.organization.findMany({
        where: { deletedAt: null },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 500,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      });
      for (const org of orgs) {
        const wanted = await withTenant(this.db, org.id, async (tx) => {
          const done = await tx.homeInsightDay.count({
            where: { orgId: org.id, day: dateOf(day) },
          });
          if (done > 0) return false;
          const games = await tx.project.count({
            where: { orgId: org.id, deletedAt: null, status: 'ACTIVE' },
          });
          return games > 0;
        });
        if (!wanted) continue;
        await enqueue(org.id, day);
        queued++;
      }
      if (orgs.length < 500) return queued;
      cursor = orgs.at(-1)?.id;
    }
  }

  /**
   * Writes one studio's cards for `day`. Safe to retry: the day is claimed before the AI call, so
   * a retried or duplicated job never makes a second one.
   */
  async runDaily(orgId: string, day: string): Promise<HomeInsightsOutcome> {
    const existing = await withTenant(this.db, orgId, (tx) =>
      tx.homeInsightDay.findUnique({
        where: { orgId_day: { orgId, day: dateOf(day) } },
        select: {
          id: true,
          model: true,
          inputTokens: true,
          outputTokens: true,
          _count: { select: { cards: true } },
        },
      }),
    );
    if (existing && existing._count.cards > 0) return { status: 'exists' };
    const facts = await this.facts(orgId, day);
    const all = selectCandidates(facts);
    if (existing) {
      // A retry after the day was claimed but its cards never got stored (the worker died):
      // template words only, never a second model call, and the day's credit hold is closed.
      const cards = all.length > 0 ? composeCards(all, new Map()) : [];
      const usage = existing.model
        ? {
            model: existing.model,
            inputTokens: existing.inputTokens,
            outputTokens: existing.outputTokens,
          }
        : null;
      await withTenant(this.db, orgId, async (tx) => {
        if (cards.length > 0) await this.storeCards(tx, orgId, existing.id, day, cards);
        await this.closeHold(tx, orgId, existing.id, usage);
      });
      if (cards.length === 0) return { status: 'exists' };
      return { status: 'stored', cards: cards.length, source: 'template', reason: 'retry' };
    }

    const dayId = uuidv7();
    const claimed = await withTenant(this.db, orgId, (tx) =>
      tx.homeInsightDay.createMany({
        data: [{ id: dayId, orgId, day: dateOf(day), source: 'template' }],
        skipDuplicates: true,
      }),
    );
    if (claimed.count === 0) return { status: 'exists' };
    if (all.length === 0) return { status: 'no_signals' };

    const plan = await this.aiPlan(orgId, dayId, all);
    let ai = new Map<string, InsightWords>();
    let usage: { model: string; inputTokens: number; outputTokens: number } | null = null;
    let reason = plan.reason;
    if (plan.candidates && this.options.writer) {
      try {
        const answer = await this.options.writer.write({
          system: HOME_INSIGHTS_SYSTEM,
          user: `Today's signals for the studio's games:\n${homeInsightsPrompt(plan.candidates)}`,
          maxTokens: this.options.maxOutputTokens,
        });
        const measured = {
          model: answer.model.slice(0, 64),
          inputTokens: answer.inputTokens,
          outputTokens: answer.outputTokens,
        };
        usage = measured;
        // Kept before the cards, so a retry after a crash charges what this call used.
        await withTenant(this.db, orgId, (tx) =>
          tx.homeInsightDay.update({ where: { id: dayId }, data: measured }),
        );
        ai = parseHomeInsightsAnswer(answer.text, plan.candidates);
        if (ai.size === 0) reason = 'bad_answer';
      } catch {
        reason = 'ai_failed';
      }
    }

    const cards = composeCards(all, ai);
    const source = cards.some((c) => c.source === 'ai') ? 'ai' : 'template';
    await withTenant(this.db, orgId, async (tx) => {
      await this.storeCards(tx, orgId, dayId, day, cards);
      await tx.homeInsightDay.update({
        where: { id: dayId },
        data: {
          source,
          model: usage?.model ?? null,
          inputTokens: usage?.inputTokens ?? 0,
          outputTokens: usage?.outputTokens ?? 0,
        },
      });
      if (plan.metered) await this.closeHold(tx, orgId, dayId, usage);
    });
    return { status: 'stored', cards: cards.length, source, ...(reason ? { reason } : {}) };
  }

  // ───────────── internals ─────────────

  /** Charges what the day's call used, or gives the hold back. Both are no-ops once closed. */
  private async closeHold(
    tx: TransactionClient,
    orgId: string,
    dayId: string,
    usage: { model: string; inputTokens: number; outputTokens: number } | null,
  ) {
    if (!this.options.meter) return;
    if (usage && usage.inputTokens + usage.outputTokens > 0) {
      await this.options.meter.settle(tx, orgId, {
        purpose: 'home_insights',
        refId: dayId,
        usage: { provider: 'anthropic', ...usage },
      });
    } else {
      await this.options.meter.release(
        tx,
        orgId,
        'home_insights',
        dayId,
        'The daily insights ended before using the model',
      );
    }
  }

  private async storeCards(
    tx: TransactionClient,
    orgId: string,
    dayId: string,
    day: string,
    cards: WrittenCard[],
  ) {
    await tx.homeInsightCard.createMany({
      skipDuplicates: true,
      data: cards.map((card, rank) => ({
        id: uuidv7(),
        orgId,
        dayId,
        projectId: card.candidate.projectId,
        day: dateOf(day),
        key: card.candidate.key,
        kind: card.candidate.kind,
        rank,
        metric: card.candidate.metric,
        title: card.words.title,
        why: card.words.why,
        nextStep: card.words.next,
        source: card.source,
        facts: {
          ...card.candidate.facts,
          tone: card.candidate.tone,
          group: card.candidate.group,
        },
        evidencePath: card.candidate.evidencePath,
        isMock: card.candidate.isMock,
      })),
    });
  }

  /**
   * Whether to ask the model, and about which cards: only with a writer, a non-zero cap, the
   * studio assistant on, the studio on shipLua credits (not its own key), a plan with hosted AI
   * and a credit hold. The hard cap drops the weakest cards until the prompt and
   * the longest answer fit; those cards keep the template words.
   */
  private async aiPlan(
    orgId: string,
    dayId: string,
    all: InsightCandidate[],
  ): Promise<{ candidates: InsightCandidate[] | null; metered: boolean; reason?: string }> {
    if (!this.options.writer || this.options.dailyTokens <= 0) {
      return { candidates: null, metered: false, reason: 'off' };
    }
    let candidates = all;
    const fits = () =>
      estimateTokens(HOME_INSIGHTS_SYSTEM) +
        estimateTokens(homeInsightsPrompt(candidates)) +
        this.options.maxOutputTokens <=
      this.options.dailyTokens;
    while (candidates.length > 0 && !fits()) candidates = candidates.slice(0, -1);
    if (candidates.length === 0) return { candidates: null, metered: false, reason: 'over_cap' };
    try {
      return await withTenant(this.db, orgId, async (tx) => {
        const settings = await tx.assistantSettings.findUnique({
          where: { orgId },
          select: { enabled: true },
        });
        if (settings && !settings.enabled) {
          return { candidates: null, metered: false, reason: 'assistant_off' };
        }
        if (this.options.aiMode && (await this.options.aiMode(tx, orgId)) === 'own') {
          return { candidates: null, metered: false, reason: 'own_ai' };
        }
        if (this.options.hostedAi && !(await this.options.hostedAi(tx, orgId))) {
          return { candidates: null, metered: false, reason: 'plan' };
        }
        if (this.options.meter) {
          await this.options.meter.reserve(tx, orgId, { purpose: 'home_insights', refId: dayId });
        }
        return { candidates, metered: Boolean(this.options.meter) };
      });
    } catch (error) {
      // Out of credits, AI paused or too many jobs: the template words still go out.
      if (error instanceof AppError) return { candidates: null, metered: false, reason: 'credits' };
      throw error;
    }
  }

  private async visibleCard(tx: TransactionClient, ctx: MembershipContext, cardId: string) {
    const card = await tx.homeInsightCard.findFirst({
      where: { orgId: ctx.org.id, id: cardId, project: { deletedAt: null }, ...gameWhere(ctx) },
      select: { id: true, key: true, kind: true, metric: true, projectId: true },
    });
    if (!card) throw new AppError('not_found', 'Insight not found.');
    return card;
  }

  /** Everything the checks read, from stored data only. */
  private async facts(orgId: string, day: string): Promise<DailyFacts> {
    const now = dateOf(day);
    return withTenant(this.db, orgId, async (tx) => {
      const projects = await tx.project.findMany({
        where: { orgId, deletedAt: null, status: 'ACTIVE' },
        select: { id: true, name: true },
        orderBy: { createdAt: 'asc' },
        take: 50,
      });
      const ids = projects.map((p) => p.id);
      const rows = await tx.metricObservation.findMany({
        where: {
          orgId,
          projectId: { in: ids },
          granularity: 'OneDay',
          breakdown: '',
          bucketTime: { gte: new Date(now.getTime() - SERIES_DAYS * DAY_MS), lt: now },
        },
        orderBy: { bucketTime: 'asc' },
        select: {
          projectId: true,
          metric: true,
          bucketTime: true,
          value: true,
          status: true,
          isMock: true,
        },
        take: 20_000,
      });
      const mock = await tx.metricFetch.findMany({
        where: { orgId, projectId: { in: ids }, isMock: true },
        select: { projectId: true },
        distinct: ['projectId'],
      });
      const mockIds = new Set(mock.map((m) => m.projectId));
      const points = new Map<string, Map<string, MetricPointDto[]>>();
      for (const row of rows) {
        if (row.isMock) mockIds.add(row.projectId);
        const byMetric = points.get(row.projectId) ?? new Map<string, MetricPointDto[]>();
        const list = byMetric.get(row.metric) ?? [];
        list.push({
          date: isoDay(row.bucketTime),
          value: row.value,
          status: (row.status as MetricPointDto['status']) ?? null,
        });
        byMetric.set(row.metric, list);
        points.set(row.projectId, byMetric);
      }
      const releases = await tx.release.findMany({
        where: {
          orgId,
          projectId: { in: ids },
          releasedAt: { gte: new Date(now.getTime() - RELEASE_DAYS * DAY_MS), lt: now },
        },
        select: { id: true, name: true, projectId: true, releasedAt: true },
        orderBy: { releasedAt: 'desc' },
        take: 20,
      });
      const anomalies = await tx.analyticsAnomaly.findMany({
        where: {
          orgId,
          projectId: { in: ids },
          status: 'OPEN',
          day: { gte: new Date(now.getTime() - 4 * DAY_MS) },
        },
        orderBy: { day: 'desc' },
        take: 50,
      });
      const experiments = await tx.experiment.findMany({
        where: {
          orgId,
          projectId: { in: ids },
          status: 'COMPLETED',
          endedAt: { gte: new Date(now.getTime() - 8 * DAY_MS), lt: now },
        },
        select: { id: true, projectId: true, name: true, decision: true, endedAt: true },
        take: 20,
      });
      return {
        today: day,
        games: projects.map((p) => ({
          id: p.id,
          name: p.name,
          isMock: mockIds.has(p.id),
          points: points.get(p.id) ?? new Map(),
        })),
        releases: releases.flatMap((r) =>
          r.projectId && r.releasedAt
            ? [{ id: r.id, name: r.name, projectId: r.projectId, day: isoDay(r.releasedAt) }]
            : [],
        ),
        anomalies: anomalies.map((a) => ({
          id: a.id,
          projectId: a.projectId,
          metric: a.metric,
          day: isoDay(a.day),
          value: a.value,
          expected: a.expected,
          direction: a.direction,
        })),
        experiments: experiments.flatMap((e) =>
          e.endedAt
            ? [
                {
                  id: e.id,
                  projectId: e.projectId,
                  name: e.name,
                  decision: e.decision,
                  endedDay: isoDay(e.endedAt),
                },
              ]
            : [],
        ),
      };
    });
  }
}

const TONES = new Set(['good', 'watch', 'fix', 'neutral']);
const GROUPS = new Set(['engagement', 'stability', 'monetization', 'experiment']);

/** Tone and icon group, stored next to the facts. */
function labelsOf(json: Prisma.JsonValue): Pick<HomeInsightCardDto, 'tone' | 'group'> {
  const f = (json ?? {}) as { tone?: string; group?: string };
  return {
    tone: TONES.has(f.tone ?? '') ? (f.tone as HomeInsightCardDto['tone']) : 'neutral',
    group: GROUPS.has(f.group ?? '') ? (f.group as HomeInsightCardDto['group']) : 'engagement',
  };
}

/** The stored facts back as the DTO, dropping the tone and group kept alongside them. */
function factsOf(json: Prisma.JsonValue): HomeInsightFactsDto {
  const f = (json ?? {}) as Partial<HomeInsightFactsDto>;
  return {
    valueText: f.valueText ?? null,
    change: typeof f.change === 'number' ? f.change : null,
    better: f.better ?? null,
    unit: f.unit ?? null,
    period: f.period ?? null,
    asOf: f.asOf ?? null,
    tentative: f.tentative === true,
  };
}
