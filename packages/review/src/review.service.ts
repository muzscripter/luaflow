import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type AiReviewDto,
  type AiReviewFindingDto,
  type AiReviewOverviewDto,
  hasHostedAi,
  NO_HOSTED_AI_MESSAGE,
  type HostedAiAccess,
} from '@luaflow/contracts';
import {
  withTenant,
  type AiReview,
  type DatabaseClient,
  type TransactionClient,
} from '@luaflow/db';
import { ModelUnavailableError } from '@luaflow/assistant';
import type { Finding, SourceScript } from '@luaflow/guardian';
import type { MembershipContext } from '@luaflow/orgs';
import type { Action, AuthorizationRequest } from '@luaflow/policy';
import {
  buildSecretAad,
  openSealedEnvelope,
  sealEnvelope,
  uuidv7,
  type EnvelopeEncryptor,
} from '@luaflow/security';
import type { ReviewModel } from './model.js';
import { buildReviewPrompt } from './prompt.js';
import { selectScripts, type ReviewScript } from './select.js';
import { validateFindings } from './validate.js';

export interface ReviewAuthorizer {
  assertAllowed(
    ctx: MembershipContext,
    action: Action,
    extra?: Omit<AuthorizationRequest, 'actor' | 'role' | 'action'>,
    request?: RequestMeta,
  ): Promise<void>;
}

export interface ReviewScheduler {
  scheduleReview(
    orgId: string,
    projectId: string,
    reviewId: string,
    requestedById: string | null,
  ): Promise<void>;
}

/** Free AI-review runs that skip the AI credit hold (1 credit = 1 review). */
export interface FreeAuditMeter {
  tryConsume(tx: TransactionClient, orgId: string): Promise<boolean>;
  refund(tx: TransactionClient, orgId: string): Promise<void>;
  balance(tx: TransactionClient, orgId: string): Promise<{ remaining: number; granted: number }>;
  /** Optional platform-wide 24h check before consuming. */
  assertGlobalCap?: () => Promise<void>;
}

export interface ReviewServiceOptions {
  model: ReviewModel | null;
  encryptor: EnvelopeEncryptor | null;
  scheduler: ReviewScheduler;
  /** Reviews per workspace per calendar month (UTC). */
  monthlyLimit?: number;
  clock?: () => Date;
  /** Holds and charges studio credits around each review (the billing package). */
  meter?: ReviewMeter | null;
  /** Free acquisition allowance; tried before the AI credit hold. */
  freeAudit?: FreeAuditMeter | null;
  /** The studio's hosted-AI tiers; a plan with none (Individual) gets no AI review, free runs included. */
  hostedAi?: ((orgId: string) => Promise<HostedAiAccess>) | null;
}

/** The slice of the billing meter AI reviews use; calls join the caller's transaction. */
export interface ReviewMeter {
  reserve(
    tx: TransactionClient,
    orgId: string,
    input: { purpose: 'ai_review'; refId: string; actorUserId?: string | null },
  ): Promise<void>;
  settle(
    tx: TransactionClient,
    orgId: string,
    input: {
      purpose: 'ai_review';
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
    purpose: 'ai_review',
    refId: string,
    reason: string,
  ): Promise<void>;
}

export interface ReviewInput {
  projectId: string;
  auditRunId: string;
  scripts: SourceScript[];
  findings: Finding[];
}

/** How long sent scripts may wait for the model before they are erased unread. */
export const SOURCE_TTL_MS = 24 * 3_600_000;
export const DEFAULT_MONTHLY_REVIEWS = 60;
const SOURCE_KIND = 'ai_review_source';

/**
 * AI script review. The scripts picked for review are sealed with the workspace's envelope
 * key until the worker reads them, and erased as soon as the review ends either way.
 */
export class ReviewService {
  private readonly clock: () => Date;
  private readonly monthlyLimit: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: ReviewAuthorizer,
    private readonly options: ReviewServiceOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.monthlyLimit = options.monthlyLimit ?? DEFAULT_MONTHLY_REVIEWS;
  }

