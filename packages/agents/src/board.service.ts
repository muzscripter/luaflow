import {
  AppError,
  type GameFactSourceDto,
  type AgentBoardDto,
  type DailyPlanDto,
  type DailyPlanStepDto,
} from '@luaflow/contracts';
import { withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { uuidv7 } from '@luaflow/security';
import {
  BOARD_LINES_IN_PROMPT,
  boardBlock,
  type BoardLine,
  type WriteBoardInput,
  type WriteDailyPlanInput,
} from './board.js';
import type { FeedbackSummary, GameProfileLine } from './prompt.js';
import { clip } from './runner.js';

/** Thumbs read into the prompt: the last 30 days, at most this many rows. */
const FEEDBACK_DAYS = 30;
const FEEDBACK_ROWS = 50;
const FEEDBACK_COMMENTS = 3;
const DAY_MS = 86_400_000;

export const dayKey = (at: Date) => at.toISOString().slice(0, 10);
/** A playtest's board line starts with this, so game facts can find the newest one. */
export const PLAYTEST_PREFIX = 'Studio playtest (';
/** The reminder posted when a game's place was not checked in Studio for a week. */
export const PLACE_CHECK_REMINDER = 'Place check reminder: ';
const PLACE_CHECK_STALE_DAYS = 7;
const dayDate = (at: Date) => new Date(`${dayKey(at)}T00:00:00.000Z`);

function planSteps(value: unknown): DailyPlanStepDto[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as Record<string, unknown>;
    if (typeof row.step !== 'string' || typeof row.agentName !== 'string') return [];
    return [
      {
        agentId: typeof row.agentId === 'string' ? row.agentId : null,
        agentName: row.agentName,
        step: row.step,
        done: row.done === true,
      },
    ];
  });
}

export function planDto(row: {
  day: Date;
  summary: string | null;
  today: unknown;
  tomorrow: unknown;
  writtenAt: Date | null;
}): DailyPlanDto {
  return {
    day: dayKey(row.day),
    summary: row.summary,
    today: planSteps(row.today),
    tomorrow: planSteps(row.tomorrow),
    writtenAt: row.writtenAt?.toISOString() ?? null,
  };
}

/**
 * The shared per-game board, Brain's daily plans and the small context reads a run needs (game
 * profile, feedback memory, per-Agent spend). Every read and write is inside the tenant.
 */
export class AgentBoardStore {
  constructor(
    private readonly db: DatabaseClient,
    private readonly clock: () => Date,
  ) {}

