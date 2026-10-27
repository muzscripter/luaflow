import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuditLogService, RequestMeta } from '@luaflow/audit-log';
import {
  AppError,
  type AnalyticsWebhookDto,
  type SaveAnalyticsWebhookRequest,
} from '@luaflow/contracts';
import {
  isUniqueViolation,
  Prisma,
  withTenant,
  type AnalyticsWebhook,
  type AnalyticsWebhookEvent,
  type DatabaseClient,
} from '@luaflow/db';
import type { MembershipContext } from '@luaflow/orgs';
import { buildSecretAad, uuidv7, type EnvelopeEncryptor } from '@luaflow/security';
import type { HealthAuthorizer } from './health.service.js';

const AAD_KIND = 'ANALYTICS_WEBHOOK_SECRET';
/** Roblox signs the send time; anything older or further ahead than this is refused as a replay. */
export const WEBHOOK_TOLERANCE_SECONDS = 600;
const RECENT_EVENTS = 20;
const MAX_STRING = 500;
const MAX_KEYS = 50;

export type WebhookOutcome =
  | { status: 'accepted'; outcome: 'recorded' | 'duplicate' | 'universe_mismatch' | 'test' }
  | { status: 'rejected'; reason: 'unknown' | 'signature' | 'stale' | 'malformed' };

/**
 * Roblox analytics alert webhooks. The member creates the webhook in Creator Hub with a secret
 * of their choosing and enters the same secret here, where it is sealed. Each delivery is
 * checked against Roblox's documented signature (HMAC-SHA256 over "timestamp.body"), refused when
 * stale, matched to the experience, and kept once per NotificationId. Payloads are stored as
 * data: nothing in them triggers an action.
 */
export class AnalyticsWebhooksService {
  constructor(
    private readonly db: DatabaseClient,
    private readonly authorizer: HealthAuthorizer,
    private readonly audit: AuditLogService,
    private readonly options: {
      encryptor: EnvelopeEncryptor | null;
      baseUrl: string;
      clock?: () => Date;
    },
  ) {}

  private now() {
    return this.options.clock?.() ?? new Date();
  }

