import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Update timing ─────────────
// When to ship an update, from when this game's own players are on. Hours come from the shipLua
// SDK (Roblox analytics are daily); weekdays fall back to Roblox daily active users. Neither
// source has player ages, so nothing here says anything about age.

export const AudienceShareSchema = z.object({
  key: z.string(),
  label: z.string(),
  /** Share of active players over the period, 0 to 1. */
  share: z.number(),
});
export type AudienceShareDto = z.infer<typeof AudienceShareSchema>;

export const TimingConfidenceSchema = z.enum(['measured', 'thin', 'none']);
export type TimingConfidence = z.infer<typeof TimingConfidenceSchema>;

export const UpdateWindowSchema = z.object({
  /** 0 Sunday to 6 Saturday, UTC. */
  weekday: z.number().int().min(0).max(6),
  /** UTC hour the update should be live by. */
  hourUtc: z.number().int().min(0).max(23),
  /** The next such moment, ISO in UTC. */
  nextAt: z.iso.datetime(),
  /** The same moment for the main audience, e.g. "Sat 10:00 in United States (New York time)". */
  localLabel: z.string().nullable(),
  /** One sentence on why. */
  reason: z.string(),
});

export const UpdateTimingSchema = z.object({
  projectId: IdSchema,
  confidence: TimingConfidenceSchema,
  /** Where each part came from and how much of it there was. */
  sources: z.object({
    hourly: z.object({
      source: z.literal('sdk'),
      days: z.number().int(),
      /** Average players in the busiest hour; tiny values make the pattern noise. */
      peakAverage: z.number().nullable(),
    }),
    weekdays: z.enum(['sdk', 'roblox', 'none']),
    audience: z.enum(['sdk', 'none']),
  }),
  /** Average active players per UTC hour (24 values), or null without hourly data. */
  byHourUtc: z.array(z.number()).nullable(),
  /** Average players per weekday, Sunday first (7 values), or null. */
  byWeekday: z.array(z.number()).nullable(),
  /** Average players per weekday and UTC hour, [weekday][hour], or null. */
  heat: z.array(z.array(z.number())).nullable(),
  peak: z.object({ weekday: z.number().int(), hourUtc: z.number().int() }).nullable(),
  countries: z.array(AudienceShareSchema),
  platforms: z.array(AudienceShareSchema),
  recommended: UpdateWindowSchema.nullable(),
  /** Plain notes to show and repeat: thin data, fallbacks, "no age data". */
  notes: z.array(z.string()),
});
export type UpdateTimingDto = z.infer<typeof UpdateTimingSchema>;