  private async assertPlanHasAi(orgId: string): Promise<void> {
    const access = this.options.hostedAi;
    if (access && !hasHostedAi(await access(orgId))) {
      throw new AppError('plan_limit_reached', NO_HOSTED_AI_MESSAGE);
    }
  }

  get available(): boolean {
    return this.options.model !== null && this.options.encryptor !== null;
  }

  /** Called before an upload is analyzed, so a refusal stops the upload with a clear reason. */
  async assertCanRequest(ctx: MembershipContext, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'audit.ai_review', {}, request);
    if (!this.available) {
      throw new AppError('conflict', 'AI review is not set up on this server.');
    }
    await this.assertPlanHasAi(ctx.org.id);
    const used = await withTenant(this.db, ctx.org.id, (tx) =>
      tx.aiReview.count({ where: { orgId: ctx.org.id, createdAt: { gte: this.monthStart() } } }),
    );
    if (used >= this.monthlyLimit) {
      throw new AppError(
        'plan_limit_reached',
        `This workspace has used its ${this.monthlyLimit} AI reviews for this month. The check still runs without one.`,
      );
    }
  }

  async usage(ctx: MembershipContext): Promise<{
    available: boolean;
    used: number;
    limit: number;
    freeAudit: { remaining: number; granted: number };
  }> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    const { used, freeAudit } = await withTenant(this.db, ctx.org.id, async (tx) => {
      const count = await tx.aiReview.count({
        where: { orgId: ctx.org.id, createdAt: { gte: this.monthStart() } },
      });
      const balance = this.options.freeAudit
        ? await this.options.freeAudit.balance(tx, ctx.org.id)
        : { remaining: 0, granted: 0 };
      return { used: count, freeAudit: balance };
    });
    // A plan with no shipLua AI (Individual) sees no review offer at all, free runs included.
    const onPlan = this.options.hostedAi
      ? hasHostedAi(await this.options.hostedAi(ctx.org.id))
      : true;
    return {
      available: this.available && onPlan,
      used,
      limit: this.monthlyLimit,
      freeAudit: onPlan ? freeAudit : { remaining: 0, granted: freeAudit.granted },
    };
  }

  /** Seals the selected scripts and queues the review. Call after `assertCanRequest`. */
  async request(
    ctx: MembershipContext,
    input: ReviewInput,
    request: RequestMeta,
  ): Promise<AiReviewDto> {
    await this.authorizer.assertAllowed(ctx, 'audit.ai_review', {}, request);
    const { encryptor } = this.options;
    if (!encryptor || !this.options.model) {
      throw new AppError('conflict', 'AI review is not set up on this server.');
    }
    await this.assertPlanHasAi(ctx.org.id);
    const orgId = ctx.org.id;
    const selection = selectScripts(input.scripts, input.findings);
    const id = uuidv7();
    const now = this.clock();
    let sealed: Buffer | null = null;
    let kmsKeyId: string | null = null;
    if (selection.scripts.length > 0) {
      const plaintext = Buffer.from(
        JSON.stringify({ scripts: selection.scripts, known: input.findings }),
        'utf8',
      );
      try {
        const envelope = await encryptor.encrypt(plaintext, buildSecretAad(orgId, id, SOURCE_KIND));
        sealed = sealEnvelope(envelope);
        kmsKeyId = envelope.kmsKeyId;
      } finally {
        plaintext.fill(0);
      }
    }
    const nothingToReview = sealed === null;
    if (!nothingToReview) {
      await this.options.freeAudit?.assertGlobalCap?.();
    }
    const row = await withTenant(this.db, orgId, async (tx) => {
      let usedFreeAudit = false;
      if (!nothingToReview && this.options.freeAudit) {
        usedFreeAudit = await this.options.freeAudit.tryConsume(tx, orgId);
      }
      const created = await tx.aiReview.create({
        data: {
          id,
          orgId,
          projectId: input.projectId,
          auditRunId: input.auditRunId,
          status: nothingToReview ? 'SUCCEEDED' : 'QUEUED',
          isMock: this.options.model?.isMock ?? false,
          scriptCount: selection.scripts.length,
          scriptsSkipped: selection.skipped,
          sealedSource: sealed ? new Uint8Array(sealed) : null,
          kmsKeyId,
          summary: nothingToReview
            ? 'Nothing to send: no script handles remotes, saves, purchases or per-frame work.'
            : null,
          findings: [],
          requestedById: ctx.membership.userId,
          usedFreeAudit,
          createdAt: now,
          finishedAt: nothingToReview ? now : null,
        },
      });
      // Free path skips the AI credit hold so there is never a double-charge.
      if (!nothingToReview && !usedFreeAudit) {
        await this.options.meter?.reserve(tx, orgId, {
          purpose: 'ai_review',
          refId: id,
          actorUserId: ctx.membership.userId,
        });
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'audit.ai_review_requested',
          targetType: 'audit_run',
          targetId: input.auditRunId,
          metadata: {
            projectId: input.projectId,
            scripts: selection.scripts.length,
            skipped: selection.skipped,
            usedFreeAudit,
          },
          request,
        },
        tx,
      );
      return created;
    });
    if (!nothingToReview) {
      await this.options.scheduler.scheduleReview(
        orgId,
        input.projectId,
        id,
        ctx.membership.userId,
      );
    }
    return toDto(row);
  }

  async overview(
    ctx: MembershipContext,
    projectId: string,
    auditRunId: string,
  ): Promise<AiReviewOverviewDto> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.aiReview.findFirst({ where: { orgId, projectId, auditRunId } }),
    );
    return { available: this.available, review: row ? toDto(row) : null };
  }

  /** Worker entry point. */
  async execute(orgId: string, reviewId: string, { lastAttempt }: { lastAttempt: boolean }) {
    const { model, encryptor } = this.options;
    const row = await withTenant(this.db, orgId, async (tx) => {
      const found = await tx.aiReview.findFirst({ where: { orgId, id: reviewId } });
      if (!found || (found.status !== 'QUEUED' && found.status !== 'RUNNING')) {
        return null;
      }
      await tx.aiReview.update({ where: { id: reviewId }, data: { status: 'RUNNING' } });
      return found;
    });
    if (!row) {
      return;
    }
    if (!row.sealedSource || !row.kmsKeyId) {
      await this.finish(orgId, reviewId, {
        errorMessage: 'The scripts for this review are no longer available. Run the check again.',
      });
      return;
    }
    if (this.clock().getTime() - row.createdAt.getTime() > SOURCE_TTL_MS) {
      await this.finish(orgId, reviewId, {
        errorMessage:
          'This review waited too long and its scripts were erased. Run the check again.',
      });
      return;
    }
    if (!model || !encryptor) {
      await this.finish(orgId, reviewId, {
        errorMessage: 'AI review is not set up on this server.',
      });
      return;
    }
    let scripts: ReviewScript[];
    let known: Finding[];
    const plaintext = await encryptor.decrypt(
      openSealedEnvelope(row.sealedSource),
      buildSecretAad(orgId, reviewId, SOURCE_KIND),
    );
    try {
      ({ scripts, known } = JSON.parse(plaintext.toString('utf8')) as {
        scripts: ReviewScript[];
        known: Finding[];
      });
    } finally {
      plaintext.fill(0);
    }
    const prompt = buildReviewPrompt(scripts, known);
    let result;
    try {
      result = await model.review({ ...prompt, scripts });
    } catch (error) {
      if (error instanceof ModelUnavailableError && !lastAttempt) {
        await withTenant(this.db, orgId, (tx) =>
          tx.aiReview.update({ where: { id: reviewId }, data: { status: 'QUEUED' } }),
        );
        throw error;
      }
      await this.finish(orgId, reviewId, {
        errorMessage: error instanceof Error ? error.message : 'The AI review failed.',
      });
      return;
    }
    const checked = validateFindings(result.output, scripts);
    await this.finish(orgId, reviewId, {
      result: {
        summary: checked.summary,
        findings: checked.findings,
        dropped: checked.dropped,
        model: result.model,
        isMock: model.isMock,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      },
    });
  }

  /** Erases scripts of reviews that never ran. The worker sweep calls this per workspace. */
  async eraseExpired(orgId: string, now: Date = this.clock()): Promise<number> {
    const { count } = await withTenant(this.db, orgId, (tx) =>
      tx.aiReview.updateMany({
        where: {
          orgId,
          sourceErasedAt: null,
          status: { in: ['QUEUED', 'RUNNING'] },
          createdAt: { lt: new Date(now.getTime() - SOURCE_TTL_MS) },
        },
        data: {
          status: 'FAILED',
          errorMessage:
            'This review waited too long and its scripts were erased. Run the check again.',
          sealedSource: null,
          kmsKeyId: null,
          sourceErasedAt: now,
          finishedAt: now,
        },
      }),
    );
    return count;
  }

  private async finish(
    orgId: string,
    reviewId: string,
    outcome:
      | { errorMessage: string; result?: undefined }
      | {
          errorMessage?: undefined;
          result: {
            summary: string;
            findings: AiReviewFindingDto[];
            dropped: number;
            model: string;
            isMock: boolean;
            inputTokens: number | null;
            outputTokens: number | null;
          };
        },
  ) {
    const now = this.clock();
    const erase = { sealedSource: null, kmsKeyId: null, sourceErasedAt: now, finishedAt: now };
    await withTenant(this.db, orgId, async (tx) => {
      await tx.aiReview.update({
        where: { id: reviewId },
        data: outcome.result
          ? {
              ...erase,
              status: 'SUCCEEDED',
              summary: outcome.result.summary,
              findings: outcome.result.findings,
              droppedCount: outcome.result.dropped,
              model: outcome.result.model.slice(0, 64),
              isMock: outcome.result.isMock,
              inputTokens: outcome.result.inputTokens,
              outputTokens: outcome.result.outputTokens,
            }
          : { ...erase, status: 'FAILED', errorMessage: outcome.errorMessage.slice(0, 500) },
      });
      const review = await tx.aiReview.findUnique({
        where: { id: reviewId },
        select: { usedFreeAudit: true },
      });
      if (review?.usedFreeAudit) {
        // Free path: refund on failure / cancel / no model use; success keeps the debit.
        const used = outcome.result;
        const tokens = (used?.inputTokens ?? 0) + (used?.outputTokens ?? 0);
        if (!used || tokens === 0) {
          await this.options.freeAudit?.refund(tx, orgId);
        }
        return;
      }
      const meter = this.options.meter;
      if (!meter) return;
      const used = outcome.result;
      if (used && (used.inputTokens ?? 0) + (used.outputTokens ?? 0) > 0) {
        await meter.settle(tx, orgId, {
          purpose: 'ai_review',
          refId: reviewId,
          usage: {
            provider: used.isMock ? 'mock' : 'anthropic',
            model: used.model,
            inputTokens: used.inputTokens ?? 0,
            outputTokens: used.outputTokens ?? 0,
          },
        });
      } else {
        await meter.release(
          tx,
          orgId,
          'ai_review',
          reviewId,
          'The review ended before using the model',
        );
      }
    });
  }

  private monthStart(): Date {
    const now = this.clock();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  }
}

function toDto(row: AiReview): AiReviewDto {
  return {
    id: row.id,
    auditRunId: row.auditRunId,
    status: row.status,
    isMock: row.isMock,
    model: row.model,
    scriptCount: row.scriptCount,
    scriptsSkipped: row.scriptsSkipped,
    summary: row.summary,
    findings: (row.findings as AiReviewFindingDto[] | null) ?? [],
    droppedCount: row.droppedCount,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