  /** The board and the newest plan for the Agents page. Callers check access to the game. */
  async board(orgId: string, projectId: string): Promise<Omit<AgentBoardDto, 'facts' | 'paused'>> {
    return withTenant(this.db, orgId, async (tx) => {
      const [items, plan] = await Promise.all([
        tx.agentBoardItem.findMany({
          where: { orgId, projectId },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        tx.agentDailyPlan.findFirst({
          where: { orgId, projectId, writtenAt: { not: null } },
          orderBy: { day: 'desc' },
        }),
      ]);
      const names = await this.agentNames(
        tx,
        orgId,
        items.flatMap((item) => (item.forAgentId ? [item.forAgentId] : [])),
      );
      return {
        projectId,
        items: items.map((item) => ({
          id: item.id,
          kind: item.kind,
          text: item.text,
          author: item.authorName,
          forAgent: item.forAgentId ? (names.get(item.forAgentId) ?? 'a removed Agent') : null,
          status: item.status,
          createdAt: item.createdAt.toISOString(),
        })),
        plan: plan ? planDto(plan) : null,
      };
    });
  }

  /** The board and today's plan worded for a prompt, or null when both are empty. */
  async promptBlock(
    orgId: string,
    projectId: string,
    gameName: string,
    selfName: string | null,
  ): Promise<string | null> {
    const now = this.clock();
    const { items, plan, names } = await withTenant(this.db, orgId, async (tx) => {
      const [items, plan] = await Promise.all([
        tx.agentBoardItem.findMany({
          where: { orgId, projectId, status: 'OPEN' },
          orderBy: { createdAt: 'desc' },
          take: BOARD_LINES_IN_PROMPT,
        }),
        tx.agentDailyPlan.findFirst({
          where: {
            orgId,
            projectId,
            writtenAt: { not: null },
            day: { gte: dayDate(new Date(now.getTime() - DAY_MS)) },
          },
          orderBy: { day: 'desc' },
        }),
      ]);
      const names = await this.agentNames(
        tx,
        orgId,
        items.flatMap((item) => (item.forAgentId ? [item.forAgentId] : [])),
      );
      return { items, plan, names };
    });
    const lines: BoardLine[] = items.map((item) => ({
      id: item.id,
      kind: item.kind,
      text: item.text,
      author: item.authorName,
      forAgent: item.forAgentId ? (names.get(item.forAgentId) ?? null) : null,
      at: item.createdAt,
    }));
    const dto = plan ? planDto(plan) : null;
    return boardBlock({
      gameName,
      lines,
      plan: dto
        ? { day: dto.day, summary: dto.summary, today: dto.today, tomorrow: dto.tomorrow }
        : null,
      selfName,
    });
  }

  /** An Agent's post or close. Returns the tool result the model reads. */
  async write(
    orgId: string,
    author: { agentId: string | null; name: string },
    runId: string | null,
    input: WriteBoardInput,
  ): Promise<{ ok: boolean; reason?: string; id?: string }> {
    return withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: input.projectId, deletedAt: null },
        select: { id: true },
      });
      if (!project) return { ok: false, reason: 'Experience not found.' };
      if (input.kind === 'DONE') {
        if (!input.itemId) return { ok: false, reason: 'DONE needs the itemId to close.' };
        const { count } = await tx.agentBoardItem.updateMany({
          where: { orgId, projectId: input.projectId, id: input.itemId, status: 'OPEN' },
          data: { status: 'DONE' },
        });
        return count === 1
          ? { ok: true }
          : { ok: false, reason: 'No open board line with that id.' };
      }
      const text = input.text?.trim();
      if (!text) return { ok: false, reason: 'Write the text of the post.' };
      if (input.forAgentId) {
        const to = await tx.agent.findFirst({
          where: { orgId, id: input.forAgentId },
          select: { id: true },
        });
        if (!to) return { ok: false, reason: 'There is no Agent with that forAgentId.' };
      }
      const id = uuidv7();
      await tx.agentBoardItem.create({
        data: {
          id,
          orgId,
          projectId: input.projectId,
          agentId: author.agentId,
          authorName: clip(author.name, 100),
          kind: input.kind,
          text: clip(text, 1000),
          forAgentId: input.kind === 'ASK' ? (input.forAgentId ?? null) : null,
          runId,
        },
      });
      return { ok: true, id };
    });
  }

  /**
   * Claims today's plan for a game: the insert is the claim, so two workers never plan the same
   * game twice in a day. Returns the plan id, or null when today is already claimed.
   */
  async claimPlan(tx: TransactionClient, orgId: string, projectId: string): Promise<string | null> {
    const id = uuidv7();
    const inserted = await tx.$executeRaw`
      INSERT INTO agent_daily_plans (id, org_id, project_id, day, created_at)
      VALUES (${id}::uuid, ${orgId}::uuid, ${projectId}::uuid, ${dayKey(this.clock())}::date, now())
      ON CONFLICT (org_id, project_id, day) DO NOTHING`;
    return inserted === 1 ? id : null;
  }

  async attachRun(tx: TransactionClient, orgId: string, planId: string, runId: string) {
    await tx.agentDailyPlan.updateMany({ where: { orgId, id: planId }, data: { runId } });
  }

  /** Brain's write_daily_plan: fills the plan the run was queued for. */
  async writePlan(
    orgId: string,
    runId: string,
    input: WriteDailyPlanInput,
  ): Promise<{ ok: boolean; reason?: string }> {
    return withTenant(this.db, orgId, async (tx) => {
      const plan = await tx.agentDailyPlan.findFirst({
        where: { orgId, runId, projectId: input.projectId },
      });
      if (!plan) {
        return { ok: false, reason: 'This run has no daily plan for that game.' };
      }
      const ids = [...input.today, ...input.tomorrow].flatMap((step) =>
        step.agentId ? [step.agentId] : [],
      );
      const names = await this.agentNames(tx, orgId, ids);
      const steps = (list: WriteDailyPlanInput['today']) =>
        list.map((step) => ({
          agentId: step.agentId && names.has(step.agentId) ? step.agentId : null,
          agentName: (step.agentId && names.get(step.agentId)) || 'A person',
          step: clip(step.step, 300),
        }));
      await tx.agentDailyPlan.update({
        where: { id: plan.id },
        data: {
          summary: clip(input.summary, 1000),
          today: steps(input.today),
          tomorrow: steps(input.tomorrow),
          writtenAt: this.clock(),
        },
      });
      return { ok: true };
    });
  }

  /** The newest written plan per game, for the morning summary in Inbox. */
  async latestPlans(
    orgId: string,
    games: ReadonlySet<string> | null,
    since: Date,
  ): Promise<{ projectId: string; projectName: string; plan: DailyPlanDto; at: Date }[]> {
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.agentDailyPlan.findMany({
        where: {
          orgId,
          writtenAt: { not: null, gte: since },
          ...(games === null ? {} : { projectId: { in: [...games] } }),
          project: { deletedAt: null },
        },
        orderBy: { day: 'desc' },
        take: 30,
        include: { project: { select: { name: true } } },
      }),
    );
    const seen = new Set<string>();
    return rows.flatMap((row) => {
      if (seen.has(row.projectId)) return [];
      seen.add(row.projectId);
      return [
        {
          projectId: row.projectId,
          projectName: row.project.name,
          plan: planDto(row),
          at: row.writtenAt!,
        },
      ];
    });
  }

  async gameProfile(orgId: string, projectId: string): Promise<GameProfileLine | null> {
    const project = await withTenant(this.db, orgId, (tx) =>
      tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
        select: { name: true, gameProfile: true },
      }),
    );
    if (!project) return null;
    const facts = await this.gameFacts(orgId, projectId);
    return {
      name: project.name,
      genre: project.gameProfile?.genre ?? null,
      coreLoop: project.gameProfile?.coreLoop ?? null,
      audience: project.gameProfile?.audience ?? null,
      facts,
    };
  }

  /**
   * What shipLua actually knows about a game, source by source, read from stored data (no model,
   * no Roblox call): the team's description, the public Roblox page, the last Studio place check,
   * real players' SDK events and kept game memory. A missing source says how to fill it, so
   * Agents ask for it instead of guessing.
   */
  async gameFacts(orgId: string, projectId: string): Promise<GameFactSourceDto[]> {
    const now = this.clock();
    const weekAgo = new Date(now.getTime() - 7 * DAY_MS);
    const read = await withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: projectId, deletedAt: null },
        select: { robloxUniverseId: true, gameProfile: true },
      });
      if (!project) return null;
      const [check, openFindings, events, players, eventNames, kept, playtest] = await Promise.all([
        tx.auditRun.findFirst({
          where: { orgId, projectId, status: 'SUCCEEDED' },
          orderBy: { createdAt: 'desc' },
          select: {
            finishedAt: true,
            createdAt: true,
            findingsTotal: true,
            sourceSnapshot: { select: { scriptCount: true, instanceCount: true } },
          },
        }),
        tx.finding.count({ where: { orgId, projectId, status: 'OPEN' } }),
        tx.analyticsEvent.count({
          where: { orgId, projectId, environment: 'LIVE', occurredAt: { gte: weekAgo } },
        }),
        tx.analyticsEvent.findMany({
          where: {
            orgId,
            projectId,
            environment: 'LIVE',
            category: 'session_start',
            occurredAt: { gte: weekAgo },
            playerKey: { not: null },
          },
          distinct: ['playerKey'],
          select: { playerKey: true },
          take: 5000,
        }),
        tx.analyticsEvent.findMany({
          where: {
            orgId,
            projectId,
            environment: 'LIVE',
            occurredAt: { gte: weekAgo },
            category: { in: ['design', 'progression', 'funnel', 'purchase'] },
          },
          distinct: ['name'],
          select: { name: true },
          take: 12,
        }),
        tx.gameMemory.count({ where: { orgId, projectId, status: 'KEPT' } }),
        tx.agentBoardItem.findFirst({
          where: { orgId, projectId, agentId: null, text: { startsWith: PLAYTEST_PREFIX } },
          orderBy: { createdAt: 'desc' },
          select: { text: true, createdAt: true },
        }),
      ]);
      return {
        project,
        check,
        openFindings,
        events,
        players: players.length,
        eventNames,
        kept,
        playtest,
      };
    });
    if (!read) return [];
    const { project, check, openFindings, events, players, eventNames, kept, playtest } = read;
    const page = project.robloxUniverseId
      ? await this.db.marketUniverse.findUnique({
          where: { universeId: project.robloxUniverseId.toString() },
          select: {
            genre: true,
            subgenre: true,
            playing: true,
            visits: true,
            favorites: true,
            upVotes: true,
            downVotes: true,
            robloxUpdatedAt: true,
            sampledAt: true,
            hiddenAt: true,
          },
        })
      : null;
    const profile = project.gameProfile;
    const described = !!(profile?.genre || profile?.coreLoop);
    const day = (at: Date | null | undefined) => (at ? dayKey(at) : 'unknown date');
    const votes = page ? (page.upVotes ?? 0) + (page.downVotes ?? 0) : 0;
    const sources: GameFactSourceDto[] = [
      {
        id: 'description',
        label: 'Team description',
        have: described,
        detail: described
          ? [
              profile?.genre ? `genre ${profile.genre}` : null,
              profile?.coreLoop ? `core loop: ${clip(profile.coreLoop, 160)}` : null,
            ]
              .filter(Boolean)
              .join('; ')
          : 'Not described yet: add the genre and what players do on the game’s Settings.',
      },
      {
        id: 'roblox_page',
        label: 'Roblox game page',
        have: !!page && !page.hiddenAt,
        detail:
          page && !page.hiddenAt
            ? `${[page.genre, page.subgenre].filter(Boolean).join(' / ') || 'no genre'}; ${
                page.playing ?? '?'
              } playing; ${page.visits?.toString() ?? '?'} visits; ${
                page.favorites?.toString() ?? '?'
              } favorites${
                votes > 0 ? `; ${Math.round(((page.upVotes ?? 0) / votes) * 100)}% likes` : ''
              }; Roblox update ${day(page.robloxUpdatedAt)} (read ${day(page.sampledAt)})`
            : project.robloxUniverseId
              ? 'Not read yet: track the game in Market (Start recording) so its Roblox page numbers are stored.'
              : 'No game ID linked: link the game on Roblox in the game’s Integration page.',
      },
      {
        id: 'place_check',
        label: 'Studio place check',
        have: !!check,
        detail: check
          ? `last checked ${day(check.finishedAt ?? check.createdAt)}: ${
              check.sourceSnapshot?.scriptCount ?? '?'
            } scripts, ${check.sourceSnapshot?.instanceCount ?? '?'} instances, ${openFindings} open code findings`
          : 'Never checked: open the place in Studio with the shipLua plugin and press "Check this place".',
      },
      {
        id: 'playtest',
        label: 'Studio playtest',
        have: !!playtest,
        detail: playtest
          ? `${day(playtest.createdAt)}: ${clip(playtest.text.slice(PLAYTEST_PREFIX.length - 1), 220)}`
          : 'None yet: with the place open in Studio, run /playtest in shiplua chat; the result lands on this board.',
      },
      {
        id: 'sdk',
        label: 'Real players (shipLua SDK)',
        have: events > 0,
        detail:
          events > 0
            ? `last 7 days: ${players} players started sessions, ${events} live events${
                eventNames.length
                  ? `; events the game fires: ${eventNames.map((e) => e.name).join(', ')}`
                  : '; no gameplay events tracked yet (only sessions)'
              }`
            : 'No live events in 7 days: install the shipLua SDK (or publish the place with it) so real play is measured.',
      },
      {
        id: 'memory',
        label: 'Game memory',
        have: kept > 0,
        detail:
          kept > 0
            ? `${kept} facts and decisions the team kept`
            : 'Nothing kept yet: confirm what Agents suggest in game memory.',
      },
    ];
    return sources;
  }

  /**
   * Posts one ask for a person when the place was not checked in Studio for a week (or ever),
   * at most once a week per game. Code, not a model: costs nothing.
   */
  async remindPlaceCheck(orgId: string, projectId: string): Promise<boolean> {
    const since = new Date(this.clock().getTime() - PLACE_CHECK_STALE_DAYS * DAY_MS);
    const due = await withTenant(this.db, orgId, async (tx) => {
      const [check, reminded] = await Promise.all([
        tx.auditRun.findFirst({
          where: { orgId, projectId, status: 'SUCCEEDED' },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        }),
        tx.agentBoardItem.count({
          where: {
            orgId,
            projectId,
            text: { startsWith: PLACE_CHECK_REMINDER },
            createdAt: { gte: since },
          },
        }),
      ]);
      if (reminded > 0 || (check && check.createdAt >= since)) return null;
      return { last: check?.createdAt ?? null };
    });
    if (!due) return false;
    const result = await this.write(orgId, { agentId: null, name: 'shipLua' }, null, {
      projectId,
      kind: 'ASK',
      text: `${PLACE_CHECK_REMINDER}${
        due.last ? `the place was last checked ${dayKey(due.last)}` : 'the place was never checked'
      }, so the Agents may be working from an old picture of the game. Open it in Studio with the shipLua plugin and press "Check this place".`,
    });
    return result.ok;
  }

  /** Updates on this game released about 3 or 7 days ago, for the "did it help?" check. */
  async releasesToReview(
    orgId: string,
    projectId: string,
  ): Promise<{ name: string; releasedAt: Date; days: 3 | 7 }[]> {
    const now = this.clock().getTime();
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.release.findMany({
        where: {
          orgId,
          projectId,
          status: 'RELEASED',
          releasedAt: { gte: new Date(now - 8 * DAY_MS), lte: new Date(now - 2 * DAY_MS) },
        },
        orderBy: { releasedAt: 'desc' },
        take: 5,
        select: { name: true, releasedAt: true },
      }),
    );
    return rows.flatMap((row) => {
      if (!row.releasedAt) return [];
      const age = (now - row.releasedAt.getTime()) / DAY_MS;
      const days = age >= 2.5 && age < 3.5 ? 3 : age >= 6.5 && age < 7.5 ? 7 : null;
      return days ? [{ name: row.name, releasedAt: row.releasedAt, days }] : [];
    });
  }

  /** Feedback memory: how the studio rated recent answers. Null when nobody rated any. */
  async feedbackSummary(orgId: string): Promise<FeedbackSummary | null> {
    const since = new Date(this.clock().getTime() - FEEDBACK_DAYS * DAY_MS);
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.agentAnswerFeedback.findMany({
        where: { orgId, createdAt: { gte: since } },
        orderBy: { createdAt: 'desc' },
        take: FEEDBACK_ROWS,
        select: { rating: true, reason: true, comment: true },
      }),
    );
    if (rows.length === 0) return null;
    const summary: FeedbackSummary = { up: 0, down: 0, reasons: {}, comments: [] };
    for (const row of rows) {
      if (row.rating === 1) {
        summary.up++;
        continue;
      }
      summary.down++;
      const reason = row.reason as keyof FeedbackSummary['reasons'] | null;
      if (reason && ['wrong_game', 'too_long', 'wrong_numbers', 'not_useful'].includes(reason)) {
        summary.reasons[reason] = (summary.reasons[reason] ?? 0) + 1;
      }
      if (row.comment && summary.comments.length < FEEDBACK_COMMENTS) {
        summary.comments.push(clip(row.comment.replace(/\s+/g, ' '), 140));
      }
    }
    return summary;
  }

  /** Credits an Agent's runs and chats used since midnight UTC. */
  async creditsToday(tx: TransactionClient, orgId: string, agentId: string): Promise<number> {
    const since = dayDate(this.clock());
    const rows = await tx.$queryRaw<{ total: bigint | null }[]>`
      SELECT COALESCE(SUM(u.credits), 0)::bigint AS total
      FROM ai_usage_events u
      JOIN agent_runs r ON r.id::text = u.ref_id AND r.org_id = u.org_id
      WHERE u.org_id = ${orgId}::uuid AND r.agent_id = ${agentId}::uuid
        AND r.created_at >= ${since} AND u.created_at >= ${since}`;
    return Number(rows[0]?.total ?? 0);
  }

  /** Credits each Agent spent today (UTC), for the Agents page meter. */
  async creditsTodayByAgent(tx: TransactionClient, orgId: string): Promise<Map<string, number>> {
    const since = dayDate(this.clock());
    const rows = await tx.$queryRaw<{ agent_id: string; total: bigint | null }[]>`
      SELECT r.agent_id::text AS agent_id, COALESCE(SUM(u.credits), 0)::bigint AS total
      FROM ai_usage_events u
      JOIN agent_runs r ON r.id::text = u.ref_id AND r.org_id = u.org_id
      WHERE u.org_id = ${orgId}::uuid AND r.agent_id IS NOT NULL
        AND r.created_at >= ${since} AND u.created_at >= ${since}
      GROUP BY r.agent_id`;
    return new Map(rows.map((row) => [row.agent_id, Number(row.total ?? 0)]));
  }

  /** A member's post or close on a game's board. Callers check access to the game. */
  async memberWrite(
    orgId: string,
    name: string,
    projectId: string,
    input: {
      kind: 'FINDING' | 'ASK' | 'DONE';
      text?: string;
      forAgentId?: string;
      itemId?: string;
    },
  ): Promise<{ ok: boolean; reason?: string; id?: string }> {
    return this.write(orgId, { agentId: null, name }, null, { projectId, ...input });
  }

  /** Ticks one step of the newest written plan for a game. */
  async tickStep(
    orgId: string,
    projectId: string,
    list: 'today' | 'tomorrow',
    index: number,
    done: boolean,
  ): Promise<boolean> {
    return withTenant(this.db, orgId, async (tx) => {
      const plan = await tx.agentDailyPlan.findFirst({
        where: { orgId, projectId, writtenAt: { not: null } },
        orderBy: { day: 'desc' },
      });
      if (!plan) return false;
      const steps = Array.isArray(plan[list]) ? [...(plan[list] as Record<string, unknown>[])] : [];
      const step = steps[index];
      if (!step || typeof step !== 'object') return false;
      steps[index] = { ...step, done };
      await tx.agentDailyPlan.update({
        where: { id: plan.id },
        data: { [list]: steps },
      });
      return true;
    });
  }

  private async agentNames(tx: TransactionClient, orgId: string, ids: string[]) {
    if (ids.length === 0) return new Map<string, string>();
    const rows = await tx.agent.findMany({
      where: { orgId, id: { in: [...new Set(ids)] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }
}

/** Throws the "no slot" error the Agents page and create_agent both show. */
export function noSlotError(total: number): AppError {
  return new AppError(
    'plan_limit_reached',
    total === 0
      ? 'Your plan has no Agent slots. Game Agents come with Pro and up; see the Billing page.'
      : `All ${total} Agent slots on your plan are in use. Remove or pause one, or upgrade on the Billing page.`,
  );
}
