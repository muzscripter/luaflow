import { IngestFeedbackSchema, type IngestBatch } from '@luaflow/contracts';
import { playerKey } from '../hashing.js';
import { MAX_EVENT_AGE_MS, MAX_FUTURE_MS, type Rejection } from '../ingest/normalize.js';

export interface NormalizedFeedback {
  feedbackKey: string;
  playerKey: string;
  sessionId: string | null;
  category: string;
  rating: number | null;
  body: string;
  properties: Record<string, string | number | boolean> | null;
  occurredAt: Date;
  placeVersion: number | null;
  build: string | null;
  platform: string | null;
  country: string | null;
}

/** Control characters other than line breaks and tabs; never useful in a player's note. */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Checks each feedback item on its own and pseudonymizes the player. Refusals carry reasons
 * that start "feedback:" and never the text or the Roblox id. Pure: no I/O.
 */
export function normalizeFeedback(
  batch: IngestBatch,
  salt: Uint8Array,
  now: Date,
): { feedback: NormalizedFeedback[]; rejections: Rejection[] } {
  const feedback: NormalizedFeedback[] = [];
  const rejections: Rejection[] = [];
  const seen = new Set<string>();
  (batch.feedback ?? []).forEach((raw, index) => {
    const parsed = IngestFeedbackSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      rejections.push({
        index,
        reason: `feedback:invalid:${issue?.path.join('.') || 'item'}`,
        sample: { message: issue?.message.slice(0, 200) ?? null },
      });
      return;
    }
    const item = parsed.data;
    const age = now.getTime() - item.ts;
    if (age > MAX_EVENT_AGE_MS || -age > MAX_FUTURE_MS) {
      rejections.push({ index, reason: 'feedback:bad_time', sample: { id: item.id } });
      return;
    }
    const body = item.text.replace(CONTROL, '').trim();
    if (body.length === 0) {
      rejections.push({ index, reason: 'feedback:empty', sample: { id: item.id } });
      return;
    }
    if (seen.has(item.id)) return;
    seen.add(item.id);
    const context = batch.players?.[item.userId];
    feedback.push({
      feedbackKey: item.id,
      playerKey: playerKey(salt, item.userId),
      sessionId: item.sessionId ?? null,
      category: item.category.trim(),
      rating: item.rating ?? null,
      body,
      properties: item.properties ?? null,
      occurredAt: new Date(Math.min(item.ts, now.getTime())),
      placeVersion: batch.server.placeVersion ?? null,
      build: batch.server.build ?? null,
      platform: context?.platform ?? null,
      country: context?.country ?? null,
    });
  });
  return { feedback, rejections };
}
