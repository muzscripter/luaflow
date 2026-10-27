import { randomBytes } from 'node:crypto';
import {
  AppError,
  INGEST_KEY_PREFIX,
  type AnalyticsEnvironmentDto,
  type IngestBatch,
  type IngestResultDto,
} from '@luaflow/contracts';
import { Prisma, withTenant, type DatabaseClient, type TransactionClient } from '@luaflow/db';
import { hashToken, uuidv7 } from '@luaflow/security';
import { normalizeFeedback, type NormalizedFeedback } from '../feedback/normalize-feedback.js';
import { playerKey } from '../hashing.js';
import { normalizeBatch, rollUp, type NormalizedEvent, type Rejection } from './normalize.js';

const SIGNED_OUT = 'This ingest key is not valid.';
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60_000;
/** Per player per experience per UTC day; the SDK also spaces one player's submissions. */
export const FEEDBACK_PER_PLAYER_PER_DAY = 10;

export interface IngestPrincipal {
  keyId: string;
  orgId: string;
  projectId: string;
  environment: AnalyticsEnvironmentDto;
}

/** The salt for an experience, created on first use. Run inside withTenant. */
export async function ensureSettings(
  tx: TransactionClient,
  orgId: string,
  projectId: string,
): Promise<{ playerSalt: Uint8Array; firstEventAt: Date | null }> {
  const existing = await tx.analyticsSettings.findUnique({
    where: { orgId_projectId: { orgId, projectId } },
    select: { playerSalt: true, firstEventAt: true },
  });
  if (existing) return existing;
  await tx.$executeRaw`
    INSERT INTO analytics_settings (org_id, project_id, player_salt, updated_at)
    VALUES (${orgId}::uuid, ${projectId}::uuid, ${new Uint8Array(randomBytes(32))}, now())
    ON CONFLICT (org_id, project_id) DO NOTHING`;
  return tx.analyticsSettings.findUniqueOrThrow({
    where: { orgId_projectId: { orgId, projectId } },
    select: { playerSalt: true, firstEventAt: true },
  });
}

/**
 * Accepts event batches from game servers running the ShipLua SDK. The ingest key alone decides
 * the studio, experience and environment. Raw events are deduplicated by the SDK's event id;
 * only newly inserted LIVE events update player totals, daily rollups and experiment exposures,
 * so retries can never double count. TEST events are stored for the live debugger only.
 */
