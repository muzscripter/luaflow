import { ModelRejectedError, ModelUnavailableError } from '@luaflow/assistant';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AGENT_READ_TOOL_NAMES,
  DAY_SUMMARY_HOUR_UTC,
  STARTER_RUN_EVERY_HOURS,
  AppError,
  CONVERSATION_WINDOW,
  MAX_ACTIVE_ANSWERS_PER_MEMBER,
  CitedSourceSchema,
  type AiModelsDto,
  type CreateCheckpointRequest,
  type ConversationDetailDto,
  type ConversationListQuery,
  type ConversationSummaryDto,
  type SendMessageRequest,
  type StartConversationRequest,
  type UpdateConversationRequest,
  type AgentDto,
  type AgentTeamDto,
  type CreateTeamAgentRequest,
  type UpdateTeamAgentRequest,
  type AgentBoardDto,
  type BillingPlanId,
  type CreateStarterAgentRequest,
  type AgentActivityDto,
  type PostBoardItemRequest,
  type TickPlanStepRequest,
  type PlaytestReport,
  type StarterRoleId,
  StarterRoleSchema,
  type AgentRunDetailDto,
  type AgentRunDto,
  type AgentRunListQuery,
  type AgentRunStepDto,
  type AskStudioRequest,
  type CreateAgentRequest,
  type TaskDraftDto,
  type UpdateAgentRequest,
  docExcerpt as excerpt,
  type DocKind,
  type GenerateDocRequest,
  type GenerateDocResponseDto,
  type RateAnswerRequest,
  type AnswerDownReason,
  ANSWER_DOWN_REASONS,
  NO_HOSTED_AI_MESSAGE,
} from '@luaflow/contracts';
import {
  Prisma,
  withTenant,
  type Agent,
  type AgentRun,
  type AgentRunStep,
  type AgentTrigger,
  type Conversation,
  type DatabaseClient,
  type TransactionClient,
} from '@luaflow/db';
import { toolInputSchema, type Tool } from '@luaflow/mcp';
import {
  assertGame,
  loadGameScope,
  optionalGameWhere,
  type MembershipContext,
} from '@luaflow/orgs';
import { authorize, type Action, type AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import { citeStructured, resolveCitations } from './citations.js';
import { contextWindowFor } from './context-window.js';
import { CONVERSATION_FINISH_TOOL_SPEC, type AgentModel } from './model-port.js';
import { ModelRoster } from './model-roster.js';
import { planAllowsModel, type HostedModelAccess } from './model-access.js';
import {
  buildConversationPrompt,
  buildPrompt,
  type AnswerStyle,
  type GameMemoryLine,
  FACTS_RULE,
} from './prompt.js';
import {
  STOPPED_MESSAGE,
  clip,
  runAgentLoop,
  type RunnerCaps,
  type RunnerTool,
  type StepRecord,
} from './runner.js';
import {
  BRAIN_DEFAULTS,
  MAX_AGENT_HOPS,
  MAX_MESSAGES_PER_ANSWER,
  MAX_TEAMMATES_IN_PROMPT,
  MESSAGE_AGENT_TOOL,
  MessageAgentInputSchema,
  messageAgentInputSchema,
  teamPreview,
} from './team.js';
import { dueBefore } from './schedules.js';
import {
  BOARD_RULE,
  CREATE_AGENT_RULE,
  CREATE_AGENT_TOOL,
  CreateAgentInputSchema,
  DAILY_PLAN_RULE,
  MAX_BOARD_POSTS_PER_RUN,
  WRITE_BOARD_TOOL,
  WRITE_DAILY_PLAN_TOOL,
  WriteBoardInputSchema,
  WriteDailyPlanInputSchema,
  schemaFor,
} from './board.js';
import { AgentBoardStore, PLAYTEST_PREFIX, noSlotError } from './board.service.js';
import { routeModel } from './router.js';
import { agentSlotsFor, starterRole } from './starter-roles.js';

/** Policy enforcement point (OrgsService in the API, PolicyAuthorizer in the worker). */
export interface AgentsAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

/** Queues a run on the worker; implemented with the job system by the host app. */
export interface AgentScheduler {
  scheduleRun(
    orgId: string,
    runId: string,
    actorId: string,
    projectId: string | null,
  ): Promise<void>;
}

/** The drafts a run proposed, read through the work domain so the usual checks apply. */
export interface AgentDrafts {
  listDraftsByRun(ctx: MembershipContext, agentRunId: string): Promise<TaskDraftDto[]>;
  listDraftsByRuns(ctx: MembershipContext, agentRunIds: string[]): Promise<TaskDraftDto[]>;
}

export interface AgentsServiceOptions {
  /** Null when no model is configured: agents are shown as unavailable. */
  model: AgentModel | null;
  /** Models members may pick per conversation; defaults to just `model`. */
  roster?: ModelRoster;
  /**
   * The studio's hosted-model entitlement (effective plan, staff/beta exemption), read again when
   * queued work starts. Required: there is no silent fallback to Free when it is missing or fails.
   */
  modelAccessForOrg: (orgId: string) => Promise<HostedModelAccess>;
  /** The shared tool set (same as the MCP server). */
  tools: Tool[];
  scheduler: AgentScheduler;
  drafts: AgentDrafts;
  clock?: () => Date;
  caps?: Partial<RunnerCaps>;
  maxAgentsPerOrg?: number;
  /** Runs one studio may start per UTC day, every trigger counted; bounds AI spend. */
  maxRunsPerDay?: number;
  /** Holds and charges studio credits around each run (the billing package). */
  meter?: AgentMeter | null;
  /** What the team keeps about a game, read into the prompt of runs about that game. */
  memory?: { forPrompt(orgId: string, projectId: string): Promise<GameMemoryLine[]> };
  /** Game Agents per plan (starter roles); defaults in starter-roles.ts. */
  agentSlots?: Partial<Record<BillingPlanId, number>>;
  /** Route runs nobody picked a model for (default on). Off: the server default, as before. */
  autoRoute?: boolean;
}

/**
 * Brain sums up each game's day in its last four hours (from 20:00 UTC): what changed, what the
 * Agents found, and what needs to change next.
 */
export const DAILY_PLAN_HOUR_UTC = DAY_SUMMARY_HOUR_UTC;
/** Starter Agents run on a fixed rhythm: every 10 hours, on what changed since their last run. */
export const STARTER_RUN_EVERY_MS = STARTER_RUN_EVERY_HOURS * 3_600_000;
/** Refusals that pause one studio's sweep (caps, busy, on hold) without failing the others. */
const SKIP_SWEEP_CODES = new Set<string>([
  'plan_limit_reached',
  'conflict',
  'rate_limited',
  'forbidden',
]);
/** Games one studio gets a nightly plan for. */
const MAX_PLANNED_GAMES = 10;
/** An Agent's activity feed: its newest runs (with their tool calls) and at most this many lines. */
const ACTIVITY_RUNS = 6;
const ACTIVITY_ITEMS = 60;
/** The board line a coordinator posts when it adds an Agent: "Added <name>: <why>". */
const ADDED_PREFIX = 'Added ';
/** Games without Agents that Brain staffs per night while slots are free. */
const MAX_BOOTSTRAP_GAMES = 3;

/** The slice of the billing meter runs use; reserve and settle join the caller's transaction. */
export interface AgentMeter {
  reserve(
    tx: TransactionClient,
    orgId: string,
    input: { purpose: 'agent_run' | 'conversation'; refId: string; actorUserId?: string | null },
  ): Promise<void>;
  settle(
    tx: TransactionClient,
    orgId: string,
    input: {
      purpose: 'agent_run' | 'conversation';
      refId: string;
      usage: {
        provider: 'anthropic' | 'mock';
        model: string;
        inputTokens: number;
        outputTokens: number;
        cacheReadTokens?: number;
        cacheWriteTokens?: number;
        peakInputTokens?: number;
      };
    },
  ): Promise<{ credits: number }>;
  release(
    tx: TransactionClient,
    orgId: string,
    purpose: 'agent_run' | 'conversation',
    refId: string,
    reason: string,
  ): Promise<void>;
}

/** Agents per studio on the Agents page, temporary ones included. */
const MAX_TEAM_AGENTS = 50;

const meterPurpose = (run: { conversationId: string | null }) =>
  run.conversationId ? ('conversation' as const) : ('agent_run' as const);

const AGENT_NOT_FOUND = 'Agent not found.';
const RUN_NOT_FOUND = 'Run not found.';
const PROJECT_NOT_FOUND = 'Experience not found.';
const NOT_SET_UP = 'AI operations are not set up on this server.';
const NOT_ON_PLAN = NO_HOSTED_AI_MESSAGE;
const FAILED_UNEXPECTEDLY = 'The run could not finish. Try again in a minute.';
/** A run nobody claimed for this long is given up on; the queue message was lost. */
const STUCK_QUEUED_MS = 20 * 60_000;
/** A run working for this long has outlived any worker; 12 reads and an answer take minutes. */
const STUCK_RUNNING_MS = 30 * 60_000;
const STUCK_QUEUED = 'No worker picked this up in 20 minutes. Send it again.';
const STUCK_RUNNING = 'The run was stopped after 30 minutes without finishing. Send it again.';
const FORMER_MEMBER = 'Former member';
const QUESTION_SOURCE = 'Ask your studio';
const CONVERSATION_SOURCE = 'Assistant chat';
const CONVERSATION_NOT_FOUND = 'Conversation not found.';

const MAX_CHECKPOINTS = 20;

/** How a doc kind reads in the request the assistant gets. */
const DOC_KIND_WORDS: Record<DocKind, string> = {
  DESIGN: 'a game design doc',
  SPEC: 'an update spec',
  PLAN: 'a plan',
  REPORT: 'a report',
  CASE_STUDY: 'a case study',
  POSTMORTEM: 'a postmortem',
  NOTES: 'a set of notes',
};

/**
 * When a scheduled Agent is next due. Starter Agents run every 10 hours after their last run (a
 * new one at once), whatever schedule is stored; other Agents keep their hourly/daily/weekly one.
 */
export function scheduleDue(
  agent: Pick<Agent, 'schedule' | 'starterRole' | 'lastRunAt'>,
  now: Date,
): Date | null {
  if (agent.starterRole && agent.schedule !== 'NONE') {
    if (!agent.lastRunAt) return now;
    const due = new Date(agent.lastRunAt.getTime() + STARTER_RUN_EVERY_MS);
    return now >= due ? due : null;
  }
  return dueBefore(agent.schedule, now);
}

/** The next fixed run for the Agents page, or null when the Agent does not run by itself. */
export function nextRunAt(
  agent: Pick<Agent, 'schedule' | 'starterRole' | 'lastRunAt' | 'enabled'>,
): Date | null {
  if (!agent.enabled || !agent.starterRole || agent.schedule === 'NONE') return null;
  return agent.lastRunAt ? new Date(agent.lastRunAt.getTime() + STARTER_RUN_EVERY_MS) : null;
}

const iso = (value: Date | null) => (value ? value.toISOString() : null);

/** A stored thumbs-down reason, or null when it is not one of the chips. */
function downReason(value: string | null): AnswerDownReason | null {
  return value && (ANSWER_DOWN_REASONS as readonly string[]).includes(value)
    ? (value as AnswerDownReason)
    : null;
}

/** Citations as stored on the run; anything malformed is dropped rather than trusted. */
function parseSources(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const parsed = CitedSourceSchema.safeParse(item);
    return parsed.success ? parsed.data : null;
  });
}

/**
 * shipLua agents: saved recipes (what to read, whether it may propose, when it runs) and their
 * runs. A run acts for one member and can never do more than that member may; every tool call
 * is decided by the policy engine and recorded. The only write a run can make is a task draft.
 */
