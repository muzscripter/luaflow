import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type FixProposalDto,
  type FixSignalDto,
  type FixSuggestionDto,
  hasHostedAi,
  NO_HOSTED_AI_MESSAGE,
  type HostedAiAccess,
} from '@luaflow/contracts';
import {
  withTenant,
  type DatabaseClient,
  type FixSuggestion,
  type TransactionClient,
} from '@luaflow/db';
import { ModelUnavailableError } from '@luaflow/assistant';
import type { SourceScript } from '@luaflow/guardian';
import type { MembershipContext } from '@luaflow/orgs';
import {
  buildSecretAad,
  openSealedEnvelope,
  sealEnvelope,
  uuidv7,
  type EnvelopeEncryptor,
} from '@luaflow/security';
import { buildFixPrompt } from './fix-prompt.js';
import { selectFixScripts } from './fix-select.js';
import { validateProposals } from './fix-validate.js';
import type { ReviewModel } from './model.js';
import type { ReviewAuthorizer } from './review.service.js';
import { SOURCE_TTL_MS } from './review.service.js';
import type { ReviewScript } from './select.js';

export interface FixScheduler {
  scheduleFix(
    orgId: string,
    projectId: string,
    fixId: string,
    requestedById: string | null,
  ): Promise<void>;
}

/** The slice of the billing meter fix suggestions use; calls join the caller's transaction. */
export interface FixMeter {
  reserve(
    tx: TransactionClient,
    orgId: string,
    input: { purpose: 'ai_fix'; refId: string; actorUserId?: string | null },
  ): Promise<void>;
  settle(
    tx: TransactionClient,
    orgId: string,
    input: {
      purpose: 'ai_fix';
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
    purpose: 'ai_fix',
    refId: string,
    reason: string,
  ): Promise<void>;
}

export interface FixServiceOptions {
  model: ReviewModel | null;
  encryptor: EnvelopeEncryptor | null;
  scheduler: FixScheduler;
  /** Fix runs per workspace per calendar month (UTC). */
  monthlyLimit?: number;
  clock?: () => Date;
  meter?: FixMeter | null;
  /** The studio's hosted-AI tiers; a plan with none (Individual) gets no fix suggestions. */
  hostedAi?: ((orgId: string) => Promise<HostedAiAccess>) | null;
}

export const DEFAULT_MONTHLY_FIXES = 60;
const SOURCE_KIND = 'ai_fix_source';
const EXPIRED = 'These suggestions waited too long and their scripts were erased. Ask again.';

/**
 * AI fix suggestions for one measured problem, asked for from Studio. Like AI review, the
 * scripts are sealed until the worker reads them and erased when the run ends. The model only
 * proposes edits; the plugin applies one only when a person presses Apply in Studio, and the
 * plugin reports that decision back here for the activity log.
 */
export class FixService {
  private readonly clock: () => Date;
  private readonly monthlyLimit: number;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    private readonly authorizer: ReviewAuthorizer,
    private readonly options: FixServiceOptions,
  ) {
    this.clock = options.clock ?? (() => new Date());
    this.monthlyLimit = options.monthlyLimit ?? DEFAULT_MONTHLY_FIXES;
  }

  get available(): boolean {
    return this.options.model !== null && this.options.encryptor !== null;
  }

