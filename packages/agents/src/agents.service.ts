import { ModelRejectedError, ModelUnavailableError } from '@luaflow/assistant';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AGENT_READ_TOOL_NAMES,
  AppError,
  type AgentDto,
  type AgentRunDetailDto,
  type AgentRunDto,
  type AgentRunListQuery,
  type AgentRunStepDto,
  type AskStudioRequest,
  type CreateAgentRequest,
  type TaskDraftDto,
  type UpdateAgentRequest,
} from '@luaflow/contracts';
import {
  Prisma,
  withTenant,
  type Agent,
  type AgentRun,
  type AgentRunStep,
  type AgentTrigger,
  type DatabaseClient,
  type TransactionClient,
} from '@luaflow/db';
import { toolInputSchema, type Tool } from '@luaflow/mcp';
import type { MembershipContext } from '@luaflow/orgs';
import { authorize, type Action, type AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import type { AgentModel } from './model-port.js';
import { buildPrompt } from './prompt.js';
import { clip, runAgentLoop, type RunnerCaps, type RunnerTool, type StepRecord } from './runner.js';
import { dueBefore } from './schedules.js';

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
}

export interface AgentsServiceOptions {
  /** Null when no model is configured: agents are shown as unavailable. */
  model: AgentModel | null;
  /** The shared tool set (same as the MCP server). */
  tools: Tool[];
  scheduler: AgentScheduler;
  drafts: AgentDrafts;
  clock?: () => Date;
  caps?: Partial<RunnerCaps>;
  maxAgentsPerOrg?: number;
  /** Runs one studio may start per UTC day, every trigger counted; bounds AI spend. */
  maxRunsPerDay?: number;
}

const AGENT_NOT_FOUND = 'Agent not found.';
const RUN_NOT_FOUND = 'Run not found.';
const PROJECT_NOT_FOUND = 'Experience not found.';
const NOT_SET_UP = 'AI operations are not set up on this server.';
const FAILED_UNEXPECTEDLY = 'The run could not finish. Try again in a minute.';
const FORMER_MEMBER = 'Former member';
const QUESTION_SOURCE = 'Ask your studio';

const iso = (value: Date | null) => (value ? value.toISOString() : null);

/**
 * ShipLua agents: saved recipes (what to read, whether it may propose, when it runs) and their
 * runs. A run acts for one member and can never do more than that member may; every tool call
 * is decided by the policy engine and recorded. The only write a run can make is a task draft.
 */
export class AgentsService {
  private readonly clock: () => Date;
  private readonly model: AgentModel | null;
  private readonly tools: Tool[];
  private readonly scheduler: AgentScheduler;
  private readonly drafts: AgentDrafts;
  private readonly caps: Partial<RunnerCaps>;
  private readonly maxAgents: number;
  private readonly maxRunsPerDay: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: AgentsAuthorizer,
    options: AgentsServiceOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.model = options.model;
    this.tools = options.tools;
    this.scheduler = options.scheduler;
    this.drafts = options.drafts;
    this.caps = options.caps ?? {};
    this.maxAgents = options.maxAgentsPerOrg ?? 20;
    this.maxRunsPerDay = options.maxRunsPerDay ?? 100;
  }

  /** What this server can do, for the UI. */
  get provider(): 'anthropic' | 'mock' | 'off' {
    return this.model?.provider ?? 'off';
  }

  get modelName(): string | null {
    return this.model?.model ?? null;
  }

  // ───────────── Agents ─────────────

  async list(ctx: MembershipContext): Promise<AgentDto[]> {
    await this.authorizer.assertAllowed(ctx, 'agent.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.agent.findMany({
        where: { orgId },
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
      const row = await tx.agent.findFirst({ where: { orgId, id: agentId } });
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
      const existing = await tx.agent.findFirst({ where: { orgId, id: agentId } });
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
      const { count } = await tx.agent.deleteMany({ where: { orgId, id: agentId } });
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
    const run = await withTenant(this.db, orgId, async (tx) => {
      const agent = await tx.agent.findFirst({ where: { orgId, id: agentId } });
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
      const row = await tx.agentRun.findFirst({ where: { orgId, id: runId } });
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
    const model = this.model;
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
    if (!model) {
      await this.finish(orgId, run, { status: 'FAILED', errorMessage: NOT_SET_UP });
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
    const ctx: MembershipContext = { org, membership: member };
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
    const reads: string[] = agent ? agent.reads : [...AGENT_READ_TOOL_NAMES];
    const canPropose = agent?.canPropose ?? false;
    const caller = {
      ctx,
      source: agent?.name ?? QUESTION_SOURCE,
      agentRunId: run.id,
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
    }));
    const actions = new Map(offered.map((tool) => [tool.name, tool.action] as const));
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
    const prompt = buildPrompt({
      orgName: org.name,
      projectName,
      template: agent?.template ?? 'CUSTOM',
      instructions: agent?.instructions ?? '',
      canPropose,
      trigger: run.trigger,
      question: run.question,
      reads: offered.filter((tool) => !tool.draft).map((tool) => tool.name),
      caps,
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
        system: prompt.system,
        user: prompt.user,
        caps: this.caps,
        onStep,
      });
      const usage = {
        model: result.model,
        isMock: model.isMock,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
        toolCalls: result.toolCalls,
        proposals: result.proposals,
      };
      if (result.outcome === 'finished') {
        await this.finish(orgId, run, {
          status: 'SUCCEEDED',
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
    const started: AgentRun[] = [];
    await withTenant(this.db, orgId, async (tx) => {
      const candidates = await tx.agent.findMany({
        where: { orgId, enabled: true, schedule: { not: 'NONE' } },
        take: 100,
      });
      for (const agent of candidates) {
        const due = dueBefore(agent.schedule, now);
        if (!due || (agent.lastRunAt && agent.lastRunAt > due)) {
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
          if (error instanceof AppError && error.code === 'plan_limit_reached') {
            break; // this studio is at its daily cap; try again next period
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

  /** Starts every enabled audit agent that watches this experience. Called after an audit run. */
  async onAuditFinished(orgId: string, projectId: string): Promise<number> {
    if (!this.model) {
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
          if (error instanceof AppError && error.code === 'plan_limit_reached') {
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
    },
  ): Promise<AgentRun> {
    const now = this.clock();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const today = await tx.agentRun.count({
      where: { orgId: input.orgId, createdAt: { gte: dayStart } },
    });
    if (today >= this.maxRunsPerDay) {
      throw new AppError(
        'plan_limit_reached',
        `This studio has used its ${this.maxRunsPerDay} agent runs for today.`,
      );
    }
    const run = await tx.agentRun.create({
      data: {
        id: uuidv7(),
        orgId: input.orgId,
        agentId: input.agent?.id ?? null,
        projectId: input.projectId,
        trigger: input.trigger,
        question: input.question,
        actorId: input.actorId,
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
      model?: string | null;
      isMock?: boolean;
      inputTokens?: number | null;
      outputTokens?: number | null;
      toolCalls?: number;
      proposals?: number;
    },
  ): Promise<void> {
    const { model, ...rest } = data;
    await withTenant(this.db, orgId, (tx) =>
      tx.agentRun.updateMany({
        where: { orgId, id: run.id },
        data: { ...rest, ...(model !== undefined ? { model } : {}), finishedAt: this.clock() },
      }),
    );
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