  async get(ctx: MembershipContext, projectId: string): Promise<AnalyticsWebhookDto | null> {
    await this.authorizer.assertAllowed(ctx, 'analytics.read');
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const hook = await tx.analyticsWebhook.findFirst({ where: { orgId, projectId } });
      if (!hook) return null;
      const events = await tx.analyticsWebhookEvent.findMany({
        where: { orgId, projectId },
        orderBy: { receivedAt: 'desc' },
        take: RECENT_EVENTS,
      });
      return this.toDto(hook, events);
    });
  }

  /** Sets or replaces the signing secret. Replacing keeps the same URL. */
  async save(
    ctx: MembershipContext,
    input: SaveAnalyticsWebhookRequest,
    request: RequestMeta,
  ): Promise<AnalyticsWebhookDto> {
    await this.authorizer.assertAllowed(ctx, 'analytics.webhook.manage', {}, request);
    const encryptor = this.options.encryptor;
    if (!encryptor) {
      throw new AppError(
        'provider_unavailable',
        'Secret storage is not configured on this server.',
      );
    }
    const orgId = ctx.org.id;
    return withTenant(this.db, orgId, async (tx) => {
      const project = await tx.project.findFirst({
        where: { orgId, id: input.projectId, deletedAt: null },
      });
      if (!project) {
        throw new AppError('validation_failed', 'Pick one of this studio’s experiences.', [
          { path: 'projectId', message: 'Unknown experience' },
        ]);
      }
      const existing = await tx.analyticsWebhook.findFirst({
        where: { orgId, projectId: project.id },
      });
      const id = existing?.id ?? uuidv7();
      const plaintext = Buffer.from(input.secret, 'utf8');
      let sealed;
      try {
        sealed = await encryptor.encrypt(plaintext, buildSecretAad(orgId, id, AAD_KIND));
      } finally {
        plaintext.fill(0);
      }
      const data = {
        ciphertext: new Uint8Array(sealed.ciphertext),
        iv: new Uint8Array(sealed.iv),
        authTag: new Uint8Array(sealed.authTag),
        encryptedDataKey: new Uint8Array(sealed.encryptedDataKey),
        kmsKeyId: sealed.kmsKeyId,
      };
      const hook = existing
        ? await tx.analyticsWebhook.update({ where: { id }, data })
        : await tx.analyticsWebhook.create({
            data: { id, orgId, projectId: project.id, createdById: ctx.membership.userId, ...data },
          });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'analytics_webhook.saved',
          targetType: 'analytics_webhook',
          targetId: hook.id,
          metadata: { projectId: project.id, replaced: Boolean(existing) },
          request,
        },
        tx,
      );
      return this.toDto(hook, []);
    });
  }

  async remove(ctx: MembershipContext, projectId: string, request: RequestMeta): Promise<void> {
    await this.authorizer.assertAllowed(ctx, 'analytics.webhook.manage', {}, request);
    const orgId = ctx.org.id;
    await withTenant(this.db, orgId, async (tx) => {
      const hook = await tx.analyticsWebhook.findFirst({ where: { orgId, projectId } });
      if (!hook) throw new AppError('not_found', 'No webhook is set up for this experience.');
      await tx.analyticsWebhook.delete({ where: { id: hook.id } });
      await this.audit.record(
        {
          orgId,
          actor: { type: 'USER', userId: ctx.membership.userId },
          action: 'analytics_webhook.removed',
          targetType: 'analytics_webhook',
          targetId: hook.id,
          metadata: { projectId },
          request,
        },
        tx,
      );
    });
  }

  /** One delivery from Roblox. `rawBody` is the exact bytes that were signed. */
  async receive(
    orgId: string,
    webhookId: string,
    signatureHeader: string | undefined,
    rawBody: string,
  ): Promise<WebhookOutcome> {
    const encryptor = this.options.encryptor;
    if (!encryptor) return { status: 'rejected', reason: 'unknown' };
    return withTenant(this.db, orgId, async (tx) => {
      const hook = await tx.analyticsWebhook.findFirst({
        where: { orgId, id: webhookId },
        include: { project: { select: { robloxUniverseId: true, deletedAt: true } } },
      });
      if (!hook || hook.project.deletedAt) return { status: 'rejected', reason: 'unknown' };
      const plaintext = await encryptor.decrypt(
        {
          ciphertext: Buffer.from(hook.ciphertext),
          iv: Buffer.from(hook.iv),
          authTag: Buffer.from(hook.authTag),
          encryptedDataKey: Buffer.from(hook.encryptedDataKey),
          kmsKeyId: hook.kmsKeyId,
        },
        buildSecretAad(orgId, hook.id, AAD_KIND),
      );
      let verdict: 'ok' | 'signature' | 'stale';
      try {
        verdict = verifyRobloxSignature(
          signatureHeader,
          rawBody,
          plaintext,
          Math.floor(this.now().getTime() / 1000),
        );
      } finally {
        plaintext.fill(0);
      }
      if (verdict !== 'ok') return { status: 'rejected', reason: verdict };

      let envelope: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(rawBody);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
          throw new Error();
        envelope = parsed as Record<string, unknown>;
      } catch {
        return { status: 'rejected', reason: 'malformed' };
      }
      const notificationId = str(envelope.NotificationId, 100);
      if (!notificationId) return { status: 'rejected', reason: 'malformed' };
      const eventType = str(envelope.EventType, 100) ?? 'Unknown';
      const eventTimeRaw = str(envelope.EventTime, 40);
      const eventTime =
        eventTimeRaw && !Number.isNaN(Date.parse(eventTimeRaw)) ? new Date(eventTimeRaw) : null;
      const payload = clean(envelope.EventPayload, 0);
      const universe = findUniverseId(envelope.EventPayload);
      const expected = hook.project.robloxUniverseId?.toString() ?? null;
      const outcome: 'recorded' | 'universe_mismatch' | 'test' =
        universe && expected && universe !== expected
          ? 'universe_mismatch'
          : /sample|test/i.test(eventType)
            ? 'test'
            : 'recorded';
      // Roblox retries until it sees a 2xx; the same notification is kept once.
      const seen = await tx.analyticsWebhookEvent.findFirst({
        where: { orgId, projectId: hook.projectId, notificationId },
        select: { id: true },
      });
      if (seen) return { status: 'accepted', outcome: 'duplicate' };
      try {
        await tx.analyticsWebhookEvent.create({
          data: {
            id: uuidv7(),
            orgId,
            projectId: hook.projectId,
            notificationId,
            eventType,
            eventTime,
            payload: payload === null ? Prisma.DbNull : (payload as Prisma.InputJsonValue),
            outcome,
            receivedAt: this.now(),
          },
        });
      } catch (error) {
        // Two deliveries of one notification at the same moment: the unique index keeps one.
        if (isUniqueViolation(error)) return { status: 'accepted', outcome: 'duplicate' };
        throw error;
      }
      await tx.analyticsWebhook.update({
        where: { id: hook.id },
        data: { lastReceivedAt: this.now() },
      });
      return { status: 'accepted', outcome };
    });
  }

  private toDto(hook: AnalyticsWebhook, events: AnalyticsWebhookEvent[]): AnalyticsWebhookDto {
    return {
      id: hook.id,
      projectId: hook.projectId,
      url: `${this.options.baseUrl}/roblox/${hook.orgId}/${hook.id}`,
      createdAt: hook.createdAt.toISOString(),
      lastReceivedAt: hook.lastReceivedAt?.toISOString() ?? null,
      recent: events.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        eventTime: event.eventTime?.toISOString() ?? null,
        outcome: event.outcome,
        receivedAt: event.receivedAt.toISOString(),
      })),
    };
  }
}

