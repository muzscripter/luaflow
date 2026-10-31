import { createHash } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AI_IMPROVEMENT_CONSENT_VERSION,
  AppError,
  DRAFT_POLICY_BANNER,
  type AcceptPoliciesRequest,
  type AiImprovementPrefsDto,
  type CurrentPoliciesDto,
  type PolicyAcceptanceStatusDto,
  type PolicyDocumentDto,
  type PolicyKind,
} from '@luaflow/contracts';
import type { DatabaseClient, PolicyDocument, TransactionClient } from '@luaflow/db';
import { hashIpAddress, uuidv7 } from '@luaflow/security';
import { systemClock, type Clock } from './clock.js';

const AI_IMPROVEMENT_DESCRIPTION =
  'When on, shipLua may capture your Brain investigations (question, tools used, answer, thumbs, approval decision, and later outcome) to improve prompts and retrieval. Default is off. No Roblox player personal data. You can turn this off anytime.';

export interface PolicyServiceOptions {
  clock?: Clock;
  /** Mixed into IP hashes on acceptance rows. */
  ipHashPepper?: string;
}

export type PolicyAcceptanceVersions = {
  termsVersion: string;
  dataUseVersion: string;
  /** The member confirmed they are 13 or older; recorded with each acceptance. */
  ageConfirmed: true;
};

/**
 * Versioned Terms of Service + Data Use Policy acceptance, and the separate AI-improvement
 * opt-in (default off). Acceptance rows are append-only proof (user, version, timestamp, IP hash).
 */
export class PolicyService {
  private readonly clock: Clock;
  private readonly ipHashPepper: string | undefined;

  constructor(
    private readonly db: DatabaseClient,
    private readonly audit: AuditLogService,
    options: PolicyServiceOptions = {},
  ) {
    this.clock = options.clock ?? systemClock;
    this.ipHashPepper = options.ipHashPepper;
  }

  async current(): Promise<CurrentPoliciesDto> {
    const documents = await this.currentDocuments();
    return {
      documents: documents.map((doc) => this.toDocumentDto(doc)),
      banner: documents.some((doc) => doc.body.startsWith('DRAFT')) ? DRAFT_POLICY_BANNER : '',
    };
  }

  async status(userId: string): Promise<PolicyAcceptanceStatusDto> {
    const current = await this.currentDocuments();
    const accepted = await this.latestAcceptances(userId);
    const byKind = new Map(accepted.map((row) => [row.kind, row]));
    const needsAcceptance = current.some((doc) => byKind.get(doc.kind)?.version !== doc.version);
    return {
      needsAcceptance,
      current: current.map((doc) => ({
        kind: doc.kind,
        version: doc.version,
        title: doc.title,
        draft: doc.body.startsWith('DRAFT'),
      })),
      accepted: accepted.map((row) => ({
        kind: row.kind,
        version: row.version,
        acceptedAt: row.acceptedAt.toISOString(),
      })),
    };
  }

  async needsAcceptance(userId: string): Promise<boolean> {
    return (await this.status(userId)).needsAcceptance;
  }

  /**
   * Validates the versions against the current published documents and writes acceptance
   * rows inside the caller's transaction (sign-up).
   */
  async recordAcceptances(
    tx: TransactionClient,
    userId: string,
    versions: PolicyAcceptanceVersions,
    request: RequestMeta,
  ): Promise<void> {
    const documents = await this.resolveCurrentVersions(tx, versions);
    const now = this.clock();
    const ipHash = hashIpAddress(request.ipAddress, this.ipHashPepper);
    for (const doc of documents) {
      await tx.policyAcceptance.create({
        data: {
          id: uuidv7(),
          userId,
          documentId: doc.id,
          kind: doc.kind,
          version: doc.version,
          contentHash: doc.contentHash,
          acceptedAt: now,
          ipHash,
        },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: 'auth.policy.accepted',
          targetType: 'policy_document',
          targetId: doc.id,
          metadata: { kind: doc.kind, version: doc.version, ageConfirmed: versions.ageConfirmed },
          request,
        },
        tx,
      );
    }
  }

  async accept(
    userId: string,
    input: AcceptPoliciesRequest,
    request: RequestMeta,
  ): Promise<PolicyAcceptanceStatusDto> {
    await this.db.$transaction(async (tx) => {
      await this.recordAcceptances(tx, userId, input, request);
    });
    return this.status(userId);
  }

