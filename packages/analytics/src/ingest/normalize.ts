import {
  IngestEventSchema,
  type AnalyticsEnvironmentDto,
  type IngestBatch,
  type IngestEvent,
} from '@luaflow/contracts';
import { playerKey, shortHash } from '../hashing.js';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** Events older than this are refused: late data would silently rewrite closed days. */
export const MAX_EVENT_AGE_MS = 7 * DAY;
/** Game server clocks drift; a little future is tolerated and clamped to now. */
export const MAX_FUTURE_MS = 5 * MINUTE;
/** A single session longer than a day is a bug in the game, not a player. */
const MAX_SESSION_SECONDS = 86_400;
const MAX_PURCHASE_ROBUX = 1_000_000;

export interface NormalizedEvent {
  eventKey: string;
  category: IngestEvent['category'];
  name: string;
  playerKey: string | null;
  sessionId: string | null;
  value: number | null;
  currency: string | null;
  occurredAt: Date;
  placeVersion: number | null;
  build: string | null;
  platform: string | null;
  country: string | null;
  properties: Record<string, string | number | boolean> | null;
}

export interface Rejection {
  index: number;
  reason: string;
  sample: unknown;
}

/**
 * Validates each event on its own (one bad event never drops a batch), pseudonymizes the
 * Roblox user id and attaches the server and player context. Pure: no I/O.
 */
export function normalizeBatch(
  batch: IngestBatch,
  salt: Uint8Array,
  now: Date,
): { events: NormalizedEvent[]; rejections: Rejection[] } {
  const events: NormalizedEvent[] = [];
  const rejections: Rejection[] = [];
  const seen = new Set<string>();
  const keyCache = new Map<string, string>();
  const keyFor = (userId: string) => {
    let key = keyCache.get(userId);
    if (!key) {
      key = playerKey(salt, userId);
      keyCache.set(userId, key);
    }
    return key;
  };

  batch.events.forEach((raw, index) => {
    const parsed = IngestEventSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      rejections.push({
        index,
        reason: `invalid:${issue?.path.join('.') || 'event'}`,
        sample: trimSample(raw),
      });
      return;
    }
    const event = parsed.data;
    const age = now.getTime() - event.ts;
    if (age > MAX_EVENT_AGE_MS) {
      rejections.push({ index, reason: 'too_old', sample: { id: event.id, ts: event.ts } });
      return;
    }
    if (-age > MAX_FUTURE_MS) {
      rejections.push({ index, reason: 'in_future', sample: { id: event.id, ts: event.ts } });
      return;
    }
    const needsPlayer = event.category !== 'performance';
    if (needsPlayer && !event.userId) {
      rejections.push({
        index,
        reason: 'missing:userId',
        sample: { id: event.id, category: event.category },
      });
      return;
    }
    if (seen.has(event.id)) return; // repeated inside the batch: same as a duplicate
    seen.add(event.id);

    let value = event.value ?? null;
    if (event.category === 'session_end' && value !== null) {
      value = Math.min(Math.max(0, Math.round(value)), MAX_SESSION_SECONDS);
    }
    if (event.category === 'purchase') {
      if (value === null || value < 0) {
        rejections.push({ index, reason: 'invalid:value', sample: { id: event.id } });
        return;
      }
      value = Math.min(Math.round(value), MAX_PURCHASE_ROBUX);
    }
    const context = event.userId ? batch.players?.[event.userId] : undefined;
    events.push({
      eventKey: event.id,
      category: event.category,
      name: event.name,
      playerKey: event.userId ? keyFor(event.userId) : null,
      sessionId: event.sessionId ?? null,
      value,
      currency: event.currency ?? null,
      occurredAt: new Date(Math.min(event.ts, now.getTime())),
      placeVersion: batch.server.placeVersion ?? null,
      build: batch.server.build ?? null,
      platform: context?.platform ?? null,
      country: context?.country ?? null,
      properties: withServer(event.properties ?? null, batch.server.jobId),
    });
  });
  return { events, rejections };
}

function withServer(
  properties: Record<string, string | number | boolean> | null,
  jobId: string | undefined,
): Record<string, string | number | boolean> | null {
  if (!jobId) return properties;
  // The JobId identifies a live server; only a one-way hash is kept, for "by server" breakdowns.
  return { ...(properties ?? {}), server: shortHash(jobId) };
}

function trimSample(raw: unknown): unknown {
  if (raw === null || typeof raw !== 'object') return { type: typeof raw };
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw).slice(0, 12)) {
    if (key === 'userId') continue; // never keep a raw Roblox id, even in a rejection sample
    out[key.slice(0, 40)] =
      typeof value === 'string'
        ? value.slice(0, 80)
        : typeof value === 'object'
          ? '[object]'
          : value;
  }
  return out;
}

/** Rolled-up deltas for one player on one UTC day, from newly inserted LIVE events. */
export interface PlayerDayDelta {
  playerKey: string;
  day: string;
  firstAt: Date;
  lastAt: Date;
  sessions: number;
  playtimeSeconds: number;
  events: number;
  purchases: number;
  robux: number;
  country: string | null;
  platform: string | null;
  build: string | null;
  level: number | null;
}

export function rollUp(events: readonly NormalizedEvent[]): PlayerDayDelta[] {
  const byKey = new Map<string, PlayerDayDelta>();
  for (const event of events) {
    if (!event.playerKey) continue;
    const day = event.occurredAt.toISOString().slice(0, 10);
    const id = `${event.playerKey}|${day}`;
    let delta = byKey.get(id);
    if (!delta) {
      delta = {
        playerKey: event.playerKey,
        day,
        firstAt: event.occurredAt,
        lastAt: event.occurredAt,
        sessions: 0,
        playtimeSeconds: 0,
        events: 0,
        purchases: 0,
        robux: 0,
        country: null,
        platform: null,
        build: null,
        level: null,
      };
      byKey.set(id, delta);
    }
    if (event.occurredAt < delta.firstAt) delta.firstAt = event.occurredAt;
    if (event.occurredAt >= delta.lastAt) {
      delta.lastAt = event.occurredAt;
      delta.country = event.country ?? delta.country;
      delta.platform = event.platform ?? delta.platform;
      delta.build = event.build ?? delta.build;
    }
    delta.events += 1;
    if (event.category === 'session_start') delta.sessions += 1;
    if (event.category === 'session_end') delta.playtimeSeconds += event.value ?? 0;
    if (event.category === 'purchase') {
      delta.purchases += 1;
      delta.robux += event.value ?? 0;
    }
    const level = event.properties?.level;
    if (typeof level === 'number' && Number.isFinite(level)) delta.level = level;
  }
  return [...byKey.values()];
}

export function environmentOf(token: string): AnalyticsEnvironmentDto | null {
  if (token.startsWith('slk_live_')) return 'LIVE';
  if (token.startsWith('slk_test_')) return 'TEST';
  return null;
}