/**
 * Roblox's webhook signature: header `roblox-signature: t=<unix seconds>,v1=<base64>` where the
 * value is HMAC-SHA256 of "<t>.<raw body>" keyed with the secret.
 */
export function verifyRobloxSignature(
  header: string | undefined,
  rawBody: string,
  secret: Buffer,
  nowSeconds: number,
): 'ok' | 'signature' | 'stale' {
  if (!header || header.length > 2000) return 'signature';
  let timestamp: string | null = null;
  const signatures: string[] = [];
  for (const part of header.split(',')) {
    const [key, ...rest] = part.trim().split('=');
    const value = rest.join('=');
    if (key === 't') timestamp = value;
    else if (key === 'v1' && value) signatures.push(value);
  }
  if (!timestamp || !/^\d{1,12}$/.test(timestamp) || signatures.length === 0) return 'signature';
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  const matches = signatures.some((signature) => {
    const given = Buffer.from(signature, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!matches) return 'signature';
  // Checked after the signature so an attacker learns nothing from the timing of a stale reply.
  return Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS ? 'stale' : 'ok';
}

function str(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, max) : null;
}

/** A bounded copy of untrusted JSON: short strings, few keys, shallow. */
function clean(value: unknown, depth: number): unknown {
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value.slice(0, MAX_STRING);
  if (depth >= 4) return null;
  if (Array.isArray(value)) return value.slice(0, MAX_KEYS).map((v) => clean(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value).slice(0, MAX_KEYS)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      out[key.slice(0, 100)] = clean(v, depth + 1);
    }
    return out;
  }
  return null;
}

/** The universe a payload names, when it names one in a field called like a universe id. */
function findUniverseId(value: unknown, depth = 0): string | null {
  if (depth > 3 || typeof value !== 'object' || value === null) return null;
  for (const [key, v] of Object.entries(value)) {
    if (/^universe_?id$/i.test(key) && (typeof v === 'string' || typeof v === 'number')) {
      return String(v);
    }
  }
  for (const v of Object.values(value)) {
    const found = findUniverseId(v, depth + 1);
    if (found) return found;
  }
  return null;
}