export class IngestService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  /** Resolves `Authorization: Bearer slk_...`. Throws `unauthenticated` for anything wrong. */
  async authenticate(token: string | undefined): Promise<IngestPrincipal> {
    if (!token?.startsWith(INGEST_KEY_PREFIX) || token.length > 120) {
      throw new AppError('unauthenticated', SIGNED_OUT);
    }
    const row = await this.db.analyticsIngestKey.findUnique({
      where: { secretHash: hashToken(token) },
    });
    if (!row || row.revokedAt !== null) {
      throw new AppError('unauthenticated', SIGNED_OUT);
    }
    const project = await withTenant(this.db, row.orgId, (tx) =>
      tx.project.findFirst({
        where: { orgId: row.orgId, id: row.projectId, deletedAt: null, status: 'ACTIVE' },
        select: { id: true },
      }),
    );
    if (!project) throw new AppError('unauthenticated', SIGNED_OUT);
    const now = this.clock();
    if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS) {
      await this.db.analyticsIngestKey.update({ where: { id: row.id }, data: { lastUsedAt: now } });
    }
    return {
      keyId: row.id,
      orgId: row.orgId,
      projectId: row.projectId,
      environment: row.environment,
    };
  }

  /**
   * Player keys for Roblox user ids, for the runtime resolver. The ids are hashed with the
   * experience salt and never stored by this call.
   */
  async playersFor(
    principal: IngestPrincipal,
    userIds: readonly string[],
  ): Promise<{ userId: string; playerKey: string }[]> {
    const { orgId, projectId } = principal;
    const settings = await withTenant(this.db, orgId, (tx) => ensureSettings(tx, orgId, projectId));
    return [...new Set(userIds)].map((userId) => ({
      userId,
      playerKey: playerKey(settings.playerSalt, userId),
    }));
  }

  async ingest(principal: IngestPrincipal, batch: IngestBatch): Promise<IngestResultDto> {
    const { orgId, projectId, environment } = principal;
    const now = this.clock();
    return withTenant(
      this.db,
      orgId,
      async (tx) => {
        const settings = await ensureSettings(tx, orgId, projectId);
        const { events, rejections } = normalizeBatch(batch, settings.playerSalt, now);
        const notes = normalizeFeedback(batch, settings.playerSalt, now);
        rejections.push(...notes.rejections);
        const inserted = await this.insertEvents(tx, orgId, projectId, environment, batch, events);
        const feedbackAccepted = await this.insertFeedback(
          tx,
          orgId,
          projectId,
          environment,
          notes.feedback,
          now,
          rejections,
        );
        if (environment === 'LIVE' && inserted.length > 0) {
          await this.applyRollups(tx, orgId, projectId, inserted);
          await this.recordExposures(tx, orgId, projectId, inserted);
        }
        if (events.length > 0 || feedbackAccepted > 0) {
          await tx.analyticsSettings.update({
            where: { orgId_projectId: { orgId, projectId } },
            data:
              environment === 'LIVE'
                ? {
                    lastEventAt: now,
                    sdkVersion: batch.sdk.version,
                    ...(settings.firstEventAt ? {} : { firstEventAt: now }),
                  }
                : { lastTestEventAt: now, sdkVersion: batch.sdk.version },
          });
        }
        await this.recordRejections(tx, orgId, projectId, rejections, now);
        return {
          accepted: inserted.length,
          duplicates: events.length - inserted.length,
          // Feedback refusals carry index -1: the SDK maps indexes to events only.
          rejected: rejections.slice(0, 50).map(({ index, reason }) => ({
            index: reason.startsWith('feedback:') ? -1 : index,
            reason,
          })),
          feedbackAccepted,
          retryAfter: null,
        };
      },
      { timeoutMs: 20_000 },
    );
  }

  /** Records a batch the API refused before it reached `ingest` (e.g. a bad envelope). */
  async rejectBatch(principal: IngestPrincipal, reason: string, sample: unknown): Promise<void> {
    await withTenant(this.db, principal.orgId, (tx) =>
      this.recordRejections(
        tx,
        principal.orgId,
        principal.projectId,
        [{ index: -1, reason, sample }],
        this.clock(),
      ),
    );
  }

  private async insertEvents(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    environment: AnalyticsEnvironmentDto,
    batch: IngestBatch,
    events: NormalizedEvent[],
  ): Promise<NormalizedEvent[]> {
    if (events.length === 0) return [];
    const rows = await tx.analyticsEvent.createManyAndReturn({
      data: events.map((e) => ({
        id: uuidv7(),
        orgId,
        projectId,
        environment,
        eventKey: e.eventKey,
        category: e.category,
        name: e.name,
        playerKey: e.playerKey,
        sessionId: e.sessionId,
        value: e.value,
        currency: e.currency,
        occurredAt: e.occurredAt,
        placeVersion: e.placeVersion,
        build: e.build,
        platform: e.platform,
        country: e.country,
        properties: e.properties ?? Prisma.DbNull,
        sdkVersion: batch.sdk.version,
      })),
      skipDuplicates: true,
      select: { eventKey: true },
    });
    const fresh = new Set(rows.map((r) => r.eventKey));
    return events.filter((e) => fresh.has(e.eventKey));
  }

  /**
   * Stores new feedback, dropping repeats by the SDK's id and anything over the per-player daily
   * cap (so one player, or a broken form, cannot flood the inbox).
   */
  private async insertFeedback(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    environment: AnalyticsEnvironmentDto,
    items: NormalizedFeedback[],
    now: Date,
    rejections: Rejection[],
  ): Promise<number> {
    if (items.length === 0) return 0;
    const dayStart = new Date(Math.floor(now.getTime() / 86_400_000) * 86_400_000);
    const keys = [...new Set(items.map((f) => f.playerKey))];
    const counts = await tx.playerFeedback.groupBy({
      by: ['playerKey'],
      where: { orgId, projectId, playerKey: { in: keys }, receivedAt: { gte: dayStart } },
      _count: { _all: true },
    });
    const used = new Map(counts.map((c) => [c.playerKey, c._count._all]));
    const allowed: NormalizedFeedback[] = [];
    items.forEach((item, index) => {
      const count = used.get(item.playerKey) ?? 0;
      if (count >= FEEDBACK_PER_PLAYER_PER_DAY) {
        rejections.push({ index, reason: 'feedback:daily_limit', sample: null });
        return;
      }
      used.set(item.playerKey, count + 1);
      allowed.push(item);
    });
    if (allowed.length === 0) return 0;
    const result = await tx.playerFeedback.createMany({
      data: allowed.map((f) => ({
        id: uuidv7(),
        orgId,
        projectId,
        environment,
        feedbackKey: f.feedbackKey,
        playerKey: f.playerKey,
        sessionId: f.sessionId,
        category: f.category,
        rating: f.rating,
        body: f.body,
        properties: f.properties ?? Prisma.DbNull,
        placeVersion: f.placeVersion,
        build: f.build,
        platform: f.platform,
        country: f.country,
        occurredAt: f.occurredAt,
        receivedAt: now,
      })),
      skipDuplicates: true,
    });
    return result.count;
  }

  private async applyRollups(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    events: NormalizedEvent[],
  ): Promise<void> {
    const deltas = rollUp(events);
    if (deltas.length === 0) return;
    // Players first: their first_seen_at decides the cohort day of each player-day row.
    await tx.$executeRaw`
      INSERT INTO analytics_players AS p (
        org_id, project_id, player_key, first_seen_at, last_seen_at, sessions, playtime_seconds,
        purchases, robux_spent, country, platform, last_build, attributes
      )
      SELECT ${orgId}::uuid, ${projectId}::uuid, d.player_key, min(d.first_at), max(d.last_at),
             sum(d.sessions)::int, sum(d.playtime)::int, sum(d.purchases)::int, sum(d.robux)::int,
             (array_agg(d.country ORDER BY d.last_at DESC) FILTER (WHERE d.country IS NOT NULL))[1],
             (array_agg(d.platform ORDER BY d.last_at DESC) FILTER (WHERE d.platform IS NOT NULL))[1],
             (array_agg(d.build ORDER BY d.last_at DESC) FILTER (WHERE d.build IS NOT NULL))[1],
             CASE WHEN bool_or(d.level IS NOT NULL)
               THEN jsonb_build_object('level',
                 (array_agg(d.level ORDER BY d.last_at DESC) FILTER (WHERE d.level IS NOT NULL))[1])
             END
      FROM unnest(
        ${deltas.map((d) => d.playerKey)}::text[],
        ${deltas.map((d) => d.firstAt)}::timestamptz[],
        ${deltas.map((d) => d.lastAt)}::timestamptz[],
        ${deltas.map((d) => d.sessions)}::int[],
        ${deltas.map((d) => d.playtimeSeconds)}::int[],
        ${deltas.map((d) => d.purchases)}::int[],
        ${deltas.map((d) => d.robux)}::int[],
        ${deltas.map((d) => d.country)}::text[],
        ${deltas.map((d) => d.platform)}::text[],
        ${deltas.map((d) => d.build)}::text[],
        ${deltas.map((d) => d.level)}::float8[]
      ) AS d(player_key, first_at, last_at, sessions, playtime, purchases, robux, country,
             platform, build, level)
      GROUP BY d.player_key
      ON CONFLICT (project_id, player_key) DO UPDATE SET
        first_seen_at = LEAST(p.first_seen_at, EXCLUDED.first_seen_at),
        last_seen_at = GREATEST(p.last_seen_at, EXCLUDED.last_seen_at),
        sessions = p.sessions + EXCLUDED.sessions,
        playtime_seconds = p.playtime_seconds + EXCLUDED.playtime_seconds,
        purchases = p.purchases + EXCLUDED.purchases,
        robux_spent = p.robux_spent + EXCLUDED.robux_spent,
        country = COALESCE(EXCLUDED.country, p.country),
        platform = COALESCE(EXCLUDED.platform, p.platform),
        last_build = COALESCE(EXCLUDED.last_build, p.last_build),
        attributes = CASE WHEN EXCLUDED.attributes IS NULL THEN p.attributes
                          ELSE COALESCE(p.attributes, '{}'::jsonb) || EXCLUDED.attributes END`;
    await tx.$executeRaw`
      INSERT INTO analytics_player_days AS pd (
        org_id, project_id, day, player_key, cohort_day, sessions, playtime_seconds, events,
        purchases, robux_spent
      )
      SELECT ${orgId}::uuid, ${projectId}::uuid, d.day::date, d.player_key,
             (p.first_seen_at AT TIME ZONE 'UTC')::date, d.sessions, d.playtime, d.events,
             d.purchases, d.robux
      FROM unnest(
        ${deltas.map((d) => d.playerKey)}::text[],
        ${deltas.map((d) => d.day)}::text[],
        ${deltas.map((d) => d.sessions)}::int[],
        ${deltas.map((d) => d.playtimeSeconds)}::int[],
        ${deltas.map((d) => d.events)}::int[],
        ${deltas.map((d) => d.purchases)}::int[],
        ${deltas.map((d) => d.robux)}::int[]
      ) AS d(player_key, day, sessions, playtime, events, purchases, robux)
      JOIN analytics_players p ON p.project_id = ${projectId}::uuid AND p.player_key = d.player_key
      ON CONFLICT (project_id, day, player_key) DO UPDATE SET
        cohort_day = LEAST(pd.cohort_day, EXCLUDED.cohort_day),
        sessions = pd.sessions + EXCLUDED.sessions,
        playtime_seconds = pd.playtime_seconds + EXCLUDED.playtime_seconds,
        events = pd.events + EXCLUDED.events,
        purchases = pd.purchases + EXCLUDED.purchases,
        robux_spent = pd.robux_spent + EXCLUDED.robux_spent`;
  }

  /** An exposure event's name is the experiment key and its "variant" property the variant. */
  private async recordExposures(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    events: NormalizedEvent[],
  ): Promise<void> {
    const exposures = events.filter(
      (e) => e.category === 'exposure' && e.playerKey && typeof e.properties?.variant === 'string',
    );
    if (exposures.length === 0) return;
    // Only exposures to a running experiment, for a variant it has, are counted.
    await tx.$executeRaw`
      INSERT INTO experiment_exposures (org_id, project_id, experiment_id, player_key, variant_key, first_exposed_at)
      SELECT ${orgId}::uuid, ${projectId}::uuid, x.id, d.player_key, d.variant, min(d.at)
      FROM unnest(
        ${exposures.map((e) => e.name)}::text[],
        ${exposures.map((e) => e.playerKey)}::text[],
        ${exposures.map((e) => String(e.properties?.variant))}::text[],
        ${exposures.map((e) => e.occurredAt)}::timestamptz[]
      ) AS d(key, player_key, variant, at)
      JOIN experiments x ON x.project_id = ${projectId}::uuid AND x.key = d.key AND x.status = 'RUNNING'
      JOIN experiment_variants v ON v.experiment_id = x.id AND v.key = d.variant
      GROUP BY x.id, d.player_key, d.variant
      ON CONFLICT (experiment_id, player_key) DO NOTHING`;
  }

  private async recordRejections(
    tx: TransactionClient,
    orgId: string,
    projectId: string,
    rejections: Rejection[],
    now: Date,
  ): Promise<void> {
    if (rejections.length === 0) return;
    const hour = new Date(Math.floor(now.getTime() / 3_600_000) * 3_600_000);
    const byReason = new Map<string, { count: number; sample: unknown }>();
    for (const r of rejections) {
      const reason = r.reason.slice(0, 64);
      const entry = byReason.get(reason) ?? { count: 0, sample: r.sample };
      entry.count += 1;
      byReason.set(reason, entry);
    }
    for (const [reason, { count, sample }] of byReason) {
      const json = JSON.stringify(sample ?? null).slice(0, 1000);
      await tx.$executeRaw`
        INSERT INTO analytics_ingest_rejections (id, org_id, project_id, hour, reason, count, sample, last_at)
        VALUES (${uuidv7()}::uuid, ${orgId}::uuid, ${projectId}::uuid, ${hour}, ${reason}, ${count},
                ${safeJson(json)}::jsonb, ${now})
        ON CONFLICT (project_id, hour, reason) DO UPDATE SET
          count = analytics_ingest_rejections.count + EXCLUDED.count,
          sample = EXCLUDED.sample,
          last_at = EXCLUDED.last_at`;
    }
  }
}

/** A cut JSON string may not parse; fall back to a marker instead of failing the batch. */
function safeJson(json: string): string {
  try {
    JSON.parse(json);
    return json;
  } catch {
    return '{"truncated":true}';
  }
}