  async request(
    ctx: MembershipContext,
    input: { projectId: string; signal: FixSignalDto; scripts: SourceScript[] },
    request: RequestMeta,
  ): Promise<FixSuggestionDto> {
    await this.authorizer.assertAllowed(ctx, 'audit.ai_review', {}, request);
    const { encryptor, model } = this.options;
    if (!encryptor || !model) {
      throw new AppError('conflict', 'AI fix suggestions are not set up on this server.');
    }
    const orgId = ctx.org.id;
    if (this.options.hostedAi && !hasHostedAi(await this.options.hostedAi(orgId))) {
      throw new AppError('plan_limit_reached', NO_HOSTED_AI_MESSAGE);
    }
    const used = await withTenant(this.db, orgId, (tx) =>
      tx.fixSuggestion.count({ where: { orgId, createdAt: { gte: this.monthStart() } } }),
    );
    if (used >= this.monthlyLimit) {
      throw new AppError(
        'plan_limit_reached',
        `This workspace has used its ${this.monthlyLimit} AI fix suggestions for this month.`,
      );
    }
    const selection = selectFixScripts(input.scripts, input.signal.focus);
    const id = uuidv7();
    const now = this.clock();
    let sealed: Buffer | null = null;
    let kmsKeyId: string | null = null;
    if (selection.scripts.length > 0) {
      const plaintext = Buffer.from(JSON.stringify({ scripts: selection.scripts }), 'utf8');
      try {
        const envelope = await encryptor.encrypt(plaintext, buildSecretAad(orgId, id, SOURCE_KIND));
        sealed = sealEnvelope(envelope);
        kmsKeyId = envelope.kmsKeyId;
      } finally {
        plaintext.fill(0);
      }
    }
    const nothingToSend = sealed === null;
    const row = await withTenant(this.db, orgId, async (tx) => {
      const created = await tx.fixSuggestion.create({
        data: {
          id,
          orgId,
          projectId: input.projectId,
          status: nothingToSend ? 'SUCCEEDED' : 'QUEUED',
          isMock: model.isMock,
          signal: input.signal,
          scriptCount: selection.scripts.length,
          sealedSource: sealed ? new Uint8Array(sealed) : null,
          kmsKeyId,
          summary: nothingToSend
            ? 'No script in this place has code related to this problem, so nothing was sent.'
            : null,
          proposals: [],
          requestedById: ctx.membership.userId,
          createdAt: now,
          finishedAt: nothingToSend ? now : null,
        },
      });
      if (!nothingToSend) {
        await this.options.meter?.reserve(tx, orgId, {
          purpose: 'ai_fix',
          refId: id,
          actorUserId: ctx.membership.userId,
        });
      }
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'studio.fix_requested',
          targetType: 'fix_suggestion',
          targetId: id,
          metadata: {
            projectId: input.projectId,
            signal: input.signal.id,
            scripts: selection.scripts.length,
            skipped: selection.skipped,
          },
          request,
        },
        tx,
      );
      return created;
    });
    if (!nothingToSend) {
      await this.options.scheduler.scheduleFix(orgId, input.projectId, id, ctx.membership.userId);
    }
    return toDto(row);
  }

  async get(ctx: MembershipContext, projectId: string, fixId: string): Promise<FixSuggestionDto> {
    await this.authorizer.assertAllowed(ctx, 'finding.read');
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, (tx) =>
      tx.fixSuggestion.findFirst({ where: { orgId, projectId, id: fixId } }),
    );
    if (!row) {
      throw new AppError('not_found', 'Those fix suggestions were not found.');
    }
    return toDto(row);
  }

  /** Records that a person applied or dismissed one edit in Studio. Each edit is decided once. */
  async decide(
    ctx: MembershipContext,
    projectId: string,
    fixId: string,
    index: number,
    decision: 'applied' | 'dismissed',
    request: RequestMeta,
  ): Promise<FixSuggestionDto> {
    await this.authorizer.assertAllowed(ctx, 'audit.ai_review', {}, request);
    const orgId = ctx.org.id;
    const row = await withTenant(this.db, orgId, async (tx) => {
      const found = await tx.fixSuggestion.findFirst({ where: { orgId, projectId, id: fixId } });
      if (!found) {
        throw new AppError('not_found', 'Those fix suggestions were not found.');
      }
      const proposals = (found.proposals as FixProposalDto[] | null) ?? [];
      const target = proposals[index];
      if (!target) {
        throw new AppError('not_found', 'That suggested edit was not found.');
      }
      if (target.decision === decision) {
        return found;
      }
      if (target.decision !== 'pending') {
        throw new AppError('conflict', `That edit was already ${target.decision}.`);
      }
      const now = this.clock();
      const next = proposals.map((p) =>
        p.index === index ? { ...p, decision, decidedAt: now.toISOString() } : p,
      );
      const updated = await tx.fixSuggestion.update({
        where: { id: fixId },
        data: { proposals: next },
      });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: decision === 'applied' ? 'studio.fix_applied' : 'studio.fix_dismissed',
          targetType: 'fix_suggestion',
          targetId: fixId,
          metadata: { projectId, index, scriptPath: target.scriptPath, line: target.line },
          request,
        },
        tx,
      );
      return updated;
    });
    return toDto(row);
  }

  /** Worker entry point. */
  async execute(orgId: string, fixId: string, { lastAttempt }: { lastAttempt: boolean }) {
    const { model, encryptor } = this.options;
    const row = await withTenant(this.db, orgId, async (tx) => {
      const found = await tx.fixSuggestion.findFirst({ where: { orgId, id: fixId } });
      if (!found || (found.status !== 'QUEUED' && found.status !== 'RUNNING')) {
        return null;
      }
      await tx.fixSuggestion.update({ where: { id: fixId }, data: { status: 'RUNNING' } });
      return found;
    });
    if (!row) {
      return;
    }
    if (!row.sealedSource || !row.kmsKeyId) {
      await this.finish(orgId, fixId, {
        errorMessage: 'The scripts for these suggestions are no longer available. Ask again.',
      });
      return;
    }
    if (this.clock().getTime() - row.createdAt.getTime() > SOURCE_TTL_MS) {
      await this.finish(orgId, fixId, { errorMessage: EXPIRED });
      return;
    }
    if (!model || !encryptor) {
      await this.finish(orgId, fixId, {
        errorMessage: 'AI fix suggestions are not set up on this server.',
      });
      return;
    }
    let scripts: ReviewScript[];
    const plaintext = await encryptor.decrypt(
      openSealedEnvelope(row.sealedSource),
      buildSecretAad(orgId, fixId, SOURCE_KIND),
    );
    try {
      ({ scripts } = JSON.parse(plaintext.toString('utf8')) as { scripts: ReviewScript[] });
    } finally {
      plaintext.fill(0);
    }
    const prompt = buildFixPrompt(row.signal as FixSignalDto, scripts);
    let result;
    try {
      result = await model.suggestFixes({ ...prompt, scripts });
    } catch (error) {
      if (error instanceof ModelUnavailableError && !lastAttempt) {
        await withTenant(this.db, orgId, (tx) =>
          tx.fixSuggestion.update({ where: { id: fixId }, data: { status: 'QUEUED' } }),
        );
        throw error;
      }
      await this.finish(orgId, fixId, {
        errorMessage: error instanceof Error ? error.message : 'The fix suggestions failed.',
      });
      return;
    }
    const checked = validateProposals(result.output, scripts);
    await this.finish(orgId, fixId, {
      result: {
        summary: checked.summary,
        proposals: checked.proposals,
        dropped: checked.dropped,
        model: result.model,
        isMock: model.isMock,
        inputTokens: result.inputTokens,
        outputTokens: result.outputTokens,
      },
    });
  }

  /** Erases scripts of runs that never finished. The worker sweep calls this per workspace. */
  async eraseExpired(orgId: string, now: Date = this.clock()): Promise<number> {
    const { count } = await withTenant(this.db, orgId, (tx) =>
      tx.fixSuggestion.updateMany({
        where: {
          orgId,
          sourceErasedAt: null,
          status: { in: ['QUEUED', 'RUNNING'] },
          createdAt: { lt: new Date(now.getTime() - SOURCE_TTL_MS) },
        },
        data: {
          status: 'FAILED',
          errorMessage: EXPIRED,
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
    fixId: string,
    outcome:
      | { errorMessage: string; result?: undefined }
      | {
          errorMessage?: undefined;
          result: {
            summary: string;
            proposals: FixProposalDto[];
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
      await tx.fixSuggestion.update({
        where: { id: fixId },
        data: outcome.result
          ? {
              ...erase,
              status: 'SUCCEEDED',
              summary: outcome.result.summary,
              proposals: outcome.result.proposals,
              droppedCount: outcome.result.dropped,
              model: outcome.result.model.slice(0, 64),
              isMock: outcome.result.isMock,
              inputTokens: outcome.result.inputTokens,
              outputTokens: outcome.result.outputTokens,
            }
          : { ...erase, status: 'FAILED', errorMessage: outcome.errorMessage.slice(0, 500) },
      });
      const meter = this.options.meter;
      if (!meter) return;
      const used = outcome.result;
      if (used && (used.inputTokens ?? 0) + (used.outputTokens ?? 0) > 0) {
        await meter.settle(tx, orgId, {
          purpose: 'ai_fix',
          refId: fixId,
          usage: {
            provider: used.isMock ? 'mock' : 'anthropic',
            model: used.model,
            inputTokens: used.inputTokens ?? 0,
            outputTokens: used.outputTokens ?? 0,
          },
        });
      } else {
        await meter.release(tx, orgId, 'ai_fix', fixId, 'The run ended before using the model');
      }
    });
  }

  private monthStart(): Date {
    const now = this.clock();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  }
}

function toDto(row: FixSuggestion): FixSuggestionDto {
  return {
    id: row.id,
    status: row.status,
    isMock: row.isMock,
    model: row.model,
    signal: row.signal as FixSignalDto,
    scriptCount: row.scriptCount,
    summary: row.summary,
    proposals: (row.proposals as FixProposalDto[] | null) ?? [],
    droppedCount: row.droppedCount,
    errorMessage: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}