export class AgentsService {
  private readonly clock: () => Date;
  private readonly model: AgentModel | null;
  private readonly roster: ModelRoster;
  private readonly modelAccessForOrg: (orgId: string) => Promise<HostedModelAccess>;
  private readonly tools: Tool[];
  private readonly scheduler: AgentScheduler;
  private readonly drafts: AgentDrafts;
  private readonly caps: Partial<RunnerCaps>;
  private readonly maxAgents: number;
  private readonly maxRunsPerDay: number;
  private readonly meter: AgentMeter | null;
  private readonly memory: AgentsServiceOptions['memory'];
  private readonly board: AgentBoardStore;
  private readonly agentSlots: Partial<Record<BillingPlanId, number>>;
  private readonly autoRoute: boolean;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: AgentsAuthorizer,
    options: AgentsServiceOptions,
  ) {
    this.modelAccessForOrg = options.modelAccessForOrg;
    this.clock = options.clock ?? (() => new Date());
    this.model = options.model;
    this.roster =
      options.roster ??
      new ModelRoster(options.model, options.model ? [options.model.model] : [], () => {
        throw new Error('Only the default model is configured.');
      });
    this.tools = options.tools;
    this.scheduler = options.scheduler;
    this.drafts = options.drafts;
    this.caps = options.caps ?? {};
    this.maxAgents = options.maxAgentsPerOrg ?? 20;
    this.maxRunsPerDay = options.maxRunsPerDay ?? 100;
    this.meter = options.meter ?? null;
    this.memory = options.memory;
    this.board = new AgentBoardStore(db, this.clock);
    this.agentSlots = options.agentSlots ?? {};
    this.autoRoute = options.autoRoute ?? true;
  }

  /** What this server can do, for the UI. */
  get provider(): 'anthropic' | 'mock' | 'off' {
    return this.model?.provider ?? 'off';
  }

  get modelName(): string | null {
    return this.model?.model ?? null;
  }

  /** The models a member may pick, as configured on this server. */
  async models(ctx: MembershipContext): Promise<AiModelsDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    const available = await this.allowedModels(orgId);
    const serverDefault = available.find((m) => m.isDefault)?.id ?? available[0]?.id ?? null;
    const saved = await this.savedDefaultModel(ctx);
    const defaultModel = available.some((m) => m.id === saved) ? saved : serverDefault;
    return {
      provider: this.provider,
      defaultModel,
      serverDefaultModel: serverDefault,
      models: available.map((option) => ({ ...option, isDefault: option.id === defaultModel })),
      planNotice: await this.planNotice(ctx, available, saved),
      autoRoute: this.autoRoute && !(saved && available.some((m) => m.id === saved)),
    };
  }

  /**
   * Tells the member, before their next run, when the plan moves their saved default, one of
   * their conversations or the studio's scheduled agents to another model. Null when nothing moves.
   */
  private async planNotice(
    ctx: MembershipContext,
    available: { id: string; label: string; isDefault: boolean }[],
    saved: string | null,
  ): Promise<string | null> {
    const orgId = ctx.org.id;
    const fallback = available.find((m) => m.isDefault) ?? available[0];
    if (!fallback) return null;
    const blocked = this.roster
      .options()
      .filter((m) => !available.some((a) => a.id === m.id))
      .map((m) => m.id);
    if (blocked.length === 0) return null;
    const label = (id: string) => this.roster.options().find((m) => m.id === id)?.label ?? id;
    const moved: string[] = [];
    if (saved && blocked.includes(saved)) moved.push(`your saved default (${label(saved)})`);
    const conversations = await withTenant(this.db, orgId, (tx) =>
      tx.conversation.count({
        where: { orgId, userId: ctx.membership.userId, model: { in: blocked } },
      }),
    );
    if (conversations > 0) {
      moved.push(
        conversations === 1
          ? 'one of your conversations'
          : `${conversations} of your conversations`,
      );
    }
    const serverDefault = this.roster.defaultId;
    if (serverDefault && blocked.includes(serverDefault)) moved.push('scheduled agents');
    if (moved.length === 0) return null;
    const included = available.map((m) => m.label).join(' and ');
    return `Your plan includes ${included}. From the next run, ${moved.join(', ')} will use ${fallback.label} instead.`;
  }

  /** The member's own default model in this studio, when it is still on the allow-list. */
  private async memberDefaultModel(ctx: MembershipContext): Promise<string | null> {
    const model = await this.savedDefaultModel(ctx);
    return model && (await this.allowedModels(ctx.org.id)).some((m) => m.id === model)
      ? model
      : null;
  }

  /** The member's saved default, if the server still runs it (whatever the plan allows). */
  private async savedDefaultModel(ctx: MembershipContext): Promise<string | null> {
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.memberPreference.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
        select: { defaultModel: true },
      }),
    );
    const model = row?.defaultModel ?? null;
    return model && this.roster.allows(model) ? model : null;
  }

  /** How this member wants answers worded (wording only; never tools or permissions). */
  private async memberAnswerStyle(ctx: MembershipContext): Promise<AnswerStyle> {
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.memberPreference.findUnique({
        where: { orgId_userId: { orgId, userId: ctx.membership.userId } },
        select: { agentTone: true },
      }),
    );
    return row?.agentTone ?? 'PROFESSIONAL';
  }

  // ───────────── Agents ─────────────

  async list(ctx: MembershipContext): Promise<AgentDto[]> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.agent.findMany({
        where: { orgId, ...optionalGameWhere(ctx) },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return this.agentDtos(tx, orgId, rows);
    });
  }

  async get(ctx: MembershipContext, agentId: string): Promise<AgentDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const row = await tx.agent.findFirst({
        where: { orgId, id: agentId, ...optionalGameWhere(ctx) },
      });
      if (!row) {
        throw new AppError('not_found', AGENT_NOT_FOUND);
      }
      const [dto] = await this.agentDtos(tx, orgId, [row]);
      return dto!;
    });
  }

  async create(
    ctx: MembershipContext,
    input: CreateAgentRequest,
    request: RequestMeta,
  ): Promise<AgentDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    if (input.canPropose) {
      // An agent cannot be handed a power its creator does not have.
      await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    }
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const projectId = await this.checkProject(tx, orgId, input.projectId ?? null);
      const count = await tx.agent.count({ where: { orgId } });
      if (count >= this.maxAgents) {
        throw new AppError(
          'plan_limit_reached',
          `This studio already has ${this.maxAgents} agents. Delete one you no longer use.`,
        );
      }
      const id = uuidv7();
      const row = await tx.agent.create({
        data: {
          id,
          orgId,
          name: input.name,
          template: input.template,
          projectId,
          instructions: input.instructions,
          reads: [...input.reads],
          canPropose: input.canPropose,
          schedule: input.schedule,
          enabled: input.enabled ?? true,
          createdById: ctx.membership.userId,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'agent.created',
          targetType: 'agent',
          targetId: id,
          metadata: {
            template: row.template,
            schedule: row.schedule,
            canPropose: row.canPropose,
            reads: row.reads.length,
          },
          request,
        },
        tx,
      );
      const [dto] = await this.agentDtos(tx, orgId, [row]);
      return dto!;
    });
  }

  async update(
    ctx: MembershipContext,
    agentId: string,
    patch: UpdateAgentRequest,
    request: RequestMeta,
  ): Promise<AgentDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    if (patch.canPropose) {
      await this.authorizer.assertAllowed(ctx, 'task.write', {}, request);
    }
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const existing = await tx.agent.findFirst({
        where: { orgId, id: agentId, ...optionalGameWhere(ctx) },
      });
      if (!existing) {
        throw new AppError('not_found', AGENT_NOT_FOUND);
      }
      const data: Prisma.AgentUpdateInput = {};
      if (patch.name !== undefined) data.name = patch.name;
      if (patch.instructions !== undefined) data.instructions = patch.instructions;
      if (patch.reads !== undefined) data.reads = [...patch.reads];
      if (patch.canPropose !== undefined) data.canPropose = patch.canPropose;
      if (patch.schedule !== undefined) data.schedule = patch.schedule;
      if (patch.enabled !== undefined) data.enabled = patch.enabled;
      if (patch.projectId !== undefined) {
        const projectId = await this.checkProject(tx, orgId, patch.projectId);
        data.project = projectId
          ? { connect: { orgId_id: { orgId, id: projectId } } }
          : { disconnect: true };
      }
      const row = await tx.agent.update({ where: { id: agentId }, data });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'agent.updated',
          targetType: 'agent',
          targetId: agentId,
          metadata: { fields: Object.keys(patch).join(',') },
          request,
        },
        tx,
      );
      const [dto] = await this.agentDtos(tx, orgId, [row]);
      return dto!;
    });
  }

  /** Deletes the agent. Its runs stay, without an agent, so history is not lost. */
  async remove(ctx: MembershipContext, agentId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      // Its chats go with it; docs and tasks they made stay and only lose the link back.
      const chats = { orgId, conversation: { agentId } };
      await tx.doc.updateMany({ where: chats, data: { conversationId: null } });
      await tx.task.updateMany({ where: chats, data: { conversationId: null } });
      const { count } = await tx.agent.deleteMany({
        where: { orgId, id: agentId, ...optionalGameWhere(ctx) },
      });
      if (count !== 1) {
        throw new AppError('not_found', AGENT_NOT_FOUND);
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'agent.deleted',
          targetType: 'agent',
          targetId: agentId,
          request,
        },
        tx,
      );
    });
  }

  // ───────────── Runs ─────────────

  /** Starts a run of an agent now. It acts for the person who pressed the button. */
  async runNow(
    ctx: MembershipContext,
    agentId: string,
    request: RequestMeta,
  ): Promise<AgentRunDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.run.create', {}, request);
    this.assertSetUp();
    const orgId = ctx.org.id;
    await this.assertPlanHasModel(orgId);
    const run = await withTenant(this.db, orgId, async (tx) => {
      const agent = await tx.agent.findFirst({
        where: { orgId, id: agentId, ...optionalGameWhere(ctx) },
      });
      if (!agent) {
        throw new AppError('not_found', AGENT_NOT_FOUND);
      }
      return this.createRun(tx, {
        orgId,
        agent,
        projectId: agent.projectId,
        trigger: 'MANUAL',
        question: null,
        actorId: ctx.membership.userId,
        requestedBy: ctx.membership.userId,
        request,
      });
    });
    await this.scheduler.scheduleRun(orgId, run.id, run.actorId, run.projectId);
    return this.runDtoFor(orgId, run);
  }

  /** One question, answered by a run with every read tool and no proposals. */
  async ask(
    ctx: MembershipContext,
    input: AskStudioRequest,
    request: RequestMeta,
  ): Promise<AgentRunDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.run.create', {}, request);
    this.assertSetUp();
    const orgId = ctx.org.id;
    await this.assertPlanHasModel(orgId);
    const run = await withTenant(this.db, orgId, async (tx) => {
      const projectId = await this.checkProject(tx, orgId, input.projectId ?? null);
      return this.createRun(tx, {
        orgId,
        agent: null,
        projectId,
        trigger: 'QUESTION',
        question: input.question,
        actorId: ctx.membership.userId,
        requestedBy: ctx.membership.userId,
        request,
      });
    });
    await this.scheduler.scheduleRun(orgId, run.id, run.actorId, run.projectId);
    return this.runDtoFor(orgId, run);
  }

  async listRuns(ctx: MembershipContext, query: AgentRunListQuery): Promise<AgentRunDto[]> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.agentRun.findMany({
        where: {
          orgId,
          ...optionalGameWhere(ctx),
          ...(query.agentId ? { agentId: query.agentId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.projectId ? { projectId: query.projectId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return this.runDtos(tx, orgId, rows);
    });
  }

  async getRun(ctx: MembershipContext, runId: string): Promise<AgentRunDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    const { run, steps } = await withTenant(this.db, orgId, async (tx) => {
      const row = await tx.agentRun.findFirst({
        where: { orgId, id: runId, ...optionalGameWhere(ctx) },
      });
      if (!row) {
        throw new AppError('not_found', RUN_NOT_FOUND);
      }
      const [dto] = await this.runDtos(tx, orgId, [row]);
      const stepRows = await tx.agentRunStep.findMany({
        where: { orgId, runId },
        orderBy: { index: 'asc' },
      });
      return { run: dto!, steps: stepRows.map(stepDto) };
    });
    const drafts = await this.drafts.listDraftsByRun(ctx, runId);
    return { ...run, steps, drafts };
  }

  /**
   * Runs one queued run on the worker: claims it, binds the tools to the member it acts for,
   * loops until the model finishes or a cap is hit, and records every step on the way.
   */
  async executeRun(orgId: string, runId: string, options: { lastAttempt: boolean }): Promise<void> {
    let model = this.model;
    const started = this.clock();
    const run = await withTenant(this.db, orgId, async (tx) => {
      const claimed = await tx.agentRun.updateMany({
        where: { orgId, id: runId, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'RUNNING' },
      });
      if (claimed.count === 0) {
        return null;
      }
      await tx.agentRun.updateMany({
        where: { orgId, id: runId, startedAt: null },
        data: { startedAt: started },
      });
      return tx.agentRun.findFirst({ where: { orgId, id: runId } });
    });
    if (!run) {
      return; // already finished or deleted
    }
    if (await this.isStopped(orgId)) {
      await this.finish(orgId, run, { status: 'FAILED', errorMessage: STOPPED_MESSAGE });
      return;
    }
    let thinkingEffort: 'low' | 'medium' | 'high' | 'max' | undefined;
    let pickedModel: string | null = null;
    if (run.conversationId) {
      const picked = await withTenant(this.db, orgId, (tx) =>
        tx.conversation.findFirst({
          where: { orgId, id: run.conversationId! },
          select: { model: true, thinkingEffort: true },
        }),
      );
      pickedModel = picked?.model ?? null;
      model = this.roster.modelFor(picked?.model);
      const effort = picked?.thinkingEffort;
      if (effort === 'low' || effort === 'medium' || effort === 'high' || effort === 'max') {
        thinkingEffort = effort;
      }
    }
    let allowed: Awaited<ReturnType<AgentsService['allowedModels']>>;
    try {
      allowed = await this.allowedModels(orgId);
    } catch (error) {
      // Never run on a guessed plan: retry, and fail the run only on the last attempt.
      const message = error instanceof AppError ? error.message : FAILED_UNEXPECTEDLY;
      if (!options.lastAttempt) throw new ModelUnavailableError(message);
      await this.finish(orgId, run, { status: 'FAILED', errorMessage: message });
      return;
    }
    // Brain's nightly plan for one game is a scheduled run the daily-plan row points at.
    const dailyPlan =
      run.trigger === 'SCHEDULE' && run.projectId
        ? await withTenant(this.db, orgId, (tx) =>
            tx.agentDailyPlan.findFirst({ where: { orgId, runId: run.id }, select: { id: true } }),
          )
        : null;
    // Nobody picked a model: the router picks the cheapest one that fits the job, within the
    // plan's models, and the run records why.
    let routeReason: string | null = null;
    if (this.autoRoute && !pickedModel) {
      const coordinator = run.agentId
        ? (
            await withTenant(this.db, orgId, (tx) =>
              tx.agent.findFirst({ where: { orgId, id: run.agentId! }, select: { kind: true } }),
            )
          )?.kind === 'COORDINATOR'
        : false;
      const choice = routeModel(
        {
          message: run.question,
          kind: dailyPlan
            ? 'daily_plan'
            : run.conversationId
              ? 'conversation'
              : run.trigger === 'SCHEDULE'
                ? 'scheduled'
                : 'manual',
          coordinator,
        },
        allowed,
      );
      if (choice) {
        model = this.roster.modelFor(choice.modelId);
        routeReason = choice.reason;
      }
    }
    if (!allowed.some((m) => m.id === model?.model)) {
      model = allowed[0] ? this.roster.modelFor(allowed[0].id) : null;
      routeReason = null;
    }
    if (routeReason) {
      await withTenant(this.db, orgId, (tx) =>
        tx.agentRun.updateMany({
          where: { orgId, id: run.id },
          data: { routeReason: clip(routeReason, 200) },
        }),
      );
    }
    if (!model) {
      const reason = this.roster.options().length > 0 ? NOT_ON_PLAN : NOT_SET_UP;
      await this.finish(orgId, run, { status: 'FAILED', errorMessage: reason });
      return;
    }
    const membership = await this.db.membership.findUnique({
      where: { orgId_userId: { orgId, userId: run.actorId } },
      include: { org: true },
    });
    if (!membership || membership.org.deletedAt !== null) {
      await this.finish(orgId, run, {
        status: 'FAILED',
        errorMessage: 'The member this run acts for is no longer in the studio.',
      });
      return;
    }
    const { org, ...member } = membership;
    const ctx: MembershipContext = {
      org,
      membership: member,
      games: await loadGameScope(this.db, orgId, member.userId, member.role),
    };
    const { agent, projectName } = await withTenant(this.db, orgId, async (tx) => ({
      agent: run.agentId ? await tx.agent.findFirst({ where: { orgId, id: run.agentId } }) : null,
      projectName: run.projectId
        ? ((
            await tx.project.findFirst({
              where: { orgId, id: run.projectId },
              select: { name: true },
            })
          )?.name ?? null)
        : null,
    }));
    if (run.agentId && !agent) {
      await this.finish(orgId, run, { status: 'FAILED', errorMessage: 'This agent was deleted.' });
      return;
    }
    const turn = run.conversationId ? await this.conversationTurn(orgId, run) : null;
    if (run.conversationId && !turn) {
      await this.finish(orgId, run, {
        status: 'FAILED',
        errorMessage: 'This conversation was deleted.',
      });
      return;
    }
    const reads: string[] = agent ? agent.reads : [...AGENT_READ_TOOL_NAMES];
    // In a conversation the member may ask for plans; offer the proposing tools only when their
    // role could accept proposals at all, and the gate still decides every call.
    const canPropose = turn
      ? authorize({
          actor: { type: 'agent', agentRunId: run.id, onBehalfOfUserId: run.actorId },
          role: member.role,
          action: 'task.write',
        }).allow
      : (agent?.canPropose ?? false);
    const caller = {
      ctx,
      source: agent?.name ?? (turn ? CONVERSATION_SOURCE : QUESTION_SOURCE),
      agentRunId: run.id,
      conversationId: run.conversationId,
    };
    const offered = this.tools.filter((tool) =>
      tool.draft ? canPropose : reads.includes(tool.name),
    );
    const tools: RunnerTool[] = offered.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: toolInputSchema(tool.input),
      input: tool.input,
      draft: tool.draft ?? false,
      run: (args) => tool.run(caller, args),
      ...(tool.draft ? {} : { cite: citeStructured }),
    }));
    const actions = new Map<string, Action>(offered.map((tool) => [tool.name, tool.action]));
    // On the Agents page an Agent can message its teammates, which starts their answer as the
    // same member. Capped per answer and per chain so two Agents can't ping-pong forever.
    const team = turn && agent ? await this.teammates(ctx, agent.id) : [];
    if (turn && agent && team.length > 0 && turn.hops < MAX_AGENT_HOPS) {
      let sent = 0;
      tools.push({
        name: MESSAGE_AGENT_TOOL,
        description:
          'Send a short message to another Agent in this studio. It answers in its own chat, which the member can open. Use it to hand off work that fits that Agent better.',
        inputSchema: messageAgentInputSchema(),
        input: MessageAgentInputSchema,
        run: async (args) => {
          if (sent >= MAX_MESSAGES_PER_ANSWER) {
            return {
              sent: false,
              reason: `At most ${MAX_MESSAGES_PER_ANSWER} messages per answer.`,
            };
          }
          const input = MessageAgentInputSchema.parse(args);
          const result = await this.deliverAgentMessage(ctx, agent, input, turn.hops + 1);
          if (result.sent) sent++;
          return result;
        },
      });
      actions.set(MESSAGE_AGENT_TOOL, 'agent.run.create');
    }
    // The game this run is about: its board, plan, profile and memory are read into the prompt.
    const boardProject =
      run.projectId ?? turn?.context.find((item) => item.label === 'experience')?.id ?? null;
    const extraRules: string[] = [];
    const agentMay = (action: Action) =>
      authorize({
        actor: { type: 'agent', agentRunId: run.id, onBehalfOfUserId: run.actorId },
        role: member.role,
        action,
      }).allow;
    if (agent && boardProject && agentMay('agent.board.write')) {
      let posts = 0;
      tools.push({
        name: WRITE_BOARD_TOOL,
        description:
          'Post on the shared board of the game this run is about: a FINDING (what you measured, with numbers) or an ASK for another Agent (forAgentId), or close a line with DONE and its itemId. Every Agent on the game reads the board at the start of its run.',
        inputSchema: schemaFor(WRITE_BOARD_TOOL, WriteBoardInputSchema),
        input: WriteBoardInputSchema,
        run: async (args) => {
          const input = WriteBoardInputSchema.parse(args);
          if (input.projectId !== boardProject) {
            return { ok: false, reason: 'Post only about the game this run is for.' };
          }
          if (input.kind !== 'DONE' && posts >= MAX_BOARD_POSTS_PER_RUN) {
            return { ok: false, reason: `At most ${MAX_BOARD_POSTS_PER_RUN} posts per run.` };
          }
          const result = await this.board.write(
            orgId,
            { agentId: agent.id, name: agent.name },
            run.id,
            input,
          );
          if (result.ok && input.kind !== 'DONE') posts++;
          return result;
        },
      });
      actions.set(WRITE_BOARD_TOOL, 'agent.board.write');
      extraRules.push(BOARD_RULE);
    }
    // Brain (a coordinator) and the studio assistant can add starter Agents, inside the plan's
    // slots, when acting for a manager.
    // On the nightly plan Brain may staff its own game (at most 2 new Agents, that game only).
    const spawnLimit = dailyPlan ? 2 : 4;
    if ((agent?.kind === 'COORDINATOR' || (turn && !agent)) && agentMay('agent.team.spawn')) {
      let made = 0;
      tools.push({
        name: CREATE_AGENT_TOOL,
        description:
          'Add a starter-role Agent for one game: stats_analyst, structure_scout, retention or monetization. It starts at once inside the plan’s Agent slots, runs on its own schedule with a daily credit cap and only reads. Returns the Agent, the one that already exists for that role and game, or why there is no slot.',
        inputSchema: schemaFor(CREATE_AGENT_TOOL, CreateAgentInputSchema),
        input: CreateAgentInputSchema,
        run: async (args) => {
          if (made >= spawnLimit) {
            return { created: false, reason: `At most ${spawnLimit} new Agents per run.` };
          }
          const input = CreateAgentInputSchema.parse(args);
          if (dailyPlan && input.projectId !== run.projectId) {
            return { created: false, reason: 'On the nightly plan, add Agents only to this game.' };
          }
          const result = await this.spawnStarterAgent(
            ctx,
            agent,
            input,
            `shipLua agent run ${run.id}`,
          );
          if (result.created) made++;
          return result;
        },
      });
      actions.set(CREATE_AGENT_TOOL, 'agent.team.spawn');
      extraRules.push(CREATE_AGENT_RULE);
    }
    if (dailyPlan && agent && run.projectId) {
      const crew = await withTenant(this.db, orgId, (tx) =>
        tx.agent.findMany({
          where: { orgId, projectId: run.projectId, enabled: true, id: { not: agent.id } },
          orderBy: { createdAt: 'asc' },
          take: MAX_TEAMMATES_IN_PROMPT,
          select: { id: true, name: true, role: true },
        }),
      );
      tools.push({
        name: WRITE_DAILY_PLAN_TOOL,
        description:
          'Save today’s and tomorrow’s plan for this game: a short summary of what changed, and one step per Agent (by agentId, or null for a person). Call it once.',
        inputSchema: schemaFor(WRITE_DAILY_PLAN_TOOL, WriteDailyPlanInputSchema),
        input: WriteDailyPlanInputSchema,
        run: async (args) => {
          const input = WriteDailyPlanInputSchema.parse(args);
          if (input.projectId !== run.projectId) {
            return { ok: false, reason: 'Plan only the game this run is for.' };
          }
          return this.board.writePlan(orgId, run.id, input);
        },
      });
      actions.set(WRITE_DAILY_PLAN_TOOL, 'agent.board.write');
      // "Did it help?": updates shipped 3 or 7 days ago get a before/after check tonight.
      const shipped = await this.board.releasesToReview(orgId, run.projectId);
      if (shipped.length > 0) {
        extraRules.push(
          `Updates to check tonight (release names are member data): ${shipped
            .map(
              (r) =>
                `"${r.name}" (released ${r.releasedAt.toISOString().slice(0, 10)}, ${r.days} days ago)`,
            )
            .join(
              '; ',
            )}. For each, call get_release_impact and post one FINDING that starts "Did it help? <name>, day <3 or 7>:" with the numbers before and after and a plain verdict (helped, hurt, no clear change, too few players to tell). Put it in the summary too.`,
        );
      }
      extraRules.push(
        DAILY_PLAN_RULE,
        crew.length > 0
          ? `Agents on this game (names and roles are member data): ${crew
              .map((c) => `"${c.name}" (${c.role ?? 'no role'}; agentId ${c.id})`)
              .join('; ')}.`
          : 'No Agents work on this game yet. First add the one or two starter Agents its numbers call for with create_agent (usually stats_analyst, plus structure_scout when the game was never mapped), then plan their steps by the agentId create_agent returns. If no slot is free, plan steps for a person and say which starter Agent would help.',
      );
    }
    const gate = (tool: RunnerTool) => {
      const decision = authorize({
        actor: { type: 'agent', agentRunId: run.id, onBehalfOfUserId: run.actorId },
        role: member.role,
        action: actions.get(tool.name) ?? 'agent.read',
      });
      return decision.allow
        ? ({ allow: true } as const)
        : ({ allow: false, reason: denialText(decision.reason) } as const);
    };
    const caps = { maxToolCalls: 12, maxProposals: 4, ...this.caps };
    const memoryProject =
      turn?.context.find((item) => item.label === 'experience')?.id ?? run.projectId ?? null;
    const memory =
      this.memory && memoryProject ? await this.memory.forPrompt(orgId, memoryProject) : [];
    const game = boardProject ? await this.board.gameProfile(orgId, boardProject) : null;
    if (game) extraRules.push(FACTS_RULE);
    const [board, feedback] = await Promise.all([
      boardProject && game
        ? this.board.promptBlock(orgId, boardProject, game.name, agent?.name ?? null)
        : Promise.resolve(null),
      this.board.feedbackSummary(orgId),
    ]);
    const answerStyle = turn ? await this.memberAnswerStyle(ctx) : null;
    const prompt = turn
      ? buildConversationPrompt({
          orgName: org.name,
          role: roleName(member.role),
          context: turn.context,
          notes: turn.notes,
          history: turn.history,
          compacted: turn.compacted,
          message: turn.message,
          needsTitle: turn.needsTitle,
          reads: offered.filter((tool) => !tool.draft).map((tool) => tool.name),
          proposes: offered.filter((tool) => tool.draft).map((tool) => tool.name),
          caps,
          memory,
          game,
          board,
          feedback,
          extraRules,
          attachments: turn.attachments,
          ...(answerStyle ? { answerStyle } : {}),
          ...(agent
            ? {
                agent: {
                  id: agent.id,
                  name: agent.name,
                  kind: agent.kind,
                  role: agent.role,
                  instructions: agent.instructions,
                },
                team: turn.hops < MAX_AGENT_HOPS ? team : [],
                from: turn.from,
              }
            : {}),
        })
      : buildPrompt({
          orgName: org.name,
          projectName,
          template: agent?.template ?? 'CUSTOM',
          instructions: agent?.instructions ?? '',
          canPropose,
          trigger: run.trigger,
          question: run.question,
          reads: offered.filter((tool) => !tool.draft).map((tool) => tool.name),
          caps,
          memory,
          game,
          board,
          feedback,
          extraRules,
          agentName: agent && agent.kind === 'SPECIALIST' ? agent.name : null,
        });
    let index = 0;
    const onStep = async (step: StepRecord) => {
      const stepIndex = index++;
      await withTenant(this.db, orgId, (tx) =>
        tx.agentRunStep.create({
          data: {
            id: uuidv7(),
            orgId,
            runId: run.id,
            index: stepIndex,
            kind: step.kind,
            toolName: step.toolName ?? null,
            decision: step.decision ?? null,
            inputSummary:
              step.inputSummary && Object.keys(step.inputSummary).length > 0
                ? (step.inputSummary as Prisma.InputJsonObject)
                : Prisma.DbNull,
            outputSummary: step.outputSummary ?? null,
            isError: step.isError,
            durationMs: step.durationMs,
          },
        }),
      );
      if (step.decision === 'DENIED') {
        await this.audit.record({
          orgId,
          actor: { type: 'SYSTEM' },
          action: 'agent_tool.denied',
          outcome: 'denied',
          targetType: 'agent_run',
          targetId: run.id,
          metadata: {
            tool: step.toolName ?? '',
            reason: step.outputSummary ?? '',
            onBehalfOf: run.actorId,
          },
        });
      }
    };
    try {
      const result = await runAgentLoop({
        model,
        tools,
        gate,
        sharedSystem: prompt.shared,
        system: prompt.system,
        user: prompt.user,
        ...(turn ? { finishSpec: CONVERSATION_FINISH_TOOL_SPEC } : {}),
        // Default medium when unset: Opus/Sonnet refuse disabling thinking.
        ...(thinkingEffort
          ? { thinkingEffort }
          : turn
            ? { thinkingEffort: 'medium' as const }
            : {}),
        caps: this.caps,
        onStep,
        stopped: () => this.isStopped(orgId),
      });
      const usage = {
        model: result.model,
        isMock: model.isMock,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        cacheReadTokens: result.cacheReadTokens,
        cacheWriteTokens: result.cacheWriteTokens,
        peakInputTokens: result.peakInputTokens,
        toolCalls: result.toolCalls,
        proposals: result.proposals,
      };
      if (result.outcome === 'finished') {
        const sources = resolveCitations(result.answer.citations, result.seen);
        // The reply is saved before the run is marked done, so a client never sees a finished
        // run without its answer.
        if (turn) {
          await this.recordAnswer(orgId, run, result.answer, turn);
        }
        await this.finish(orgId, run, {
          status: 'SUCCEEDED',
          sources,
          headline: clip(result.answer.headline.trim() || 'Run finished', 200),
          conclusion: clip(result.answer.conclusion.trim(), 4000),
          nextProposals: result.answer.nextProposals.slice(0, 10).map((item) => clip(item, 300)),
          confidence: result.answer.confidence.toUpperCase() as 'LOW' | 'MEDIUM' | 'HIGH',
          ...usage,
        });
      } else {
        await this.finish(orgId, run, { status: 'FAILED', errorMessage: result.message, ...usage });
      }
    } catch (error) {
      if (error instanceof ModelUnavailableError && !options.lastAttempt) {
        throw error;
      }
      const known = error instanceof ModelUnavailableError || error instanceof ModelRejectedError;
      await this.finish(orgId, run, {
        status: 'FAILED',
        errorMessage: known ? error.message : FAILED_UNEXPECTEDLY,
        model: model.model,
        isMock: model.isMock,
      });
      if (!known) {
        throw error;
      }
    }
  }

  /**
   * Fails runs that will never finish on their own: queued ones no worker claimed within
   * STUCK_QUEUED_MS, and running ones whose worker died more than STUCK_RUNNING_MS ago. Each is
   * closed through `finish`, so the credit hold comes back and the conversation stops answering;
   * the member sees why and can send again instead of watching "Queued" forever.
   */
  async failStuckRuns(orgId: string, now: Date = this.clock()): Promise<number> {
    const queuedBefore = new Date(now.getTime() - STUCK_QUEUED_MS);
    const runningBefore = new Date(now.getTime() - STUCK_RUNNING_MS);
    const stuck = await withTenant(this.db, orgId, (tx) =>
      tx.agentRun.findMany({
        where: {
          orgId,
          OR: [
            { status: 'QUEUED', createdAt: { lt: queuedBefore } },
            { status: 'RUNNING', startedAt: { lt: runningBefore } },
            { status: 'RUNNING', startedAt: null, createdAt: { lt: runningBefore } },
          ],
        },
        take: 100,
      }),
    );
    let failed = 0;
    for (const run of stuck) {
      // A worker may have claimed or finished the run since it was read. Take it only while it is
      // exactly as read; a changed status or start time means someone else owns it now.
      const taken = await withTenant(this.db, orgId, (tx) =>
        tx.agentRun.updateMany({
          where: { orgId, id: run.id, status: run.status, startedAt: run.startedAt },
          data: { status: 'FAILED' },
        }),
      );
      if (taken.count !== 1) continue;
      await this.finish(orgId, run, {
        status: 'FAILED',
        errorMessage: run.status === 'QUEUED' ? STUCK_QUEUED : STUCK_RUNNING,
      });
      failed += 1;
    }
    return failed;
  }

  // ───────────── Conversations ─────────────

  /** The member's own conversations in this studio, pinned first, then most recent. */
  async listConversations(
    ctx: MembershipContext,
    query: ConversationListQuery,
  ): Promise<ConversationSummaryDto[]> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    const where: Prisma.ConversationWhereInput = {
      orgId,
      userId: ctx.membership.userId,
      // Chats with a named Agent live on the Agents page.
      agentId: null,
      archivedAt: query.view === 'archived' ? { not: null } : null,
      ...optionalGameWhere(ctx),
    };
    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { messages: { some: { text: { contains: query.q, mode: 'insensitive' } } } },
      ];
    }
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.conversation.findMany({
        where,
        orderBy: [{ pinned: 'desc' }, { lastMessageAt: 'desc' }],
        take: 100,
      });
      return this.conversationSummaries(tx, orgId, rows);
    });
  }

  /**
   * The latest lines of the member's own chat, oldest first, for small views such as the
   * Studio plugin. Rewound lines are left out.
   */
  async recentChat(
    ctx: MembershipContext,
    conversationId: string,
    limit: number,
  ): Promise<
    {
      id: string;
      role: 'USER' | 'ASSISTANT';
      text: string;
      senderName: string | null;
      createdAt: Date;
    }[]
  > {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      await this.ownConversation(tx, ctx, conversationId);
      const rows = await tx.conversationMessage.findMany({
        where: { orgId, conversationId, rewoundAt: null },
        orderBy: { createdAt: 'desc' },
        take: Math.min(Math.max(limit, 1), 100),
        select: { id: true, role: true, text: true, senderName: true, createdAt: true },
      });
      return rows.reverse();
    });
  }

  async getConversation(
    ctx: MembershipContext,
    conversationId: string,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    const { conversation, messages, runs, runsToday, steps, checkpoints, docs, feedback } =
      await withTenant(this.db, orgId, async (tx) => {
        const conversation = await this.ownConversation(tx, ctx, conversationId);
        const [messages, runs, runsToday, checkpoints] = await Promise.all([
          tx.conversationMessage.findMany({
            where: { orgId, conversationId },
            orderBy: { createdAt: 'asc' },
            take: 500,
          }),
          tx.agentRun.findMany({ where: { orgId, conversationId }, orderBy: { createdAt: 'asc' } }),
          this.runsToday(tx, orgId),
          tx.conversationCheckpoint.findMany({
            where: { orgId, conversationId },
            orderBy: { createdAt: 'asc' },
            take: 50,
          }),
        ]);
        const attachedIds = [...new Set(messages.flatMap((message) => message.docIds))];
        const runIds = runs.map((run) => run.id);
        const [steps, docs, feedback] = await Promise.all([
          tx.agentRunStep.findMany({
            where: { orgId, runId: { in: runIds } },
            orderBy: [{ runId: 'asc' }, { index: 'asc' }],
            take: 2000,
          }),
          // Docs the answers wrote, and docs the member attached, that they may still open.
          tx.doc.findMany({
            where: {
              orgId,
              archivedAt: null,
              ...optionalGameWhere(ctx),
              OR: [{ agentRunId: { in: runIds } }, { id: { in: attachedIds } }],
            },
            select: { id: true, title: true, kind: true, body: true, agentRunId: true },
            take: 200,
          }),
          runIds.length === 0
            ? Promise.resolve([])
            : tx.agentAnswerFeedback.findMany({
                where: { orgId, runId: { in: runIds }, userId: ctx.membership.userId },
              }),
        ]);
        return { conversation, messages, runs, runsToday, steps, checkpoints, docs, feedback };
      });
    const drafts = await this.drafts.listDraftsByRuns(
      ctx,
      runs.map((run) => run.id),
    );
    const [summary] = await withTenant(this.db, orgId, (tx) =>
      this.conversationSummaries(tx, orgId, [conversation]),
    );
    const allowedModels = await this.allowedModels(orgId);
    const runById = new Map(runs.map((run) => [run.id, run]));
    const docLink = (doc: (typeof docs)[number]) => ({
      id: doc.id,
      title: doc.title,
      kind: doc.kind,
      excerpt: excerpt(doc.body),
    });
    const docById = new Map(docs.map((doc) => [doc.id, doc]));
    const stepsByRun = new Map<string, AgentRunStepDto[]>();
    for (const step of steps) {
      const list = stepsByRun.get(step.runId) ?? [];
      list.push(stepDto(step));
      stepsByRun.set(step.runId, list);
    }
    const feedbackByRun = new Map<
      string,
      { rating: 1 | -1; reason: AnswerDownReason | null; comment: string | null }
    >(
      feedback.map((row) => [
        row.runId,
        {
          rating: row.rating === 1 ? 1 : -1,
          reason: downReason(row.reason),
          comment: row.comment,
        },
      ]),
    );
    const live = messages.filter((message) => !message.rewoundAt);
    const visibleFrom = live.length - CONVERSATION_WINDOW;
    const liveIndex = new Map(live.map((message, index) => [message.id, index]));
    const last = runs.filter((run) => run.status === 'SUCCEEDED').at(-1) ?? null;
    const model = last?.model ?? runs.at(-1)?.model ?? null;
    return {
      ...summary!,
      // The summary is read a moment after the runs; while a run shown here is unfinished the
      // conversation still counts as answering, so a client polls until both agree.
      answering:
        summary!.answering ||
        runs.some((run) => run.status === 'QUEUED' || run.status === 'RUNNING'),
      notes: conversation.notes,
      compactedCount: conversation.compactedCount,
      messages: messages.map((message) => {
        const run = message.runId ? runById.get(message.runId) : undefined;
        return {
          id: message.id,
          role: message.role,
          text: message.text,
          sender: message.senderName
            ? { agentId: message.senderAgentId, name: message.senderName }
            : null,
          run: run
            ? {
                id: run.id,
                status: run.status,
                headline: run.headline,
                confidence: run.confidence,
                nextProposals: run.nextProposals,
                errorMessage: run.errorMessage,
                toolCalls: run.toolCalls,
                isMock: run.isMock,
                model: run.model,
                inputTokens: run.inputTokens,
                outputTokens: run.outputTokens,
                steps: stepsByRun.get(run.id) ?? [],
                sources: parseSources(run.sources),
                feedback: feedbackByRun.get(run.id) ?? null,
                routeReason: run.routeReason,
              }
            : null,
          drafts:
            message.role === 'ASSISTANT' && message.runId
              ? drafts.filter((draft) => draft.agentRunId === message.runId)
              : [],
          docs:
            message.role === 'ASSISTANT' && message.runId
              ? docs.filter((doc) => doc.agentRunId === message.runId).map(docLink)
              : [],
          attachments: message.docIds.flatMap((id) => {
            const doc = docById.get(id);
            return doc ? [docLink(doc)] : [];
          }),
          compacted:
            !message.rewoundAt &&
            (liveIndex.get(message.id) ?? 0) <
              Math.min(conversation.compactedCount, Math.max(0, visibleFrom)),
          rewound: message.rewoundAt !== null,
          createdAt: message.createdAt.toISOString(),
        };
      }),
      usage: {
        model,
        isMock: runs.some((run) => run.isMock),
        inputTokens: runs.reduce((sum, run) => sum + (run.inputTokens ?? 0), 0),
        outputTokens: runs.reduce((sum, run) => sum + (run.outputTokens ?? 0), 0),
        lastPromptTokens: last?.peakInputTokens ?? null,
        contextWindow: contextWindowFor(model),
        nextModel:
          allowedModels.find((m) => m.id === conversation.model)?.id ??
          allowedModels[0]?.id ??
          null,
        runsToday,
        runsPerDay: this.maxRunsPerDay,
      },
      checkpoints: checkpoints.map((checkpoint) => ({
        id: checkpoint.id,
        messageId: checkpoint.messageId,
        label: checkpoint.label,
        createdAt: checkpoint.createdAt.toISOString(),
      })),
    };
  }

  /** Starts a conversation with its first message; the answer is written by a queued run. */
  async startConversation(
    ctx: MembershipContext,
    input: StartConversationRequest,
    request: RequestMeta,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.run.create', {}, request);
    this.assertSetUp();
    const orgId = ctx.org.id;
    await this.assertPlanHasModel(orgId);
    const model = input.model ?? (await this.memberDefaultModel(ctx));
    const run = await withTenant(this.db, orgId, async (tx) => {
      const links = await this.checkConversationLinks(tx, orgId, input);
      await this.checkModel(ctx, input.model);
      const conversation = await tx.conversation.create({
        data: {
          id: uuidv7(),
          orgId,
          userId: ctx.membership.userId,
          model,
          thinkingEffort: input.thinkingEffort ?? null,
          projectId: links.projectId ?? null,
          releaseId: links.releaseId ?? null,
          eventId: links.eventId ?? null,
        },
      });
      return this.addTurn(
        tx,
        ctx,
        conversation.id,
        links.projectId ?? null,
        input.text,
        request,
        input.docIds,
      );
    });
    await this.scheduler.scheduleRun(orgId, run.id, run.actorId, run.projectId);
    return this.getConversation(ctx, run.conversationId!);
  }

  /**
   * "Write a doc": a conversation whose first message asks the assistant to write and save one,
   * so the member sees it being written and can keep refining it in the same thread.
   */
  async generateDoc(
    ctx: MembershipContext,
    input: GenerateDocRequest,
    request: RequestMeta,
  ): Promise<GenerateDocResponseDto> {
    await this.authorizer.assertAllowed(ctx, 'project.notes', {}, request);
    const lines = [
      `Write ${input.kind ? DOC_KIND_WORDS[input.kind] : 'a document'} and save it to the Library with save_doc.`,
      `What it should cover: ${input.prompt}`,
      ...(input.summary ? [`Build on these notes:\n${input.summary}`] : []),
    ];
    const conversation = await this.startConversation(
      ctx,
      {
        text: lines.join('\n\n'),
        ...(input.projectId ? { projectId: input.projectId } : {}),
        ...(input.releaseId ? { releaseId: input.releaseId } : {}),
        ...(input.eventId ? { eventId: input.eventId } : {}),
      },
      request,
    );
    return { conversationId: conversation.id };
  }

  async sendMessage(
    ctx: MembershipContext,
    conversationId: string,
    input: SendMessageRequest,
    request: RequestMeta,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.run.create', {}, request);
    this.assertSetUp();
    const orgId = ctx.org.id;
    await this.assertPlanHasModel(orgId);
    const run = await withTenant(this.db, orgId, async (tx) => {
      const conversation = await this.ownConversation(tx, ctx, conversationId);
      // One answer at a time, so the history the model sees is never out of order.
      await tx.$executeRaw`SELECT 1 FROM conversations WHERE id = ${conversation.id}::uuid FOR UPDATE`;
      const busy = await tx.agentRun.count({
        where: { orgId, conversationId, status: { in: ['QUEUED', 'RUNNING'] } },
      });
      if (busy > 0) {
        throw new AppError('conflict', 'Wait for the answer before sending another message.');
      }
      const agent = conversation.agentId
        ? await tx.agent.findFirst({ where: { orgId, id: conversation.agentId } })
        : null;
      if (agent && !agent.enabled) {
        throw new AppError('conflict', `${agent.name} is paused. Turn it on to chat.`);
      }
      return this.addTurn(
        tx,
        ctx,
        conversation.id,
        conversation.projectId,
        input.text,
        request,
        input.docIds,
        { agent },
      );
    });
    await this.scheduler.scheduleRun(orgId, run.id, run.actorId, run.projectId);
    return this.getConversation(ctx, conversationId);
  }

  /** Rename, pin, or change what the conversation is about. */
  async updateConversation(
    ctx: MembershipContext,
    conversationId: string,
    input: UpdateConversationRequest,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    // "Default" in the picker is the member's default when they set one.
    const model = input.model === null ? await this.memberDefaultModel(ctx) : input.model;
    await withTenant(this.db, orgId, async (tx) => {
      const conversation = await this.ownConversation(tx, ctx, conversationId);
      await this.checkConversationLinks(tx, orgId, input);
      if (input.model) await this.checkModel(ctx, input.model);
      await tx.conversation.update({
        where: { id: conversation.id },
        data: {
          ...(model !== undefined ? { model } : {}),
          ...(input.thinkingEffort !== undefined ? { thinkingEffort: input.thinkingEffort } : {}),
          ...(input.title !== undefined ? { title: input.title, titleSource: 'MANUAL' } : {}),
          ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
          // Archiving unpins, so an archived conversation never sits at the top of the list.
          ...(input.archived === true
            ? { archivedAt: conversation.archivedAt ?? new Date(), pinned: false }
            : input.archived === false
              ? { archivedAt: null }
              : {}),
          ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
          ...(input.releaseId !== undefined ? { releaseId: input.releaseId } : {}),
          ...(input.eventId !== undefined ? { eventId: input.eventId } : {}),
        },
      });
    });
    return this.getConversation(ctx, conversationId);
  }

  /**
   * Thumbs up/down on a finished conversation answer. Stores the member prompt, answer text and
   * tool-call summaries for admin review (never the system prompt).
   */
  async rateAnswer(
    ctx: MembershipContext,
    conversationId: string,
    runId: string,
    input: RateAnswerRequest,
    request: RequestMeta,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read', {}, request);
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    await withTenant(this.db, orgId, async (tx) => {
      const conversation = await this.ownConversation(tx, ctx, conversationId);
      const run = await tx.agentRun.findFirst({
        where: { orgId, id: runId, conversationId: conversation.id, status: 'SUCCEEDED' },
      });
      if (!run) throw new AppError('not_found', 'That answer was not found.');
      if (input.rating === null) {
        await tx.agentAnswerFeedback.deleteMany({ where: { orgId, runId, userId } });
        return;
      }
      const messages = await tx.conversationMessage.findMany({
        where: { orgId, conversationId: conversation.id, runId },
        orderBy: { createdAt: 'asc' },
      });
      const assistant = messages.find((message) => message.role === 'ASSISTANT');
      const promptMessage = await tx.conversationMessage.findFirst({
        where: {
          orgId,
          conversationId: conversation.id,
          role: 'USER',
          runId,
        },
        orderBy: { createdAt: 'asc' },
      });
      // The user message that triggered the run is linked by runId on some paths; otherwise take
      // the nearest earlier user message in the conversation.
      let prompt = promptMessage?.text ?? '';
      if (!prompt) {
        const earlier = await tx.conversationMessage.findFirst({
          where: {
            orgId,
            conversationId: conversation.id,
            role: 'USER',
            createdAt: { lte: run.createdAt },
            rewoundAt: null,
          },
          orderBy: { createdAt: 'desc' },
        });
        prompt = earlier?.text ?? '';
      }
      const steps = await tx.agentRunStep.findMany({
        where: { orgId, runId, kind: 'TOOL' },
        orderBy: { index: 'asc' },
        take: 100,
      });
      const transcript = {
        prompt,
        response: assistant?.text ?? run.conclusion ?? '',
        toolCalls: steps.map((step) => ({
          name: step.toolName ?? 'tool',
          decision: step.decision,
          inputSummary:
            step.inputSummary &&
            typeof step.inputSummary === 'object' &&
            !Array.isArray(step.inputSummary)
              ? (step.inputSummary as Record<string, unknown>)
              : null,
          outputSummary: step.outputSummary,
          isError: step.isError,
        })),
      };
      await tx.agentAnswerFeedback.upsert({
        where: { orgId_runId_userId: { orgId, runId, userId } },
        create: {
          id: uuidv7(),
          orgId,
          runId,
          conversationId: conversation.id,
          messageId: assistant?.id ?? null,
          userId,
          rating: input.rating,
          reason: input.rating === -1 ? (input.reason ?? null) : null,
          comment: input.comment ?? null,
          transcript: transcript as Prisma.InputJsonValue,
        },
        update: {
          rating: input.rating,
          reason: input.rating === -1 ? (input.reason ?? null) : null,
          comment: input.comment ?? null,
          transcript: transcript as Prisma.InputJsonValue,
          messageId: assistant?.id ?? null,
        },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId },
          action: 'agent_answer.rated',
          targetType: 'agent_run',
          targetId: runId,
          metadata: {
            rating: input.rating,
            reason: input.rating === -1 ? (input.reason ?? '') : '',
            hasComment: Boolean(input.comment),
          },
          request,
        },
        tx,
      );
    });
    return this.getConversation(ctx, conversationId);
  }

  /** Deletes the conversation and its messages. Runs and accepted work stay in the studio. */
  async deleteConversation(
    ctx: MembershipContext,
    conversationId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'agent.read', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const conversation = await this.ownConversation(tx, ctx, conversationId);
      // Docs and tasks it made stay in the studio; they only lose the link back.
      const link = { orgId, conversationId: conversation.id };
      await tx.doc.updateMany({ where: link, data: { conversationId: null } });
      await tx.task.updateMany({ where: link, data: { conversationId: null } });
      await tx.conversation.delete({ where: { id: conversation.id } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'conversation.deleted',
          targetType: 'conversation',
          targetId: conversation.id,
          request,
        },
        tx,
      );
    });
  }

  /**
   * Marks the conversation as it stands now (its newest message and notes) so the member can come
   * back to it. Conversation state only; it never touches tasks, releases or code.
   */
  async createCheckpoint(
    ctx: MembershipContext,
    conversationId: string,
    input: CreateCheckpointRequest,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const conversation = await this.ownConversation(tx, ctx, conversationId);
      const latest = await tx.conversationMessage.findFirst({
        where: { orgId, conversationId, rewoundAt: null },
        orderBy: { createdAt: 'desc' },
      });
      if (!latest || latest.id !== input.messageId) {
        throw new AppError(
          'validation_failed',
          'A checkpoint marks where the conversation is now. Pick the newest message.',
          [{ path: 'messageId', message: 'Not the newest message' }],
        );
      }
      const count = await tx.conversationCheckpoint.count({ where: { orgId, conversationId } });
      if (count >= MAX_CHECKPOINTS) {
        throw new AppError(
          'plan_limit_reached',
          `A conversation keeps at most ${MAX_CHECKPOINTS} checkpoints. Remove one first.`,
        );
      }
      const number = count + 1;
      await tx.conversationCheckpoint.create({
        data: {
          id: uuidv7(),
          orgId,
          conversationId,
          messageId: latest.id,
          label: input.label ?? `Checkpoint ${number}`,
          notes: conversation.notes,
          compactedCount: conversation.compactedCount,
        },
      });
    });
    return this.getConversation(ctx, conversationId);
  }

  /**
   * Goes back to a checkpoint: later messages stay visible but the model no longer reads them, and
   * the notes return to what they were. Proposals made after it stay in Approvals, and anything
   * already accepted stays done; this is not an undo of studio changes.
   */
  async restoreCheckpoint(
    ctx: MembershipContext,
    conversationId: string,
    checkpointId: string,
    request: RequestMeta,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const conversation = await this.ownConversation(tx, ctx, conversationId);
      await tx.$executeRaw`SELECT 1 FROM conversations WHERE id = ${conversation.id}::uuid FOR UPDATE`;
      const busy = await tx.agentRun.count({
        where: { orgId, conversationId, status: { in: ['QUEUED', 'RUNNING'] } },
      });
      if (busy > 0) {
        throw new AppError('conflict', 'Wait for the answer before restoring a checkpoint.');
      }
      const checkpoint = await tx.conversationCheckpoint.findFirst({
        where: { orgId, conversationId, id: checkpointId },
      });
      const anchor = checkpoint
        ? await tx.conversationMessage.findFirst({
            where: { orgId, conversationId, id: checkpoint.messageId },
          })
        : null;
      if (!checkpoint || !anchor) {
        throw new AppError('not_found', 'Checkpoint not found.');
      }
      const now = this.clock();
      const later = await tx.conversationMessage.findMany({
        where: { orgId, conversationId, rewoundAt: null, createdAt: { gt: anchor.createdAt } },
        select: { id: true },
      });
      await tx.conversationMessage.updateMany({
        where: { orgId, id: { in: later.map((message) => message.id) } },
        data: { rewoundAt: now },
      });
      await tx.conversationCheckpoint.deleteMany({
        where: { orgId, conversationId, createdAt: { gt: checkpoint.createdAt } },
      });
      await tx.conversation.update({
        where: { id: conversation.id },
        data: { notes: checkpoint.notes, compactedCount: checkpoint.compactedCount },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'conversation.checkpoint_restored',
          targetType: 'conversation',
          targetId: conversation.id,
          metadata: { checkpointId, setAside: later.length },
          request,
        },
        tx,
      );
    });
    return this.getConversation(ctx, conversationId);
  }

  async deleteCheckpoint(
    ctx: MembershipContext,
    conversationId: string,
    checkpointId: string,
  ): Promise<ConversationDetailDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      await this.ownConversation(tx, ctx, conversationId);
      const deleted = await tx.conversationCheckpoint.deleteMany({
        where: { orgId, conversationId, id: checkpointId },
      });
      if (deleted.count === 0) throw new AppError('not_found', 'Checkpoint not found.');
    });
    return this.getConversation(ctx, conversationId);
  }

  /** Roster models this studio may run on hosted credits. Fails loudly if the plan can't be read. */
  private async allowedModels(orgId: string) {
    let access: HostedModelAccess;
    try {
      access = await this.modelAccessForOrg(orgId);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        'provider_unavailable',
        'Could not check which models your plan includes. Try again in a moment.',
      );
    }
    return this.roster.options().filter((m) => planAllowsModel(access, m));
  }

  private async checkModel(
    ctx: MembershipContext,
    model: string | null | undefined,
  ): Promise<void> {
    if (model && !this.roster.allows(model)) {
      throw new AppError('validation_failed', 'That model is not available on this server.', [
        { path: 'model', message: 'Unknown model' },
      ]);
    }
    if (model && !(await this.allowedModels(ctx.org.id)).some((m) => m.id === model)) {
      throw new AppError('plan_limit_reached', 'Upgrade your plan to use this hosted model.');
    }
  }

  private async ownConversation(
    tx: TransactionClient,
    ctx: MembershipContext,
    conversationId: string,
  ): Promise<Conversation> {
    const conversation = await tx.conversation.findFirst({
      where: {
        orgId: ctx.org.id,
        id: conversationId,
        userId: ctx.membership.userId,
        ...optionalGameWhere(ctx),
      },
    });
    if (!conversation) {
      throw new AppError('not_found', CONVERSATION_NOT_FOUND);
    }
    return conversation;
  }

  private async addTurn(
    tx: TransactionClient,
    ctx: MembershipContext,
    conversationId: string,
    projectId: string | null,
    text: string,
    request: RequestMeta,
    docIds: string[] = [],
    team: { agent?: Agent | null; sender?: { agentId: string; name: string; hops: number } } = {},
  ): Promise<AgentRun> {
    const orgId = ctx.org.id;
    if (docIds.length > 0) {
      const found = await tx.doc.count({
        where: { orgId, id: { in: docIds }, archivedAt: null, ...optionalGameWhere(ctx) },
      });
      if (found !== new Set(docIds).size) {
        throw new AppError('validation_failed', 'One of the attached docs was not found.', [
          { path: 'docIds', message: 'Unknown doc' },
        ]);
      }
    }
    const active = await tx.agentRun.count({
      where: {
        orgId,
        actorId: ctx.membership.userId,
        conversationId: { not: null },
        status: { in: ['QUEUED', 'RUNNING'] },
      },
    });
    if (active >= MAX_ACTIVE_ANSWERS_PER_MEMBER) {
      throw new AppError(
        'conflict',
        `You already have ${active} answers being written. Wait for one to finish.`,
      );
    }
    const run = await this.createRun(tx, {
      orgId,
      agent: team.agent ?? null,
      projectId,
      trigger: 'QUESTION',
      question: clip(text, 1000),
      actorId: ctx.membership.userId,
      requestedBy: ctx.membership.userId,
      request,
      conversationId,
    });
    const now = this.clock();
    await tx.conversationMessage.create({
      data: {
        id: uuidv7(),
        orgId,
        conversationId,
        role: 'USER',
        text,
        runId: run.id,
        docIds: [...new Set(docIds)],
        ...(team.sender
          ? {
              senderAgentId: team.sender.agentId,
              senderName: team.sender.name,
              hops: team.sender.hops,
            }
          : {}),
      },
    });
    // Writing in an archived conversation brings it back to the list.
    await tx.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: now, archivedAt: null },
    });
    return run;
  }

  private async checkConversationLinks(
    tx: TransactionClient,
    orgId: string,
    input: { projectId?: string | null; releaseId?: string | null; eventId?: string | null },
  ): Promise<{ projectId?: string | null; releaseId?: string | null; eventId?: string | null }> {
    if (input.projectId) await this.checkProject(tx, orgId, input.projectId);
    if (input.releaseId) {
      const release = await tx.release.findFirst({
        where: { orgId, id: input.releaseId },
        select: { id: true },
      });
      if (!release) {
        throw new AppError('validation_failed', 'That release is not in this studio.', [
          { path: 'releaseId', message: 'Unknown release' },
        ]);
      }
    }
    if (input.eventId) {
      const event = await tx.liveOpsEvent.findFirst({
        where: { orgId, id: input.eventId },
        select: { id: true },
      });
      if (!event) {
        throw new AppError('validation_failed', 'That event is not in this studio.', [
          { path: 'eventId', message: 'Unknown event' },
        ]);
      }
    }
    return input;
  }

  private async runsToday(tx: TransactionClient, orgId: string): Promise<number> {
    const now = this.clock();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return tx.agentRun.count({ where: { orgId, createdAt: { gte: dayStart } } });
  }

  private async conversationSummaries(
    tx: TransactionClient,
    orgId: string,
    rows: Conversation[],
  ): Promise<ConversationSummaryDto[]> {
    if (rows.length === 0) return [];
    const ids = (pick: (row: Conversation) => string | null) => [
      ...new Set(rows.map(pick).filter((v): v is string => v !== null)),
    ];
    const [projects, releases, events, busy] = await Promise.all([
      tx.project.findMany({
        where: { orgId, id: { in: ids((r) => r.projectId) } },
        select: { id: true, name: true },
      }),
      tx.release.findMany({
        where: { orgId, id: { in: ids((r) => r.releaseId) } },
        select: { id: true, name: true },
      }),
      tx.liveOpsEvent.findMany({
        where: { orgId, id: { in: ids((r) => r.eventId) } },
        select: { id: true, name: true },
      }),
      tx.agentRun.findMany({
        where: {
          orgId,
          conversationId: { in: rows.map((row) => row.id) },
          status: { in: ['QUEUED', 'RUNNING'] },
        },
        select: { conversationId: true },
      }),
    ]);
    const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
    const p = byId(projects);
    const r = byId(releases);
    const e = byId(events);
    const answering = new Set(busy.map((run) => run.conversationId));
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      titleSource: row.titleSource,
      pinned: row.pinned,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      context: {
        project: row.projectId ? (p.get(row.projectId) ?? null) : null,
        release: row.releaseId ? (r.get(row.releaseId) ?? null) : null,
        event: row.eventId ? (e.get(row.eventId) ?? null) : null,
      },
      model: row.model,
      thinkingEffort: parseThinkingEffort(row.thinkingEffort),
      answering: answering.has(row.id),
      lastMessageAt: row.lastMessageAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /**
   * Writes a conversation answer: the assistant message, a first title when the member has not
   * named it, the notes the model kept, and how many old messages the notes now stand in for.
   */
  private async recordAnswer(
    orgId: string,
    run: AgentRun,
    answer: { conclusion: string; title?: string | undefined; notes?: string | undefined },
    plan: { needsTitle: boolean; compacted: number; firstMessage: string },
  ): Promise<void> {
    const conversationId = run.conversationId;
    if (!conversationId) return;
    await withTenant(this.db, orgId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { orgId, id: conversationId },
      });
      if (!conversation) return; // deleted while the run was working
      const saved = await tx.conversationMessage.findFirst({
        where: { orgId, conversationId, runId: run.id, role: 'ASSISTANT' },
        select: { id: true },
      });
      if (saved) return; // a retried job already saved this answer
      await tx.conversationMessage.create({
        data: {
          id: uuidv7(),
          orgId,
          conversationId,
          role: 'ASSISTANT',
          text: clip(answer.conclusion.trim() || 'No answer.', 8000),
          runId: run.id,
        },
      });
      const title =
        (answer.title ? cleanTitle(answer.title) : null) ?? fallbackTitle(plan.firstMessage);
      const notes = answer.notes?.trim();
      await tx.conversation.update({
        where: { id: conversationId },
        data: {
          lastMessageAt: this.clock(),
          ...(title && plan.needsTitle && conversation.titleSource === 'AUTO' && !conversation.title
            ? { title }
            : {}),
          ...(notes ? { notes: clip(notes, 2000) } : {}),
          compactedCount: Math.max(conversation.compactedCount, plan.compacted),
        },
      });
    });
  }

  // ───────────── Agents page (team) ─────────────

  private async isStopped(orgId: string): Promise<boolean> {
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.agentStop.findUnique({ where: { orgId }, select: { orgId: true } }),
    );
    return row !== null;
  }

  private mayDo(ctx: MembershipContext, action: Action): boolean {
    return authorize({
      actor: { type: 'user', userId: ctx.membership.userId },
      role: ctx.membership.role,
      action,
    }).allow;
  }

  /** The other Agents a run may message: on, and visible to the member it acts for. */
  private async teammates(ctx: MembershipContext, selfId: string) {
    const orgId = ctx.org.id;
    const rows = await withTenant(this.db, orgId, (tx) =>
      tx.agent.findMany({
        where: { orgId, enabled: true, id: { not: selfId }, ...optionalGameWhere(ctx) },
        orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
        take: MAX_TEAMMATES_IN_PROMPT,
        select: { id: true, name: true, kind: true, role: true },
      }),
    );
    return rows;
  }

  /**
   * Everything the Agents page needs: every Agent with the member's latest line of chat, and
   * whether "Stop all Agents" is on. The first manager to open it gets the default coordinator.
   */
  async team(ctx: MembershipContext, request: RequestMeta): Promise<AgentTeamDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    const canManage = this.mayDo(ctx, 'agent.manage');
    return withTenant(this.db, orgId, async (tx) => {
      if (canManage) {
        // Two tabs opening the page at once must not make two Brains.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agent-team:${orgId}`}))`;
      }
      if (canManage && (await tx.agent.count({ where: { orgId, kind: 'COORDINATOR' } })) === 0) {
        await this.createTeamAgentIn(
          tx,
          ctx,
          {
            name: BRAIN_DEFAULTS.name,
            kind: 'COORDINATOR',
            role: BRAIN_DEFAULTS.role,
            instructions: BRAIN_DEFAULTS.instructions,
            reads: [...AGENT_READ_TOOL_NAMES],
          },
          request,
          true,
        );
      }
      const [agents, stop] = await Promise.all([
        tx.agent.findMany({
          where: { orgId, ...optionalGameWhere(ctx) },
          orderBy: [{ isPrimary: 'desc' }, { kind: 'asc' }, { createdAt: 'asc' }],
          take: 200,
        }),
        tx.agentStop.findUnique({ where: { orgId } }),
      ]);
      const chats = await tx.conversation.findMany({
        where: { orgId, userId, agentId: { in: agents.map((agent) => agent.id) } },
        orderBy: { createdAt: 'asc' },
        select: { id: true, agentId: true },
      });
      const chatByAgent = new Map<string, string>();
      for (const chat of chats) {
        if (chat.agentId && !chatByAgent.has(chat.agentId)) chatByAgent.set(chat.agentId, chat.id);
      }
      const chatIds = [...chatByAgent.values()];
      const [latest, busy] = await Promise.all([
        chatIds.length
          ? tx.conversationMessage.findMany({
              where: { orgId, conversationId: { in: chatIds }, rewoundAt: null },
              orderBy: { createdAt: 'desc' },
              distinct: ['conversationId'],
              select: {
                conversationId: true,
                role: true,
                text: true,
                senderName: true,
                createdAt: true,
              },
            })
          : [],
        chatIds.length
          ? tx.agentRun.findMany({
              where: {
                orgId,
                conversationId: { in: chatIds },
                status: { in: ['QUEUED', 'RUNNING'] },
              },
              select: { conversationId: true },
            })
          : [],
      ]);
      const latestByChat = new Map(latest.map((row) => [row.conversationId, row]));
      const busyChats = new Set(busy.map((row) => row.conversationId));
      const stoppedBy = stop
        ? stop.stoppedById === userId
          ? 'you'
          : ((
              await tx.user.findUnique({
                where: { id: stop.stoppedById },
                select: { displayName: true },
              })
            )?.displayName ?? 'a member')
        : null;
      const slots = {
        used: agents.filter((a) => a.starterRole !== null && a.enabled).length,
        total: await this.slotsFor(orgId),
      };
      const credits = await this.board.creditsTodayByAgent(tx, orgId);
      return {
        canManage,
        canChat: this.mayDo(ctx, 'agent.run.create'),
        slots,
        stopped: stop
          ? { at: stop.stoppedAt.toISOString(), byYou: stop.stoppedById === userId, by: stoppedBy! }
          : null,
        agents: agents.map((agent) => {
          const conversationId = chatByAgent.get(agent.id) ?? null;
          const last = conversationId ? latestByChat.get(conversationId) : undefined;
          return {
            id: agent.id,
            name: agent.name,
            kind: agent.kind,
            role: agent.role,
            isPrimary: agent.isPrimary,
            enabled: agent.enabled,
            reads: agent.reads.filter((name): name is (typeof AGENT_READ_TOOL_NAMES)[number] =>
              (AGENT_READ_TOOL_NAMES as readonly string[]).includes(name),
            ),
            instructions: agent.instructions,
            projectId: agent.projectId,
            schedule: agent.schedule,
            starterRole: StarterRoleSchema.safeParse(agent.starterRole).data ?? null,
            dailyCreditCap: agent.dailyCreditCap,
            madeByAgent: agent.createdByAgentId !== null,
            creditsToday: credits.get(agent.id) ?? 0,
            lastRunAt: iso(agent.lastRunAt),
            nextRunAt: iso(nextRunAt(agent)),
            conversationId,
            working: conversationId ? busyChats.has(conversationId) : false,
            preview: last
              ? {
                  text: teamPreview(last.text),
                  from: last.role === 'ASSISTANT' ? agent.name : (last.senderName ?? 'you'),
                  at: last.createdAt.toISOString(),
                }
              : null,
          };
        }),
      };
    });
  }

  private async createTeamAgentIn(
    tx: TransactionClient,
    ctx: MembershipContext,
    input: CreateTeamAgentRequest,
    request: RequestMeta,
    isPrimary = false,
  ): Promise<Agent> {
    const orgId = ctx.org.id;
    const agent = await tx.agent.create({
      data: {
        id: uuidv7(),
        orgId,
        name: input.name,
        template: 'CUSTOM',
        kind: input.kind,
        role: input.role?.trim() || null,
        isPrimary,
        instructions: input.instructions,
        reads: input.reads,
        canPropose: false,
        schedule: 'NONE',
        createdById: ctx.membership.userId,
      },
    });
    await this.audit.record(
      {
        orgId,
        actor: { type: 'USER', userId: ctx.membership.userId },
        action: 'agent.created',
        targetType: 'agent',
        targetId: agent.id,
        metadata: { kind: input.kind, template: 'CUSTOM' },
        request,
      },
      tx,
    );
    return agent;
  }

  async createTeamAgent(
    ctx: MembershipContext,
    input: CreateTeamAgentRequest,
    request: RequestMeta,
  ): Promise<{ id: string }> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      if ((await tx.agent.count({ where: { orgId } })) >= MAX_TEAM_AGENTS) {
        throw new AppError(
          'plan_limit_reached',
          `A studio can have up to ${MAX_TEAM_AGENTS} Agents.`,
        );
      }
      const primary =
        input.kind === 'COORDINATOR' &&
        (await tx.agent.count({ where: { orgId, kind: 'COORDINATOR' } })) === 0;
      const agent = await this.createTeamAgentIn(tx, ctx, input, request, primary);
      return { id: agent.id };
    });
  }

  /** Rename, change the role or tools, pause or resume, or star as the primary coordinator. */
  async updateTeamAgent(
    ctx: MembershipContext,
    agentId: string,
    patch: UpdateTeamAgentRequest,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const agent = await tx.agent.findFirst({
        where: { orgId, id: agentId, ...optionalGameWhere(ctx) },
      });
      if (!agent) throw new AppError('not_found', AGENT_NOT_FOUND);
      if (patch.isPrimary && agent.kind !== 'COORDINATOR') {
        throw new AppError('validation_failed', 'Only a coordinator can be the primary one.', [
          { path: 'isPrimary', message: 'Not a coordinator' },
        ]);
      }
      if (patch.isPrimary) {
        await tx.agent.updateMany({
          where: { orgId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      if (patch.enabled === true && !agent.enabled && agent.starterRole) {
        await this.assertSlotFree(tx, orgId);
      }
      await tx.agent.update({
        where: { id: agent.id },
        data: {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.role !== undefined ? { role: patch.role.trim() || null } : {}),
          ...(patch.instructions !== undefined ? { instructions: patch.instructions } : {}),
          ...(patch.reads !== undefined ? { reads: patch.reads } : {}),
          ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
          ...(patch.isPrimary ? { isPrimary: true } : {}),
        },
      });
      const renamed = patch.name !== undefined && patch.name !== agent.name;
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: renamed ? 'agent.renamed' : 'agent.updated',
          targetType: 'agent',
          targetId: agent.id,
          metadata: { fields: Object.keys(patch).join(',') },
          request,
        },
        tx,
      );
    });
  }

  /** The member's chat with one Agent; made the first time they open it. */
  async openAgentChat(
    ctx: MembershipContext,
    agentId: string,
  ): Promise<{ conversationId: string }> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    const userId = ctx.membership.userId;
    return withTenant(this.db, orgId, async (tx) => {
      const agent = await tx.agent.findFirst({
        where: { orgId, id: agentId, ...optionalGameWhere(ctx) },
      });
      if (!agent) throw new AppError('not_found', AGENT_NOT_FOUND);
      return { conversationId: (await this.agentChat(tx, orgId, agent, userId)).id };
    });
  }

  private async agentChat(tx: TransactionClient, orgId: string, agent: Agent, userId: string) {
    // One chat per member and Agent; the lock keeps two tabs from making two.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${agent.id}:${userId}`}))`;
    const found = await tx.conversation.findFirst({
      where: { orgId, agentId: agent.id, userId },
      orderBy: { createdAt: 'asc' },
    });
    if (found) return found;
    return tx.conversation.create({
      data: {
        id: uuidv7(),
        orgId,
        userId,
        agentId: agent.id,
        title: clip(agent.name, 80),
        titleSource: 'MANUAL',
        projectId: agent.projectId,
      },
    });
  }

  /**
   * An Agent's message to a teammate: it lands in the receiver's chat with the same member,
   * labelled with the sender's name from the database (never from model text), and starts the
   * receiver's answer. Returns a tool result the sending model reads.
   */
  private async deliverAgentMessage(
    ctx: MembershipContext,
    from: Agent,
    input: { agentId: string; message: string },
    hops: number,
  ): Promise<{ sent: boolean; reason?: string; to?: string }> {
    const orgId = ctx.org.id;
    if (input.agentId === from.id) return { sent: false, reason: 'You cannot message yourself.' };
    try {
      const { run, to } = await withTenant(this.db, orgId, async (tx) => {
        const to = await tx.agent.findFirst({
          where: { orgId, id: input.agentId, ...optionalGameWhere(ctx) },
        });
        if (!to) throw new AppError('not_found', 'There is no Agent with that agentId.');
        if (!to.enabled) throw new AppError('conflict', `${to.name} is paused.`);
        const chat = await this.agentChat(tx, orgId, to, ctx.membership.userId);
        await tx.$executeRaw`SELECT 1 FROM conversations WHERE id = ${chat.id}::uuid FOR UPDATE`;
        const busy = await tx.agentRun.count({
          where: { orgId, conversationId: chat.id, status: { in: ['QUEUED', 'RUNNING'] } },
        });
        if (busy > 0) throw new AppError('conflict', `${to.name} is busy; try again later.`);
        const run = await this.addTurn(
          tx,
          ctx,
          chat.id,
          chat.projectId,
          input.message,
          { userAgent: 'shipLua agent' },
          [],
          { agent: to, sender: { agentId: from.id, name: from.name, hops } },
        );
        await this.audit.record(
          {
            orgId,
            actor: { type: 'SYSTEM' },
            action: 'agent.message.sent',
            targetType: 'agent',
            targetId: to.id,
            metadata: { from: from.id, hops, onBehalfOf: ctx.membership.userId },
          },
          tx,
        );
        return { run, to };
      });
      await this.scheduler.scheduleRun(orgId, run.id, run.actorId, run.projectId);
      return { sent: true, to: to.name };
    } catch (error) {
      if (error instanceof AppError) return { sent: false, reason: error.message };
      throw error;
    }
  }

  // ───────────── Starter Agents, the board and the daily plan ─────────────

  private async slotsFor(orgId: string): Promise<number> {
    try {
      return agentSlotsFor(await this.modelAccessForOrg(orgId), this.agentSlots);
    } catch {
      return 0; // never hand out slots on a guessed plan
    }
  }

  private async assertSlotFree(tx: TransactionClient, orgId: string): Promise<void> {
    const total = await this.slotsFor(orgId);
    const used = await tx.agent.count({
      where: { orgId, enabled: true, starterRole: { not: null } },
    });
    if (used >= total) throw noSlotError(total);
  }

  private async createStarterIn(
    tx: TransactionClient,
    ctx: MembershipContext,
    input: { starterRole: StarterRoleId; projectId: string },
    by: { agent: Agent | null; request: RequestMeta; viaTool?: boolean },
  ): Promise<{ agent: Agent; created: boolean }> {
    const orgId = ctx.org.id;
    // One studio at a time decides on slots, so two answers can't both take the last one.
    assertGame(ctx, input.projectId);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agent-slots:${orgId}`}))`;
    await this.checkProject(tx, orgId, input.projectId);
    const existing = await tx.agent.findFirst({
      where: { orgId, projectId: input.projectId, starterRole: input.starterRole },
    });
    if (existing) return { agent: existing, created: false };
    if ((await tx.agent.count({ where: { orgId } })) >= MAX_TEAM_AGENTS) {
      throw new AppError(
        'plan_limit_reached',
        `A studio can have up to ${MAX_TEAM_AGENTS} Agents.`,
      );
    }
    await this.assertSlotFree(tx, orgId);
    const template = starterRole(input.starterRole);
    const agent = await tx.agent.create({
      data: {
        id: uuidv7(),
        orgId,
        name: template.name,
        template: 'CUSTOM',
        kind: 'SPECIALIST',
        role: template.role,
        projectId: input.projectId,
        instructions: template.instructions,
        reads: template.reads,
        canPropose: input.starterRole === 'structure_scout',
        schedule: template.schedule,
        starterRole: input.starterRole,
        dailyCreditCap: template.dailyCreditCap,
        createdByAgentId: by.agent?.id ?? null,
        createdById: ctx.membership.userId,
      },
    });
    await this.audit.record(
      {
        orgId,
        actor:
          by.agent || by.viaTool
            ? { type: 'SYSTEM' }
            : { type: 'USER', userId: ctx.membership.userId },
        action: 'agent.created',
        targetType: 'agent',
        targetId: agent.id,
        metadata: {
          kind: 'SPECIALIST',
          template: 'CUSTOM',
          starterRole: input.starterRole,
          projectId: input.projectId,
          ...(by.agent ? { byAgent: by.agent.id } : {}),
          ...(by.agent || by.viaTool ? { onBehalfOf: ctx.membership.userId } : {}),
        },
        request: by.request,
      },
      tx,
    );
    return { agent, created: true };
  }

  /** The Agents page's "Add a starter Agent" for one game. */
  async createStarterAgent(
    ctx: MembershipContext,
    input: CreateStarterAgentRequest,
    request: RequestMeta,
  ): Promise<{ id: string; created: boolean }> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    const result = await withTenant(this.db, ctx.org.id, (tx) =>
      this.createStarterIn(tx, ctx, input, { agent: null, request }),
    );
    return { id: result.agent.id, created: result.created };
  }

  /** create_agent from an AI tool on the MCP server (a drafting token, acting for its owner). */
  async createStarterForTool(
    ctx: MembershipContext,
    input: { starterRole: StarterRoleId; projectId: string; why: string },
    source: string,
  ) {
    await this.authorizer.assertAllowed(ctx, 'agent.team.spawn');
    return this.spawnStarterAgent(ctx, null, input, `shipLua MCP (${clip(source, 60)})`);
  }

  /** create_agent from a run: the tool result the model reads, never a thrown error. */
  private async spawnStarterAgent(
    ctx: MembershipContext,
    from: Agent | null,
    input: { starterRole: StarterRoleId; projectId: string; why: string },
    label: string,
  ) {
    try {
      const { agent, created } = await withTenant(this.db, ctx.org.id, (tx) =>
        this.createStarterIn(tx, ctx, input, {
          agent: from,
          request: { userAgent: label },
          viaTool: from === null,
        }),
      );
      if (created) {
        // Say why on the game's board, so the member sees it next to the Agent and can undo it.
        await this.board.write(
          ctx.org.id,
          { agentId: from?.id ?? null, name: from?.name ?? 'shipLua AI' },
          null,
          {
            projectId: input.projectId,
            kind: 'FINDING',
            text: `${ADDED_PREFIX}${agent.name}: ${clip(input.why, 300)}`,
          },
        );
      }
      return {
        created,
        agentId: agent.id,
        name: agent.name,
        schedule: agent.schedule,
        dailyCreditCap: agent.dailyCreditCap,
        ...(created ? {} : { note: `${agent.name} already works on this game.` }),
      };
    } catch (error) {
      if (error instanceof AppError) return { created: false, reason: error.message };
      throw error;
    }
  }

  /** A game's shared board and newest daily plan, for the Agents page. */
  async gameBoard(ctx: MembershipContext, projectId: string): Promise<AgentBoardDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    assertGame(ctx, projectId);
    await withTenant(this.db, ctx.org.id, (tx) =>
      this.checkProject(tx, ctx.org.id, projectId),
    ).catch(() => {
      throw new AppError('not_found', PROJECT_NOT_FOUND);
    });
    const orgId = ctx.org.id;
    const [board, facts, starters] = await Promise.all([
      this.board.board(orgId, projectId),
      this.board.gameFacts(orgId, projectId),
      withTenant(this.db, orgId, (tx) =>
        tx.agent.findMany({
          where: { orgId, projectId, starterRole: { not: null } },
          select: { enabled: true },
        }),
      ),
    ]);
    return {
      ...board,
      facts,
      paused: starters.length > 0 && starters.every((agent) => !agent.enabled),
    };
  }

  /** A member's post, ask or close on a game's board; Agents read it on their next run. */
  async postBoardItem(
    ctx: MembershipContext,
    projectId: string,
    input: PostBoardItemRequest,
    request: RequestMeta,
  ): Promise<{ id: string | null }> {
    await this.authorizer.assertAllowed(ctx, 'agent.board.write', {}, request);
    assertGame(ctx, projectId);
    const user = await this.db.user.findUnique({
      where: { id: ctx.membership.userId },
      select: { displayName: true },
    });
    const result = await this.board.memberWrite(
      ctx.org.id,
      clip(user?.displayName ?? 'A member', 100),
      projectId,
      input,
    );
    if (!result.ok) {
      throw new AppError(
        result.reason === 'Experience not found.' ? 'not_found' : 'validation_failed',
        result.reason === 'Experience not found.'
          ? PROJECT_NOT_FOUND
          : (result.reason ?? 'Could not post.'),
      );
    }
    return { id: result.id ?? null };
  }

  /** A Studio playtest from shiplua chat, posted to the game's board as a finding. */
  async reportPlaytest(
    ctx: MembershipContext,
    input: PlaytestReport,
    source: string,
  ): Promise<{ ok: boolean; reason?: string }> {
    await this.authorizer.assertAllowed(ctx, 'agent.board.write');
    assertGame(ctx, input.projectId);
    const top = input.top.slice(0, 5).map((line) => clip(line.replace(/\s+/g, ' '), 160));
    const text = clip(
      `${PLAYTEST_PREFIX}${input.seconds}s Run test in Studio): ${input.errors} errors, ${input.warnings} warnings. ${input.summary}${
        top.length ? ` Worst lines: ${top.join(' | ')}` : ''
      }`,
      1000,
    );
    const result = await this.board.memberWrite(
      ctx.org.id,
      clip(`Playtest via ${source}`, 100),
      input.projectId,
      { kind: 'FINDING', text },
    );
    return result.ok ? { ok: true } : { ok: false, reason: result.reason ?? 'Could not post.' };
  }

  /** Ticks a step of the newest plan done; Brain reads it in its next day summary. */
  async tickPlanStep(
    ctx: MembershipContext,
    projectId: string,
    input: TickPlanStepRequest,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'agent.board.write', {}, request);
    assertGame(ctx, projectId);
    const ok = await this.board.tickStep(
      ctx.org.id,
      projectId,
      input.list,
      input.index,
      input.done,
    );
    if (!ok) throw new AppError('not_found', 'That plan step was not found.');
  }

  /**
   * Pauses (or resumes) every starter Agent on one game. Resuming turns back on only as many as
   * the plan's free slots allow, oldest first.
   */
  async pauseGameAgents(
    ctx: MembershipContext,
    projectId: string,
    paused: boolean,
    request: RequestMeta,
  ): Promise<{ changed: number }> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    assertGame(ctx, projectId);
    const orgId = ctx.org.id;
    const total = await this.slotsFor(orgId);
    return withTenant(this.db, orgId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agent-slots:${orgId}`}))`;
      await this.checkProject(tx, orgId, projectId).catch(() => {
        throw new AppError('not_found', PROJECT_NOT_FOUND);
      });
      let ids: string[];
      if (paused) {
        ids = (
          await tx.agent.findMany({
            where: { orgId, projectId, starterRole: { not: null }, enabled: true },
            select: { id: true },
          })
        ).map((a) => a.id);
      } else {
        const used = await tx.agent.count({
          where: { orgId, enabled: true, starterRole: { not: null } },
        });
        ids = (
          await tx.agent.findMany({
            where: { orgId, projectId, starterRole: { not: null }, enabled: false },
            orderBy: { createdAt: 'asc' },
            select: { id: true },
            take: Math.max(0, total - used),
          })
        ).map((a) => a.id);
      }
      if (ids.length === 0) return { changed: 0 };
      await tx.agent.updateMany({ where: { orgId, id: { in: ids } }, data: { enabled: !paused } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'agent.updated',
          targetType: 'project',
          targetId: projectId,
          metadata: { gameAgents: paused ? 'paused' : 'resumed', count: ids.length },
          request,
        },
        tx,
      );
      return { changed: ids.length };
    });
  }

  /**
   * What one Agent has been doing: its runs, the tools it used (reads and research), its board
   * posts and asks, and messages to and from other Agents. Newest first.
   */
  async agentActivity(ctx: MembershipContext, agentId: string): Promise<AgentActivityDto> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const agent = await tx.agent.findFirst({
        where: { orgId, id: agentId, ...optionalGameWhere(ctx) },
      });
      if (!agent) throw new AppError('not_found', AGENT_NOT_FOUND);
      const [runs, posts, sent, chats] = await Promise.all([
        tx.agentRun.findMany({
          where: { orgId, agentId },
          orderBy: { createdAt: 'desc' },
          take: ACTIVITY_RUNS,
          include: {
            steps: {
              where: { kind: { in: ['TOOL', 'PROPOSAL'] } },
              orderBy: { index: 'asc' },
              take: 20,
              select: { toolName: true, outputSummary: true, isError: true, createdAt: true },
            },
          },
        }),
        tx.agentBoardItem.findMany({
          where: { orgId, OR: [{ agentId }, { forAgentId: agentId }] },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        tx.conversationMessage.findMany({
          where: { orgId, senderAgentId: agentId },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: { text: true, createdAt: true, conversation: { select: { agentId: true } } },
        }),
        tx.conversation.findMany({ where: { orgId, agentId }, select: { id: true } }),
      ]);
      const received = chats.length
        ? await tx.conversationMessage.findMany({
            where: {
              orgId,
              conversationId: { in: chats.map((c) => c.id) },
              senderAgentId: { not: null },
            },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: { text: true, createdAt: true, senderName: true },
          })
        : [];
      const otherIds = [
        ...posts.flatMap((p) => [p.agentId, p.forAgentId]),
        ...sent.map((m) => m.conversation.agentId),
      ].filter((id): id is string => !!id && id !== agentId);
      const names = new Map(
        (
          await tx.agent.findMany({
            where: { orgId, id: { in: [...new Set(otherIds)] } },
            select: { id: true, name: true },
          })
        ).map((a) => [a.id, a.name]),
      );
      const items: AgentActivityDto['items'] = [];
      for (const run of runs) {
        const at = run.finishedAt ?? run.startedAt ?? run.createdAt;
        items.push({
          at: at.toISOString(),
          kind: 'run',
          text:
            run.status === 'SUCCEEDED'
              ? clip(run.headline ?? run.conclusion ?? 'Finished.', 300)
              : run.status === 'FAILED'
                ? `Failed: ${clip(run.errorMessage ?? 'unknown error', 200)}`
                : run.status === 'RUNNING'
                  ? 'Working…'
                  : 'Queued',
          tool: null,
          other: run.routeReason ?? null,
          runId: run.id,
        });
        for (const step of run.steps) {
          items.push({
            at: step.createdAt.toISOString(),
            kind: 'tool',
            text: clip(
              step.isError ? `Error: ${step.outputSummary ?? ''}` : (step.outputSummary ?? ''),
              240,
            ),
            tool: step.toolName,
            other: null,
            runId: run.id,
          });
        }
      }
      for (const post of posts) {
        const mine = post.agentId === agentId;
        items.push({
          at: post.createdAt.toISOString(),
          kind: mine ? (post.forAgentId ? 'message_out' : 'post') : 'message_in',
          text: clip(
            `${post.kind === 'ASK' ? 'Ask' : 'Finding'}${post.status === 'DONE' ? ' (done)' : ''}: ${post.text}`,
            400,
          ),
          tool: null,
          other: mine
            ? post.forAgentId
              ? (names.get(post.forAgentId) ?? null)
              : null
            : post.agentId
              ? (names.get(post.agentId) ?? post.authorName)
              : post.authorName,
          runId: post.runId,
        });
      }
      for (const message of sent) {
        items.push({
          at: message.createdAt.toISOString(),
          kind: 'message_out',
          text: clip(message.text, 400),
          tool: null,
          other: message.conversation.agentId
            ? (names.get(message.conversation.agentId) ?? null)
            : null,
          runId: null,
        });
      }
      for (const message of received) {
        items.push({
          at: message.createdAt.toISOString(),
          kind: 'message_in',
          text: clip(message.text, 400),
          tool: null,
          other: message.senderName ?? null,
          runId: null,
        });
      }
      items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
      const because = agent.createdByAgentId
        ? posts.find(
            (p) =>
              p.agentId === agent.createdByAgentId &&
              p.text.startsWith(`${ADDED_PREFIX}${agent.name}:`),
          )
        : undefined;
      return {
        agentId,
        items: items.slice(0, ACTIVITY_ITEMS),
        addedBecause: because
          ? because.text.slice(ADDED_PREFIX.length + agent.name.length + 1).trim()
          : null,
      };
    });
  }

  /** The newest daily plan per game, for the morning summary in Inbox. */
  dailyPlans(orgId: string, games: ReadonlySet<string> | null, since: Date) {
    return this.board.latestPlans(orgId, games, since);
  }

  /** "Stop all Agents": ends running work at its next step, drops queued work, keeps Approvals. */
  async stopAll(ctx: MembershipContext, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    const orgId = ctx.org.id;
    const queued = await withTenant(this.db, orgId, async (tx) => {
      await tx.agentStop.upsert({
        where: { orgId },
        create: { orgId, stoppedById: ctx.membership.userId },
        update: {},
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'agents.stopped_all',
          targetType: 'org',
          targetId: orgId,
          request,
        },
        tx,
      );
      return tx.agentRun.findMany({ where: { orgId, status: 'QUEUED' } });
    });
    // Each queued run gets its credit hold back; running ones stop themselves before their
    // next model step.
    for (const run of queued) {
      // Claim it first: a worker that picked it up meanwhile keeps it and stops at its next step,
      // so a running answer never loses its credit hold.
      const { count } = await withTenant(this.db, orgId, (tx) =>
        tx.agentRun.updateMany({
          where: { orgId, id: run.id, status: 'QUEUED' },
          data: { status: 'FAILED' },
        }),
      );
      if (count === 1) {
        await this.finish(orgId, run, { status: 'FAILED', errorMessage: STOPPED_MESSAGE });
      }
    }
  }

  async resumeAll(ctx: MembershipContext, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'agent.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const { count } = await tx.agentStop.deleteMany({ where: { orgId } });
      if (count === 0) return;
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'agents.resumed',
          targetType: 'org',
          targetId: orgId,
          request,
        },
        tx,
      );
    });
  }

  // ───────────── Triggers ─────────────

  /** Starts every scheduled agent whose period has passed. Called from the worker's timer. */
  async runDueSchedules(now = this.clock()): Promise<number> {
    let startedRuns = 0;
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
        startedRuns += await this.runDueSchedulesFor(org.id, now);
      }
      if (orgs.length < 500) {
        return startedRuns;
      }
      cursor = orgs.at(-1)?.id;
    }
  }

  private async runDueSchedulesFor(orgId: string, now: Date): Promise<number> {
    if (!this.model) {
      return 0;
    }
    // "Stop all Agents" also pauses schedules; skip quietly so other studios still run.
    if (await this.isStopped(orgId)) {
      return 0;
    }
    // No shipLua AI on this plan (Individual): paused without claiming the period, so the agents
    // start again on their next due run once the studio upgrades or gets beta access.
    if (!(await this.runsHostedAi(orgId))) {
      return 0;
    }
    const started: AgentRun[] = [];
    await withTenant(this.db, orgId, async (tx) => {
      const candidates = await tx.agent.findMany({
        where: { orgId, enabled: true, schedule: { not: 'NONE' } },
        take: 100,
      });
      for (const agent of candidates) {
        const due = scheduleDue(agent, now);
        if (!due || (agent.lastRunAt && agent.lastRunAt > due)) {
          continue;
        }
        // An Agent at its own daily credit cap waits for tomorrow; the others still run.
        if (
          agent.dailyCreditCap !== null &&
          (await this.board.creditsToday(tx, orgId, agent.id)) >= agent.dailyCreditCap
        ) {
          continue;
        }
        // The claim is atomic, so two worker replicas never start the same period twice.
        const { count } = await tx.agent.updateMany({
          where: {
            id: agent.id,
            enabled: true,
            schedule: agent.schedule,
            OR: [{ lastRunAt: null }, { lastRunAt: { lte: due } }],
          },
          data: { lastRunAt: now },
        });
        if (count !== 1) {
          continue;
        }
        try {
          started.push(
            await this.createRun(tx, {
              orgId,
              agent,
              projectId: agent.projectId,
              trigger: 'SCHEDULE',
              question: null,
              actorId: agent.createdById,
              requestedBy: null,
              request: {},
              touchAgent: false,
            }),
          );
        } catch (error) {
          // Out of runs, or Agents stopped meanwhile: skip, never fail the sweep for other studios.
          if (error instanceof AppError && SKIP_SWEEP_CODES.has(error.code)) {
            break; // this studio is at a cap or busy; try again next period
          }
          throw error;
        }
      }
    });
    started.push(...(await this.startDailyPlans(orgId, now)));
    for (const run of started) {
      await this.scheduler.scheduleRun(orgId, run.id, run.actorId, run.projectId);
    }
    return started.length;
  }

  /**
   * Each night the primary coordinator (Brain) writes "Today / Tomorrow" for every game that has
   * scheduled Agents. One run per game and day; the plan row is the claim.
   */
  private async startDailyPlans(orgId: string, now: Date): Promise<AgentRun[]> {
    if (now.getUTCHours() < DAILY_PLAN_HOUR_UTC) return [];
    const slots = await this.slotsFor(orgId);
    return withTenant(this.db, orgId, async (tx) => {
      const brain = await tx.agent.findFirst({
        where: { orgId, kind: 'COORDINATOR', enabled: true },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      });
      if (!brain) return [];
      const games = await tx.agent.findMany({
        where: {
          orgId,
          enabled: true,
          schedule: { not: 'NONE' },
          projectId: { not: null },
          project: { deletedAt: null, status: 'ACTIVE' },
        },
        distinct: ['projectId'],
        select: { projectId: true },
        take: MAX_PLANNED_GAMES,
      });
      // Games with no Agent yet get a planning run too while the plan has free Agent slots, so
      // Brain can add the starter Agents each game needs by itself (create_agent) and plan them.
      const used = await tx.agent.count({
        where: { orgId, enabled: true, starterRole: { not: null } },
      });
      if (used < slots && games.length < MAX_PLANNED_GAMES) {
        const bare = await tx.project.findMany({
          where: {
            orgId,
            deletedAt: null,
            status: 'ACTIVE',
            id: { notIn: games.map((g) => g.projectId).filter((id): id is string => id !== null) },
            agents: { none: { enabled: true, starterRole: { not: null } } },
          },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
          take: Math.min(MAX_BOOTSTRAP_GAMES, MAX_PLANNED_GAMES - games.length),
        });
        games.push(...bare.map((p) => ({ projectId: p.id })));
      }
      const runs: AgentRun[] = [];
      for (const { projectId } of games) {
        if (!projectId) continue;
        const planId = await this.board.claimPlan(tx, orgId, projectId);
        if (!planId) continue;
        // A week without a Studio place check: ask a person for one (code, no model).
        await this.board.remindPlaceCheck(orgId, projectId);
        try {
          const run = await this.createRun(tx, {
            orgId,
            agent: brain,
            projectId,
            trigger: 'SCHEDULE',
            question: null, // a scheduled run has no question; DAILY_PLAN_RULE says what to do
            actorId: brain.createdById,
            requestedBy: null,
            request: {},
            touchAgent: false,
          });
          await this.board.attachRun(tx, orgId, planId, run.id);
          runs.push(run);
        } catch (error) {
          // Out of credits, runs or free job slots: give the claim back so the next sweep
          // (15 minutes later) tries again, and leave the other games for then too.
          if (error instanceof AppError && SKIP_SWEEP_CODES.has(error.code)) {
            await tx.agentDailyPlan.deleteMany({ where: { orgId, id: planId } });
            break;
          }
          throw error;
        }
      }
      return runs;
    });
  }

  /** Starts every enabled audit agent that watches this experience. Called after an audit run. */
  async onAuditFinished(orgId: string, projectId: string): Promise<number> {
    if (!this.model || (await this.isStopped(orgId)) || !(await this.runsHostedAi(orgId))) {
      return 0;
    }
    const started: AgentRun[] = [];
    await withTenant(this.db, orgId, async (tx) => {
      const agents = await tx.agent.findMany({
        where: {
          orgId,
          enabled: true,
          template: 'AUDIT_ON_UPLOAD',
          OR: [{ projectId: null }, { projectId }],
        },
        take: 20,
      });
      for (const agent of agents) {
        try {
          started.push(
            await this.createRun(tx, {
              orgId,
              agent,
              projectId,
              trigger: 'AUDIT_UPLOAD',
              question: null,
              actorId: agent.createdById,
              requestedBy: null,
              request: {},
            }),
          );
        } catch (error) {
          // Out of runs, or Agents stopped meanwhile: skip, never fail the sweep for other studios.
          if (
            error instanceof AppError &&
            (error.code === 'plan_limit_reached' || error.code === 'conflict')
          ) {
            break;
          }
          throw error;
        }
      }
    });
    for (const run of started) {
      await this.scheduler.scheduleRun(orgId, run.id, run.actorId, run.projectId);
    }
    return started.length;
  }

  // ───────────── internals ─────────────

  private assertSetUp(): void {
    if (!this.model) {
      throw new AppError('conflict', NOT_SET_UP);
    }
  }

  /**
   * Whether background runs may start here: the plan includes a hosted tier, or the studio is
   * staff or a beta tester. Read from the plan, not the roster, so demo (mock) servers pause too.
   * A failed check skips this studio for this sweep only, so other studios still run.
   */
  private async runsHostedAi(orgId: string): Promise<boolean> {
    try {
      const access = await this.modelAccessForOrg(orgId);
      return access.unrestricted || access.tiers.length > 0;
    } catch {
      return false;
    }
  }

  /** Refuses up front when the plan runs no hosted model (Individual), instead of failing later. */
  private async assertPlanHasModel(orgId: string): Promise<void> {
    if ((await this.allowedModels(orgId)).length === 0) {
      throw new AppError('plan_limit_reached', NOT_ON_PLAN);
    }
  }

  private async checkProject(
    tx: TransactionClient,
    orgId: string,
    projectId: string | null,
  ): Promise<string | null> {
    if (!projectId) {
      return null;
    }
    const project = await tx.project.findFirst({
      where: { orgId, id: projectId, deletedAt: null },
      select: { id: true },
    });
    if (!project) {
      throw new AppError('validation_failed', PROJECT_NOT_FOUND, [
        { path: 'projectId', message: 'Unknown experience' },
      ]);
    }
    return project.id;
  }

  private async createRun(
    tx: TransactionClient,
    input: {
      orgId: string;
      agent: Agent | null;
      projectId: string | null;
      trigger: AgentTrigger;
      question: string | null;
      actorId: string;
      requestedBy: string | null;
      request: RequestMeta;
      touchAgent?: boolean;
      conversationId?: string;
    },
  ): Promise<AgentRun> {
    const now = this.clock();
    if (await tx.agentStop.findUnique({ where: { orgId: input.orgId } })) {
      throw new AppError(
        'conflict',
        'Agents are stopped in this studio. Turn them back on to start new work.',
      );
    }
    if ((await this.runsToday(tx, input.orgId)) >= this.maxRunsPerDay) {
      throw new AppError(
        'plan_limit_reached',
        `This studio has used its ${this.maxRunsPerDay} AI runs for today. They reset at midnight UTC.`,
      );
    }
    const cap = input.agent?.dailyCreditCap ?? null;
    if (
      input.agent &&
      cap !== null &&
      (await this.board.creditsToday(tx, input.orgId, input.agent.id)) >= cap
    ) {
      throw new AppError(
        'plan_limit_reached',
        `${input.agent.name} used its ${cap} credits for today. It starts again after midnight UTC.`,
      );
    }
    // Credits are held first, in the same transaction: no credits, no run row. A refusal caught
    // by the caller (a schedule sweep) then leaves no QUEUED run behind that nothing will pick up.
    const runId = uuidv7();
    await this.meter?.reserve(tx, input.orgId, {
      purpose: meterPurpose({ conversationId: input.conversationId ?? null }),
      refId: runId,
      actorUserId: input.requestedBy ?? input.actorId,
    });
    const run = await tx.agentRun.create({
      data: {
        id: runId,
        orgId: input.orgId,
        agentId: input.agent?.id ?? null,
        projectId: input.projectId,
        trigger: input.trigger,
        question: input.question,
        actorId: input.actorId,
        conversationId: input.conversationId ?? null,
        nextProposals: [],
      },
    });
    if (input.agent && input.touchAgent !== false) {
      await tx.agent.update({ where: { id: input.agent.id }, data: { lastRunAt: now } });
    }
    await this.audit.record(
      {
        orgId: input.orgId,
        actor: input.requestedBy ? { type: 'USER', userId: input.requestedBy } : { type: 'SYSTEM' },
        action: 'agent_run.requested',
        targetType: 'agent_run',
        targetId: run.id,
        metadata: {
          trigger: input.trigger,
          agentId: input.agent?.id ?? null,
          onBehalfOf: input.actorId,
        },
        request: input.request,
      },
      tx,
    );
    return run;
  }

  private async finish(
    orgId: string,
    run: AgentRun,
    data: {
      status: 'SUCCEEDED' | 'FAILED';
      headline?: string;
      conclusion?: string;
      nextProposals?: string[];
      confidence?: 'LOW' | 'MEDIUM' | 'HIGH';
      errorMessage?: string;
      sources?: unknown[];
      model?: string | null;
      isMock?: boolean;
      inputTokens?: number | null;
      outputTokens?: number | null;
      cacheReadTokens?: number | null;
      cacheWriteTokens?: number | null;
      peakInputTokens?: number | null;
      toolCalls?: number;
      proposals?: number;
    },
  ): Promise<void> {
    const { model, sources, cacheReadTokens, cacheWriteTokens, ...rest } = data;
    await withTenant(this.db, orgId, async (tx) => {
      await tx.agentRun.updateMany({
        where: { orgId, id: run.id },
        data: {
          ...rest,
          ...(model !== undefined ? { model } : {}),
          ...(sources ? { sources: sources as Prisma.InputJsonArray } : {}),
          finishedAt: this.clock(),
        },
      });
      if (!this.meter) return;
      const purpose = meterPurpose(run);
      // Charge what the model measurably used, even on a failed run; otherwise return the hold.
      if (model && (data.inputTokens ?? 0) + (data.outputTokens ?? 0) > 0) {
        await this.meter.settle(tx, orgId, {
          purpose,
          refId: run.id,
          usage: {
            provider: data.isMock ? 'mock' : 'anthropic',
            model,
            inputTokens: data.inputTokens ?? 0,
            outputTokens: data.outputTokens ?? 0,
            ...(cacheReadTokens ? { cacheReadTokens } : {}),
            ...(cacheWriteTokens ? { cacheWriteTokens } : {}),
            ...(data.peakInputTokens ? { peakInputTokens: data.peakInputTokens } : {}),
          },
        });
      } else {
        await this.meter.release(
          tx,
          orgId,
          purpose,
          run.id,
          'The run ended before using the model',
        );
      }
    });
    await this.audit.record({
      orgId,
      actor: { type: 'SYSTEM' },
      action: 'agent_run.finished',
      outcome: data.status === 'SUCCEEDED' ? 'success' : 'failure',
      targetType: 'agent_run',
      targetId: run.id,
      metadata: {
        status: data.status,
        trigger: run.trigger,
        toolCalls: data.toolCalls ?? 0,
        proposals: data.proposals ?? 0,
        isMock: data.isMock ?? false,
      },
    });
  }

  /** What the model sees of a conversation for this run: context, notes and the recent window. */
  private async conversationTurn(orgId: string, run: AgentRun) {
    return withTenant(this.db, orgId, async (tx) => {
      const conversation = await tx.conversation.findFirst({
        where: { orgId, id: run.conversationId! },
      });
      if (!conversation) return null;
      const messages = await tx.conversationMessage.findMany({
        where: { orgId, conversationId: conversation.id, rewoundAt: null },
        orderBy: { createdAt: 'asc' },
        take: 1000,
      });
      const at = messages.findIndex(
        (message) => message.role === 'USER' && message.runId === run.id,
      );
      const current = at >= 0 ? messages[at]! : null;
      const before = at >= 0 ? messages.slice(0, at) : messages;
      const window = before.slice(-CONVERSATION_WINDOW);
      const attachments = current?.docIds.length
        ? await tx.doc.findMany({
            where: { orgId, id: { in: current.docIds }, archivedAt: null },
            select: { id: true, title: true, kind: true },
          })
        : [];
      const [project, release, event] = await Promise.all([
        conversation.projectId
          ? tx.project.findFirst({
              where: { orgId, id: conversation.projectId, deletedAt: null },
              select: { id: true, name: true },
            })
          : null,
        conversation.releaseId
          ? tx.release.findFirst({
              where: { orgId, id: conversation.releaseId },
              select: { id: true, name: true },
            })
          : null,
        conversation.eventId
          ? tx.liveOpsEvent.findFirst({
              where: { orgId, id: conversation.eventId },
              select: { id: true, name: true },
            })
          : null,
      ]);
      return {
        context: [
          ...(project ? [{ label: 'experience', ...project }] : []),
          ...(release ? [{ label: 'release', ...release }] : []),
          ...(event ? [{ label: 'LiveOps event', ...event }] : []),
        ],
        notes: conversation.notes,
        history: window.map((message) => ({
          role: message.role,
          text: message.text,
          from: message.senderName,
        })),
        from: current?.senderName ?? null,
        hops: current?.hops ?? 0,
        compacted: before.length - window.length,
        message: current?.text ?? run.question ?? '',
        attachments,
        needsTitle: conversation.titleSource === 'AUTO' && !conversation.title,
        firstMessage: messages.find((message) => message.role === 'USER')?.text ?? '',
      };
    });
  }

  private runDtoFor(orgId: string, run: AgentRun): Promise<AgentRunDto> {
    return withTenant(this.db, orgId, async (tx) => (await this.runDtos(tx, orgId, [run]))[0]!);
  }

  private async names(
    tx: TransactionClient,
    orgId: string,
    ids: { agents: string[]; projects: string[]; users: string[] },
  ) {
    const unique = (list: string[]) => [...new Set(list)];
    const [agents, projects, users] = await Promise.all([
      tx.agent.findMany({
        where: { orgId, id: { in: unique(ids.agents) } },
        select: { id: true, name: true },
      }),
      tx.project.findMany({
        where: { orgId, id: { in: unique(ids.projects) } },
        select: { id: true, name: true },
      }),
      tx.user.findMany({
        where: { id: { in: unique(ids.users) } },
        select: { id: true, displayName: true },
      }),
    ]);
    const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
    return { agents: byId(agents), projects: byId(projects), users: byId(users) };
  }

  private async agentDtos(
    tx: TransactionClient,
    orgId: string,
    rows: Agent[],
  ): Promise<AgentDto[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((row) => row.id);
    const [lookup, lastRuns, pending] = await Promise.all([
      this.names(tx, orgId, {
        agents: [],
        projects: rows.flatMap((row) => (row.projectId ? [row.projectId] : [])),
        users: rows.map((row) => row.createdById),
      }),
      tx.agentRun.findMany({
        where: { orgId, agentId: { in: ids } },
        orderBy: [{ agentId: 'asc' }, { createdAt: 'desc' }],
        distinct: ['agentId'],
      }),
      tx.taskDraft.findMany({
        where: { orgId, status: 'PENDING', agentRun: { agentId: { in: ids } } },
        select: { agentRun: { select: { agentId: true } } },
      }),
    ]);
    const lastByAgent = new Map(lastRuns.map((run) => [run.agentId, run]));
    const pendingByAgent = new Map<string, number>();
    for (const draft of pending) {
      const agentId = draft.agentRun?.agentId;
      if (agentId) pendingByAgent.set(agentId, (pendingByAgent.get(agentId) ?? 0) + 1);
    }
    return rows.map((row) => {
      const last = lastByAgent.get(row.id);
      return {
        id: row.id,
        name: row.name,
        template: row.template,
        project: row.projectId ? (lookup.projects.get(row.projectId) ?? null) : null,
        instructions: row.instructions,
        reads: row.reads.filter((name): name is AgentDto['reads'][number] =>
          (AGENT_READ_TOOL_NAMES as readonly string[]).includes(name),
        ),
        canPropose: row.canPropose,
        schedule: row.schedule,
        enabled: row.enabled,
        createdBy: lookup.users.get(row.createdById) ?? {
          id: row.createdById,
          displayName: FORMER_MEMBER,
        },
        lastRun: last
          ? {
              id: last.id,
              status: last.status,
              headline: last.headline,
              createdAt: last.createdAt.toISOString(),
              finishedAt: iso(last.finishedAt),
            }
          : null,
        pendingProposals: pendingByAgent.get(row.id) ?? 0,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  private async runDtos(
    tx: TransactionClient,
    orgId: string,
    rows: AgentRun[],
  ): Promise<AgentRunDto[]> {
    if (rows.length === 0) {
      return [];
    }
    const lookup = await this.names(tx, orgId, {
      agents: rows.flatMap((row) => (row.agentId ? [row.agentId] : [])),
      projects: rows.flatMap((row) => (row.projectId ? [row.projectId] : [])),
      users: rows.map((row) => row.actorId),
    });
    return rows.map((row) => ({
      id: row.id,
      agent: row.agentId ? (lookup.agents.get(row.agentId) ?? null) : null,
      project: row.projectId ? (lookup.projects.get(row.projectId) ?? null) : null,
      trigger: row.trigger,
      question: row.question,
      status: row.status,
      headline: row.headline,
      conclusion: row.conclusion,
      nextProposals: row.nextProposals,
      confidence: row.confidence,
      model: row.model,
      isMock: row.isMock,
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      peakInputTokens: row.peakInputTokens,
      conversationId: row.conversationId,
      toolCalls: row.toolCalls,
      proposals: row.proposals,
      errorMessage: row.errorMessage,
      actor: lookup.users.get(row.actorId) ?? { id: row.actorId, displayName: FORMER_MEMBER },
      createdAt: row.createdAt.toISOString(),
      startedAt: iso(row.startedAt),
      finishedAt: iso(row.finishedAt),
    }));
  }
}

function stepDto(row: AgentRunStep): AgentRunStepDto {
  const summary = row.inputSummary;
  return {
    index: row.index,
    kind: row.kind,
    toolName: row.toolName,
    decision: row.decision,
    inputSummary:
      summary && typeof summary === 'object' && !Array.isArray(summary)
        ? (summary as AgentRunStepDto['inputSummary'])
        : null,
    outputSummary: row.outputSummary,
    isError: row.isError,
    durationMs: row.durationMs,
    createdAt: row.createdAt.toISOString(),
  };
}

function denialText(reason: string): string {
  switch (reason) {
    case 'role_insufficient':
      return 'the member this run acts for does not have that permission';
    case 'actor_not_human':
      return 'only a person may do that';
    case 'not_member':
      return 'the member this run acts for has left the studio';
    default:
      return `policy denied it (${reason})`;
  }
}

const ROLE_NAMES: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Administrator',
  PROJECT_MANAGER: 'Project manager',
  DEVELOPER: 'Developer',
  ANALYST: 'Analyst',
  VIEWER: 'Viewer',
};

function roleName(role: string): string {
  return ROLE_NAMES[role] ?? role;
}

function parseThinkingEffort(
  value: string | null | undefined,
): 'low' | 'medium' | 'high' | 'max' | null {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'max'
    ? value
    : null;
}

/** A model-written title, tidied: one line, no quotes or trailing period, at most 80 characters. */
export function cleanTitle(raw: string): string | null {
  const title = raw
    .replace(/[\p{Cc}]+/gu, ' ')
    .replace(/^["'“”‘’\s]+|["'“”‘’.\s]+$/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return title ? clip(title, 80) : null;
}

/** A title from the member's first message, for when the model gives none. */
export function fallbackTitle(text: string): string {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').slice(0, 8).join(' ');
  return cleanTitle(words) ?? 'Conversation';
}