  async aiImprovementPrefs(userId: string): Promise<AiImprovementPrefsDto> {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        aiImprovementOptIn: true,
        aiImprovementOptInAt: true,
        aiImprovementConsentVersion: true,
      },
    });
    return {
      optedIn: user.aiImprovementOptIn,
      optedInAt: user.aiImprovementOptInAt?.toISOString() ?? null,
      consentVersion: user.aiImprovementConsentVersion,
      description: AI_IMPROVEMENT_DESCRIPTION,
    };
  }

  async setAiImprovementOptIn(
    userId: string,
    optedIn: boolean,
    request: RequestMeta,
  ): Promise<AiImprovementPrefsDto> {
    const now = this.clock();
    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: optedIn
          ? {
              aiImprovementOptIn: true,
              aiImprovementOptInAt: now,
              aiImprovementConsentVersion: AI_IMPROVEMENT_CONSENT_VERSION,
            }
          : {
              aiImprovementOptIn: false,
              aiImprovementOptInAt: null,
              aiImprovementConsentVersion: null,
            },
      });
      await this.audit.record(
        {
          actor: { type: 'USER', userId },
          action: optedIn ? 'auth.ai_improvement.opted_in' : 'auth.ai_improvement.opted_out',
          targetType: 'user',
          targetId: userId,
          metadata: optedIn ? { consentVersion: AI_IMPROVEMENT_CONSENT_VERSION } : {},
          request,
        },
        tx,
      );
    });
    return this.aiImprovementPrefs(userId);
  }

  /** True when the member currently allows Brain investigation capture for AI improvement. */
  async isAiImprovementOptedIn(userId: string): Promise<boolean> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { aiImprovementOptIn: true },
    });
    return user?.aiImprovementOptIn === true;
  }

  private async currentDocuments(
    client: DatabaseClient | TransactionClient = this.db,
  ): Promise<PolicyDocument[]> {
    const kinds: PolicyKind[] = ['TERMS', 'DATA_USE'];
    const rows: PolicyDocument[] = [];
    for (const kind of kinds) {
      const doc = await client.policyDocument.findFirst({
        where: { kind },
        orderBy: { effectiveAt: 'desc' },
      });
      if (!doc) {
        throw new AppError('internal', 'Required policy documents are not configured.');
      }
      rows.push(doc);
    }
    return rows;
  }

  private async resolveCurrentVersions(
    client: DatabaseClient | TransactionClient,
    versions: PolicyAcceptanceVersions,
  ): Promise<PolicyDocument[]> {
    const current = await this.currentDocuments(client);
    const expected: Record<PolicyKind, string> = {
      TERMS: versions.termsVersion,
      DATA_USE: versions.dataUseVersion,
    };
    const resolved: PolicyDocument[] = [];
    for (const doc of current) {
      const sent = expected[doc.kind];
      if (sent !== doc.version) {
        throw new AppError(
          'validation_failed',
          'The terms have changed. Reload the page and accept the current versions.',
          [
            {
              path: doc.kind === 'TERMS' ? 'termsVersion' : 'dataUseVersion',
              message: `Expected ${doc.version}`,
            },
          ],
        );
      }
      // Integrity check: hash must still match the stored body.
      const hash = createHash('sha256').update(doc.body, 'utf8').digest('hex');
      if (hash !== doc.contentHash) {
        throw new AppError('internal', 'A policy document failed its integrity check.');
      }
      resolved.push(doc);
    }
    return resolved;
  }

  private async latestAcceptances(userId: string) {
    const rows = await this.db.policyAcceptance.findMany({
      where: { userId },
      orderBy: { acceptedAt: 'desc' },
    });
    const latest = new Map<PolicyKind, (typeof rows)[number]>();
    for (const row of rows) {
      if (!latest.has(row.kind)) latest.set(row.kind, row);
    }
    return [...latest.values()];
  }

  private toDocumentDto(doc: PolicyDocument): PolicyDocumentDto {
    return {
      id: doc.id,
      kind: doc.kind,
      version: doc.version,
      contentHash: doc.contentHash,
      title: doc.title,
      body: doc.body,
      draft: doc.body.startsWith('DRAFT'),
      effectiveAt: doc.effectiveAt.toISOString(),
    };
  }
}
