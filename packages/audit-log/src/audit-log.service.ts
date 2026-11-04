import { AppError, type AuditLogEntry, type AuditLogQuery } from '@luaflow/contracts';
import { Prisma, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { redactDeep, uuidv7 } from '@luaflow/security';

export const AUDIT_ACTIONS = [
  'auth.signup',
  'auth.policy.accepted',
  'auth.ai_improvement.opted_in',
  'auth.ai_improvement.opted_out',
  'auth.login.succeeded',
  'auth.login.failed',
  'auth.login.locked',
  /** A sign-in was stopped before the password check because it needed a human check. */
  'auth.login.challenged',
  'auth.logout',
  'auth.session.revoked',
  'auth.email.verification_sent',
  'auth.email.verified',
  'auth.password.reset_requested',
  'auth.password.reset',
  'auth.password.changed',
  'auth.email.change_requested',
  'auth.email.changed',
  'auth.mfa.challenge_issued',
  'auth.mfa.failed',
  'auth.mfa.enabled',
  'auth.mfa.disabled',
  'auth.mfa.recovery_codes_regenerated',
  'auth.mfa.recovery_code_used',
  'auth.identity.linked',
  'auth.identity.unlinked',
  'auth.passkey.added',
  'auth.passkey.removed',
  'auth.passkey.failed',
  'org.created',
  'org.updated',
  'org.module_enabled',
  'org.module_disabled',
  'org.member.role_changed',
  'org.member.games_changed',
  'org.member.removed',
  'org.member.left',
  'org.invitation.created',
  'org.invitation.revoked',
  'org.invitation.accepted',
  'org.icon.updated',
  'org.icon.removed',
  'org.invite_link.created',
  'org.invite_link.revoked',
  'org.invite_link.accepted',
  'authz.denied',
  'project.created',
  'project.restored_by_connect',
  'project.updated',
  'connection.created',
  'connection.updated',
  'connection.revoked',
  'connection.expired',
  'connection.project_linked',
  'connection.project_unlinked',
  'connection.oauth_failed',
  'game_profile.updated',
  'feedback.imported',
  'feedback.deleted',
  'assistant.settings_updated',
  'assistant.run_requested',
  'studio.pairing_approved',
  'studio.pairing_denied',
  'studio.token_revoked',
  'studio.switched',
  'audit.run.completed',
  'audit.run.failed',
  'audit.ai_review_requested',
  'studio.fix_requested',
  'studio.fix_applied',
  'studio.fix_dismissed',
  'finding.status_changed',
  'task.deleted',
  'release.created',
  'release.updated',
  'liveops_event.created',
  'liveops_event.updated',
  'liveops_event.deleted',
  'liveops_event.reminded',
  'conversation.deleted',
  'conversation.checkpoint_restored',
  'analytics_webhook.saved',
  'analytics_webhook.removed',
  'analytics.ingest_key.created',
  'analytics.ingest_key.revoked',
  'analytics.feedback_retention.changed',
  'analytics.feedback.deleted',
  'campaign_plan.saved',
  'campaign_plan.deleted',
  'funding_budget.created',
  'funding_budget.updated',
  'funding_budget.deleted',
  'funding_spend.created',
  'funding_spend.updated',
  'funding_spend.deleted',
  'agent_token.created',
  'agent_token.revoked',
  'cli.login_approved',
  'cli.login_denied',
  'task_draft.created',
  'task_draft.accepted',
  'task_draft.dismissed',
  'agent.created',
  'agent.updated',
  'agent.deleted',
  'agent.renamed',
  'agent.message.sent',
  'agents.stopped_all',
  'agents.resumed',
  'agent_run.requested',
  'agent_run.finished',
  'agent_answer.rated',
  'agent_tool.denied',
  'billing.checkout_started',
  'billing.gift_checkout_started',
  'billing.gift_purchased',
  'billing.gift_redeemed',
  'billing.portal_opened',
  'billing.spend_limit_changed',
  'billing.subscription_changed',
  'billing.credits_purchased',
  'billing.payment_failed',
  'billing.payment_reversed',
  'billing.beta_code_redeemed',
  'billing.demo_started',
  'admin.user_suspended',
  'admin.user_restored',
  'admin.credits_granted',
  'admin.studio_frozen',
  'admin.studio_unfrozen',
  'admin.flag_changed',
  'admin.comp_plan_changed',
  'admin.beta_code_created',
  'admin.beta_code_disabled',
  'admin.member_removed',
  'admin.subscription_canceled',
  'admin.payment_refunded',
  'admin.invite_only_on',
  'admin.invite_only_off',
  'admin.access_invite_created',
  'admin.access_invite_revoked',
  'admin.referral_code_disabled',
  'admin.referral_code_enabled',
  'admin.referral_rejected',
  'billing.referral_rewarded',
  'experience_candidate.accepted',
  'experience_candidate.dismissed',
  'work_log.settings_changed',
  'ai_plan.settings_changed',
  'work_session.tasks_made',
  'segment.created',
  'segment.updated',
  'segment.archived',
  'segment.snapshot_taken',
  'experiment.created',
  'experiment.updated',
  'experiment.scheduled',
  'experiment.started',
  'experiment.stopped',
  'experiment.canceled',
  'experiment.archived',
  'experiment.decided',
  'experiment.proposal_accepted',
  'experiment.proposal_dismissed',
  'remote_config.created',
  'remote_config.updated',
  'remote_config.archived',
  'remote_config.rolled_back',
  'account.erased',
  'admin.user_deleted',
  'admin.user_kicked',
  'admin.ip_banned',
  'admin.device_banned',
  'admin.ban_lifted',
  'admin.subscription_reset',
  'admin.subscription_plan_changed',
  'admin.message_sent',
  'admin.access_request_approved',
  'admin.access_request_declined',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditActor =
  { type: 'USER'; userId: string } | { type: 'SYSTEM' } | { type: 'ANONYMOUS' };

export interface RequestMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  /**
   * Random id the browser keeps in local storage. Hashed onto the session when one is created.
   * Not written to the audit log, and not a hardware id.
   */
  deviceId?: string | null;
}

export interface AuditEvent {
  orgId?: string | null;
  actor: AuditActor;
  action: AuditAction;
  outcome?: 'success' | 'denied' | 'failure';
  targetType?: string;
  targetId?: string;
  /** Small, non-secret context. Redacted defensively before storage. */
  metadata?: Record<string, string | number | boolean | null>;
  request?: RequestMeta;
}

const MAX_USER_AGENT = 512;

/** Writes and reads the append-only security audit log. */
export class AuditLogService {
  constructor(private readonly db: DatabaseClient) {}

  /**
   * Records an event. Pass the transaction client when the event describes a change made in
   * that transaction, so the change and its audit entry commit or roll back together.
   */
  async record(event: AuditEvent, tx: TransactionClient = this.db): Promise<void> {
    const metadata = event.metadata
      ? (redactDeep(event.metadata) as Prisma.InputJsonObject)
      : Prisma.DbNull;
    await tx.auditLog.create({
      data: {
        id: uuidv7(),
        orgId: event.orgId ?? null,
        // Anonymous events (e.g. failed login for an unknown email) are recorded as SYSTEM-observed.
        actorType: event.actor.type === 'USER' ? 'USER' : 'SYSTEM',
        actorUserId: event.actor.type === 'USER' ? event.actor.userId : null,
        action: event.action,
        outcome: event.outcome ?? 'success',
        targetType: event.targetType ?? null,
        targetId: event.targetId ?? null,
        ipAddress: event.request?.ipAddress ?? null,
        userAgent: event.request?.userAgent?.slice(0, MAX_USER_AGENT) ?? null,
        requestId: event.request?.requestId ?? null,
        metadata,
      },
    });
  }

  /** Org audit log, newest first, cursor = id of the last item returned (UUIDv7 is time ordered). */
  async listForOrg(
    orgId: string,
    query: AuditLogQuery,
  ): Promise<{ items: AuditLogEntry[]; nextCursor: string | null }> {
    if (query.cursor !== undefined && !/^[0-9a-f-]{36}$/.test(query.cursor)) {
      throw new AppError('validation_failed', 'Invalid cursor.');
    }
    const rows = await this.db.auditLog.findMany({
      where: {
        orgId,
        ...(query.action ? { action: query.action } : {}),
        ...(query.cursor ? { id: { lt: query.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    return {
      items: page.map((row) => ({
        id: row.id,
        action: row.action,
        outcome: row.outcome,
        actorType: row.actorType,
        actorUserId: row.actorUserId,
        targetType: row.targetType,
        targetId: row.targetId,
        ipAddress: row.ipAddress,
        metadata: (row.metadata as Record<string, unknown> | null) ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
