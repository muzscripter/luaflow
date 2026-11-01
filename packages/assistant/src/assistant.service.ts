import { createHash } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  InventorySchema,
  PlanOutputSchema,
  type AssistantRunDto,
  type AssistantSettingsDto,
  type AssistantSettingsInput,
  type EvidenceRefDto,
  type FeedbackImport,
  type FeedbackImportResult,
  type FeedbackItemDto,
  type GameProfileDto,
  type GameProfileInput,
  type PlanOutputDto,
  type StartAssistantRun,
  hasHostedAi,
  NO_HOSTED_AI_MESSAGE,
  type HostedAiAccess,
} from '@luaflow/contracts';
import {
  withTenant,
  type AssistantRun,
  type AssistantSettings,
  type DatabaseClient,
  type GameProfile,
  type TransactionClient,
} from '@luaflow/db';
import { gameWhere, type MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';
import { uuidv7 } from '@luaflow/security';
import {
  ModelRejectedError,
  ModelUnavailableError,
  type AssistantModel,
  type ModelPlan,
} from './model-port.js';
import { buildPrompt, type PromptContext } from './prompt.js';

export interface AssistantAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

/** Queues a run on the worker; implemented with the job system by the host app. */
export interface AssistantScheduler {
  scheduleRun(
    orgId: string,
    projectId: string,
    runId: string,
    requestedById: string,
  ): Promise<void>;
}

export interface AssistantServiceOptions {
  /** Null when no model is configured: the assistant is shown as unavailable. */
  model: AssistantModel | null;
  scheduler: AssistantScheduler;
  clock?: () => Date;
  /** How many feedback items, at most, go into one prompt. */
  feedbackLimit?: number;
  /** Holds and charges studio credits around each run (the billing package). */
  meter?: AssistantMeter | null;
  /** The studio's hosted-AI tiers; a plan with none (Individual) can't start runs. */
  hostedAi?: ((orgId: string) => Promise<HostedAiAccess>) | null;
}

/** The slice of the billing meter assistant runs use; calls join the caller's transaction. */
export interface AssistantMeter {
  reserve(
    tx: TransactionClient,
    orgId: string,
    input: { purpose: 'assistant_run'; refId: string; actorUserId?: string | null },
  ): Promise<void>;
  settle(
    tx: TransactionClient,
    orgId: string,
    input: {
      purpose: 'assistant_run';
      refId: string;
      usage: {
        provider: 'anthropic' | 'mock';
        model: string;
        inputTokens: number;
        outputTokens: number;
      };
    },
  ): Promise<{ credits: number }>;
  release(
    tx: TransactionClient,
    orgId: string,
    purpose: 'assistant_run',
    refId: string,
    reason: string,
  ): Promise<void>;
}

const DEFAULT_SETTINGS = {
  enabled: true,
  shareFeedback: true,
  shareAuditFacts: true,
  monthlyRunLimit: 60,
  playerNoteStyle: null,
} as const;

const PROJECT_NOT_FOUND = 'Experience not found.';
const RUN_NOT_FOUND = 'Assistant answer not found.';
const FAILED_UNEXPECTEDLY = 'The assistant could not finish. Try again in a minute.';
const MAX_FINDINGS_IN_PROMPT = 25;
const MAX_PREVIOUS_PLANS = 5;

const dateOnly = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

/** Same comment pasted twice, with different spacing or case, counts once. */
export function feedbackHash(body: string): string {
  const normalized = body.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(normalized).digest('hex');
}

function profileDto(projectId: string, row: GameProfile | null): GameProfileDto {
  return {
    projectId,
    genre: row?.genre ?? null,
    audience: row?.audience ?? null,
    coreLoop: row?.coreLoop ?? null,
    goals: row?.goals ?? null,
    monetizationNotes: row?.monetizationNotes ?? null,
    updateCadence: row?.updateCadence ?? null,
    nextUpdateAt: dateOnly(row?.nextUpdateAt ?? null),
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}

function runDto(run: AssistantRun): AssistantRunDto {
  const output = PlanOutputSchema.safeParse(run.output);
  const summary = run.inputSummary as AssistantRunDto['inputSummary'];
  return {
    id: run.id,
    projectId: run.projectId,
    task: run.task,
    question: run.question,
    status: run.status,
    inputSummary: summary ?? null,
    output: output.success ? output.data : null,
    model: run.model,
    isMock: run.isMock,
    rating: run.rating === 1 || run.rating === -1 ? run.rating : null,
    errorMessage: run.errorMessage,
    createdAt: run.createdAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
  };
}

/** Bounds what the model wrote and swaps its reference codes for what they point to. */
export function resolvePlan(plan: ModelPlan, refs: Map<string, EvidenceRefDto>): PlanOutputDto {
  const clip = (text: string, max: number) =>
    text.length > max ? `${text.slice(0, max - 1)}…` : text;
  return {
    headline: clip(plan.headline, 200),
    summary: clip(plan.summary, 2000),
    sections: plan.sections.slice(0, 8).map((section) => ({
      heading: clip(section.heading, 120),
      items: section.items.slice(0, 12).map((item) => {
        const seen = new Set<string>();
        const evidence: EvidenceRefDto[] = [];
        for (const raw of item.evidence) {
          const code = raw.trim().toUpperCase();
          const ref = refs.get(code);
          if (ref && !seen.has(code)) {
            seen.add(code);
            evidence.push(ref);
          }
        }
        return {
          title: clip(item.title, 200),
          detail: clip(item.detail, 2000),
          why: clip(item.why, 1000),
          effort: item.effort,
          impact: item.impact,
          evidence: evidence.slice(0, 10),
        };
      }),
    })),
    playerMessage: plan.playerMessage ? clip(plan.playerMessage, 4000) : null,
    dataGaps: plan.dataGaps.slice(0, 8).map((gap) => clip(gap, 300)),
  };
}

/**
 * The studio assistant: game profiles, player feedback, and model-written plans grounded in
 * what shipLua has stored. The model gets no tools; it can only answer.
 */
export class AssistantService {
  private readonly model: AssistantModel | null;
  private readonly scheduler: AssistantScheduler;
  private readonly clock: () => Date;
  private readonly feedbackLimit: number;
  private readonly meter: AssistantMeter | null;
  private readonly hostedAi: ((orgId: string) => Promise<HostedAiAccess>) | null;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: AssistantAuthorizer,
    options: AssistantServiceOptions,
  ) {
    this.model = options.model;
    this.scheduler = options.scheduler;
    this.clock = options.clock ?? (() => new Date());
    this.feedbackLimit = options.feedbackLimit ?? 150;
    this.meter = options.meter ?? null;
    this.hostedAi = options.hostedAi ?? null;
  }

  // ───────────── Game profile ─────────────

  async getProfile(ctx: MembershipContext, projectId: string): Promise<GameProfileDto> {
    await this.authorizer.assertAllowed(ctx, 'project.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.assertProject(tx, ctx.org.id, projectId);
      return profileDto(projectId, await tx.gameProfile.findUnique({ where: { projectId } }));
    });
  }

  async updateProfile(
    ctx: MembershipContext,
    projectId: string,
    input: GameProfileInput,
    request: RequestMeta,
  ): Promise<GameProfileDto> {
    await this.authorizer.assertAllowed(ctx, 'game_profile.update', {}, request);
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.assertProject(tx, ctx.org.id, projectId);
      const data = {
        ...input,
        nextUpdateAt: input.nextUpdateAt ? new Date(`${input.nextUpdateAt}T00:00:00Z`) : null,
        updatedById: ctx.membership.userId,
      };
      const row = await tx.gameProfile.upsert({
        where: { projectId },
        create: { projectId, orgId: ctx.org.id, ...data },
        update: data,
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'game_profile.updated',
          targetType: 'project',
          targetId: projectId,
          request,
        },
        tx,
      );
      return profileDto(projectId, row);
    });
  }

  // ───────────── Settings ─────────────

  async getSettings(ctx: MembershipContext): Promise<AssistantSettingsDto> {
    await this.authorizer.assertAllowed(ctx, 'assistant.read');
    return withTenant(this.db, ctx.org.id, async (tx) =>
      this.settingsDto(
        tx,
        ctx.org.id,
        await tx.assistantSettings.findUnique({ where: { orgId: ctx.org.id } }),
      ),
    );
  }

  async updateSettings(
    ctx: MembershipContext,
    input: AssistantSettingsInput,
    request: RequestMeta,
  ): Promise<AssistantSettingsDto> {
    await this.authorizer.assertAllowed(ctx, 'assistant.configure', {}, request);
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const data = { ...input, updatedById: ctx.membership.userId };
      const row = await tx.assistantSettings.upsert({
        where: { orgId: ctx.org.id },
        create: { orgId: ctx.org.id, ...data },
        update: data,
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'assistant.settings_updated',
          targetType: 'organization',
          targetId: ctx.org.id,
          metadata: {
            enabled: input.enabled,
            shareFeedback: input.shareFeedback,
            shareAuditFacts: input.shareAuditFacts,
            monthlyRunLimit: input.monthlyRunLimit,
          },
          request,
        },
        tx,
      );
      return this.settingsDto(tx, ctx.org.id, row);
    });
  }

  // ───────────── Feedback ─────────────

  async importFeedback(
    ctx: MembershipContext,
    projectId: string,
    input: FeedbackImport,
    request: RequestMeta,
  ): Promise<FeedbackImportResult> {
    await this.authorizer.assertAllowed(ctx, 'feedback.write', {}, request);
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.assertProject(tx, ctx.org.id, projectId);
      const unique = new Map<string, (typeof input.items)[number]>();
      for (const item of input.items) {
        const hash = feedbackHash(item.body);
        if (!unique.has(hash)) {
          unique.set(hash, item);
        }
      }
      const result = await tx.feedbackItem.createMany({
        data: [...unique].map(([bodyHash, item]) => ({
          id: uuidv7(),
          orgId: ctx.org.id,
          projectId,
          source: input.source,
          body: item.body,
          bodyHash,
          receivedOn: item.receivedOn ? new Date(`${item.receivedOn}T00:00:00Z`) : null,
          createdById: ctx.membership.userId,
        })),
        skipDuplicates: true,
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'feedback.imported',
          targetType: 'project',
          targetId: projectId,
          metadata: { source: input.source, added: result.count, submitted: input.items.length },
          request,
        },
        tx,
      );
      return { added: result.count, duplicates: input.items.length - result.count };
    });
  }

  async listFeedback(
    ctx: MembershipContext,
    projectId: string,
    limit = 100,
  ): Promise<{ items: FeedbackItemDto[]; total: number }> {
    await this.authorizer.assertAllowed(ctx, 'feedback.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.assertProject(tx, ctx.org.id, projectId);
      const where = { orgId: ctx.org.id, projectId };
      const [rows, total] = await Promise.all([
        tx.feedbackItem.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit }),
        tx.feedbackItem.count({ where }),
      ]);
      return {
        total,
        items: rows.map((row) => ({
          id: row.id,
          source: row.source,
          body: row.body,
          receivedOn: dateOnly(row.receivedOn),
          createdAt: row.createdAt.toISOString(),
        })),
      };
    });
  }

  async deleteFeedback(
    ctx: MembershipContext,
    projectId: string,
    feedbackId: string,
    request: RequestMeta,
  ): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'feedback.write', {}, request);
    await withTenant(this.db, ctx.org.id, async (tx) => {
      const deleted = await tx.feedbackItem.deleteMany({
        where: { orgId: ctx.org.id, projectId, id: feedbackId },
      });
      if (deleted.count === 0) {
        throw new AppError('not_found', 'Feedback not found.');
      }
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'feedback.deleted',
          targetType: 'project',
          targetId: projectId,
          request,
        },
        tx,
      );
    });
  }

  // ───────────── Runs ─────────────

  async startRun(
    ctx: MembershipContext,
    projectId: string,
    input: StartAssistantRun,
    request: RequestMeta,
  ): Promise<AssistantRunDto> {
    await this.authorizer.assertAllowed(ctx, 'assistant.run', {}, request);
    if (!this.model) {
      throw new AppError('provider_unavailable', 'No AI provider is configured on this server.');
    }
    if (this.hostedAi && !hasHostedAi(await this.hostedAi(ctx.org.id))) {
      throw new AppError('plan_limit_reached', NO_HOSTED_AI_MESSAGE);
    }
    const run = await withTenant(this.db, ctx.org.id, async (tx) => {
      await this.assertProject(tx, ctx.org.id, projectId);
      const settings = await tx.assistantSettings.findUnique({ where: { orgId: ctx.org.id } });
      if (!(settings?.enabled ?? DEFAULT_SETTINGS.enabled)) {
        throw new AppError('forbidden', 'The assistant is turned off for this workspace.');
      }
      const limit = settings?.monthlyRunLimit ?? DEFAULT_SETTINGS.monthlyRunLimit;
      if ((await this.runsThisMonth(tx, ctx.org.id)) >= limit) {
        throw new AppError(
          'plan_limit_reached',
          `This workspace has used its ${limit} assistant requests for this month. An owner or admin can raise the limit in settings.`,
        );
      }
      const created = await tx.assistantRun.create({
        data: {
          id: uuidv7(),
          orgId: ctx.org.id,
          projectId,
          task: input.task,
          question: input.question ?? null,
          requestedById: ctx.membership.userId,
          isMock: this.model?.isMock ?? false,
        },
      });
      await this.meter?.reserve(tx, ctx.org.id, {
        purpose: 'assistant_run',
        refId: created.id,
        actorUserId: ctx.membership.userId,
      });
      await this.audit.record(
        {
          orgId: ctx.org.id,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'assistant.run_requested',
          targetType: 'project',
          targetId: projectId,
          metadata: { task: input.task, runId: created.id },
          request,
        },
        tx,
      );
      return created;
    });
    await this.scheduler.scheduleRun(ctx.org.id, projectId, run.id, ctx.membership.userId);
    return runDto(run);
  }

  async listRuns(
    ctx: MembershipContext,
    projectId: string,
    limit = 20,
  ): Promise<AssistantRunDto[]> {
    await this.authorizer.assertAllowed(ctx, 'assistant.read');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      await this.assertProject(tx, ctx.org.id, projectId);
      const rows = await tx.assistantRun.findMany({
        where: { orgId: ctx.org.id, projectId },
        orderBy: { createdAt: 'desc' },
        take: limit,
      });
      return rows.map(runDto);
    });
  }

  /** Recent answers across the workspace, for the Today page. */
  async recentRuns(ctx: MembershipContext, limit = 10): Promise<AssistantRunDto[]> {
    await this.authorizer.assertAllowed(ctx, 'assistant.read');
    const rows = await withTenant(this.db, ctx.org.id, (tx) =>
      tx.assistantRun.findMany({
        where: { orgId: ctx.org.id, project: { deletedAt: null }, ...gameWhere(ctx) },
        orderBy: { createdAt: 'desc' },
        take: limit,
      }),
    );
    return rows.map(runDto);
  }

  async getRun(ctx: MembershipContext, projectId: string, runId: string): Promise<AssistantRunDto> {
    await this.authorizer.assertAllowed(ctx, 'assistant.read');
    const run = await withTenant(this.db, ctx.org.id, (tx) =>
      tx.assistantRun.findFirst({ where: { orgId: ctx.org.id, projectId, id: runId } }),
    );
    if (!run) {
      throw new AppError('not_found', RUN_NOT_FOUND);
    }
    return runDto(run);
  }

  async rateRun(
    ctx: MembershipContext,
    projectId: string,
    runId: string,
    rating: 1 | -1 | null,
  ): Promise<AssistantRunDto> {
    await this.authorizer.assertAllowed(ctx, 'assistant.run');
    return withTenant(this.db, ctx.org.id, async (tx) => {
      const updated = await tx.assistantRun.updateMany({
        where: { orgId: ctx.org.id, projectId, id: runId, status: 'SUCCEEDED' },
        data: { rating },
      });
      if (updated.count === 0) {
        throw new AppError('not_found', RUN_NOT_FOUND);
      }
      const run = await tx.assistantRun.findFirstOrThrow({
        where: { orgId: ctx.org.id, id: runId },
      });
      return runDto(run);
    });
  }

  /**
   * Worker entry point. Builds the prompt from stored data at run time, calls the model and
   * stores the answer. Throws ModelUnavailableError to be retried unless this is the last try.
   */
  async executeRun(orgId: string, runId: string, options: { lastAttempt: boolean }): Promise<void> {
    const model = this.model;
    const run = await withTenant(this.db, orgId, async (tx) => {
      const claimed = await tx.assistantRun.updateMany({
        where: { orgId, id: runId, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'RUNNING' },
      });
      return claimed.count === 0
        ? null
        : tx.assistantRun.findFirst({ where: { orgId, id: runId } });
    });
    if (!run) {
      return; // already finished or deleted
    }
    if (!model) {
      await this.finish(orgId, runId, {
        status: 'FAILED',
        errorMessage: 'No AI provider is configured on this server.',
      });
      return;
    }
    const context = await this.buildContext(orgId, run);
    if (!context) {
      await this.finish(orgId, runId, { status: 'FAILED', errorMessage: PROJECT_NOT_FOUND });
      return;
    }
    const prompt = buildPrompt(context);
    const inputSummary = {
      feedbackItems: context.feedback.length,
      openFindings: context.findings.length,
      hasProfile: context.profile !== null,
      hasAudit: context.audit !== null,
      previousPlans: context.previousPlans.length,
    };
    try {
      const result = await model.generate({
        system: prompt.system,
        user: prompt.user,
        hints: { task: run.task, refs: [...prompt.refs.keys()] },
      });
      await this.finish(orgId, runId, {
        status: 'SUCCEEDED',
        output: resolvePlan(result.plan, prompt.refs),
        inputSummary,
        model: result.model,
        isMock: model.isMock,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      });
    } catch (error) {
      if (error instanceof ModelUnavailableError && !options.lastAttempt) {
        throw error;
      }
      const message =
        error instanceof ModelUnavailableError || error instanceof ModelRejectedError
          ? error.message
          : FAILED_UNEXPECTEDLY;
      await this.finish(orgId, runId, { status: 'FAILED', errorMessage: message, inputSummary });
      if (!(error instanceof ModelUnavailableError || error instanceof ModelRejectedError)) {
        throw error;
      }
    }
  }

  // ───────────── internals ─────────────

  private async finish(
    orgId: string,
    runId: string,
    data: {
      status: 'SUCCEEDED' | 'FAILED';
      output?: PlanOutputDto;
      inputSummary?: object;
      errorMessage?: string;
      model?: string;
      isMock?: boolean;
      inputTokens?: number | null;
      outputTokens?: number | null;
    },
  ) {
    await withTenant(this.db, orgId, async (tx) => {
      await tx.assistantRun.updateMany({
        where: { orgId, id: runId },
        data: { ...data, finishedAt: this.clock() },
      });
      if (!this.meter) return;
      if (data.model && (data.inputTokens ?? 0) + (data.outputTokens ?? 0) > 0) {
        await this.meter.settle(tx, orgId, {
          purpose: 'assistant_run',
          refId: runId,
          usage: {
            provider: data.isMock ? 'mock' : 'anthropic',
            model: data.model,
            inputTokens: data.inputTokens ?? 0,
            outputTokens: data.outputTokens ?? 0,
          },
        });
      } else {
        await this.meter.release(
          tx,
          orgId,
          'assistant_run',
          runId,
          'The run ended before using the model',
        );
      }
    });
  }

  private async buildContext(orgId: string, run: AssistantRun): Promise<PromptContext | null> {
    return withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: run.projectId, deletedAt: null },
      });
      if (!project) {
        return null;
      }
      const settings = await tx.assistantSettings.findUnique({ where: { orgId } });
      const shareFeedback = settings?.shareFeedback ?? DEFAULT_SETTINGS.shareFeedback;
      const shareAudit = settings?.shareAuditFacts ?? DEFAULT_SETTINGS.shareAuditFacts;
      const inGameWhere = {
        orgId,
        projectId: project.id,
        environment: 'LIVE' as const,
        status: { not: 'ARCHIVED' as const },
      };
      const [profile, imported, importedTotal, inGame, inGameTotal, findings, lastAudit, previous] =
        await Promise.all([
          tx.gameProfile.findUnique({ where: { projectId: project.id } }),
          shareFeedback
            ? tx.feedbackItem.findMany({
                where: { orgId, projectId: project.id },
                orderBy: { createdAt: 'desc' },
                take: this.feedbackLimit,
              })
            : Promise.resolve([]),
          tx.feedbackItem.count({ where: { orgId, projectId: project.id } }),
          // Feedback players sent from the game through the SDK; archived notes are left out.
          shareFeedback
            ? tx.playerFeedback.findMany({
                where: inGameWhere,
                orderBy: { receivedAt: 'desc' },
                take: this.feedbackLimit,
              })
            : Promise.resolve([]),
          tx.playerFeedback.count({ where: inGameWhere }),
          shareAudit
            ? tx.finding.findMany({
                where: { orgId, projectId: project.id, status: { in: ['OPEN', 'ACKNOWLEDGED'] } },
                orderBy: [{ severity: 'asc' }, { lastSeenAt: 'desc' }],
                take: MAX_FINDINGS_IN_PROMPT,
              })
            : Promise.resolve([]),
          shareAudit
            ? tx.auditRun.findFirst({
                where: { orgId, projectId: project.id, status: 'SUCCEEDED' },
                orderBy: { createdAt: 'desc' },
              })
            : Promise.resolve(null),
          tx.assistantRun.findMany({
            where: { orgId, projectId: project.id, status: 'SUCCEEDED', id: { not: run.id } },
            orderBy: { createdAt: 'desc' },
            take: MAX_PREVIOUS_PLANS,
          }),
        ]);
      const feedback = [
        ...imported.map((f) => ({
          id: f.id,
          source: f.source,
          at: f.createdAt,
          receivedOn: dateOnly(f.receivedOn),
          body: f.body,
        })),
        ...inGame.map((f) => ({
          id: f.id,
          source: `in-game, ${f.category}${f.rating ? `, rated ${f.rating}/5` : ''}`,
          at: f.receivedAt,
          receivedOn: dateOnly(f.receivedAt),
          body: f.body,
        })),
      ]
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, this.feedbackLimit);
      const feedbackTotal = importedTotal + inGameTotal;
      const inventory = InventorySchema.safeParse(lastAudit?.inventory);
      return {
        task: run.task,
        question: run.question,
        today: dateOnly(this.clock()) ?? '',
        game: { name: project.name, universeId: project.robloxUniverseId?.toString() ?? null },
        profile: profile
          ? {
              genre: profile.genre,
              audience: profile.audience,
              coreLoop: profile.coreLoop,
              goals: profile.goals,
              monetizationNotes: profile.monetizationNotes,
              updateCadence: profile.updateCadence?.toLowerCase() ?? null,
              nextUpdateAt: dateOnly(profile.nextUpdateAt),
            }
          : null,
        feedback: feedback.map((f) => ({
          id: f.id,
          source: f.source,
          receivedOn: f.receivedOn,
          body: f.body,
        })),
        feedbackTotal,
        feedbackShared: shareFeedback,
        findings: findings.map((f) => ({
          id: f.id,
          severity: f.severity,
          category: f.category,
          title: f.title,
        })),
        audit:
          lastAudit && inventory.success
            ? {
                finishedAt: dateOnly(lastAudit.finishedAt ?? lastAudit.createdAt) ?? '',
                scripts: inventory.data.scripts.total,
                linesOfCode: inventory.data.scripts.linesOfCode,
                developerProducts: inventory.data.monetization.developerProductIds.length,
                gamePasses: inventory.data.monetization.gamePassIds.length,
                receiptHandlers: inventory.data.monetization.receiptHandlers.length,
                remotes: inventory.data.remotes.length,
              }
            : null,
        auditShared: shareAudit,
        previousPlans: previous.flatMap((p) => {
          const output = PlanOutputSchema.safeParse(p.output);
          return output.success
            ? [
                {
                  task: p.task,
                  headline: output.data.headline,
                  createdAt: p.createdAt.toISOString().slice(0, 10),
                },
              ]
            : [];
        }),
        playerNoteStyle: settings?.playerNoteStyle ?? null,
      };
    });
  }

  private async settingsDto(
    tx: TransactionClient,
    orgId: string,
    row: AssistantSettings | null,
  ): Promise<AssistantSettingsDto> {
    return {
      enabled: row?.enabled ?? DEFAULT_SETTINGS.enabled,
      shareFeedback: row?.shareFeedback ?? DEFAULT_SETTINGS.shareFeedback,
      shareAuditFacts: row?.shareAuditFacts ?? DEFAULT_SETTINGS.shareAuditFacts,
      monthlyRunLimit: row?.monthlyRunLimit ?? DEFAULT_SETTINGS.monthlyRunLimit,
      playerNoteStyle: row?.playerNoteStyle ?? DEFAULT_SETTINGS.playerNoteStyle,
      runsThisMonth: await this.runsThisMonth(tx, orgId),
      provider: this.model?.provider ?? 'off',
      model: this.model?.model ?? null,
    };
  }

  private runsThisMonth(tx: TransactionClient, orgId: string): Promise<number> {
    const now = this.clock();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return tx.assistantRun.count({ where: { orgId, createdAt: { gte: start } } });
  }

  private async assertProject(tx: TransactionClient, orgId: string, projectId: string) {
    const project = await tx.project.findFirst({
      where: { orgId, id: projectId, deletedAt: null },
    });
    if (!project) {
      throw new AppError('not_found', PROJECT_NOT_FOUND);
    }
  }
}
