import { z } from 'zod';
import { IdSchema } from './common.js';
import { InsightMetricIdSchema } from './insights.js';

/*
 * How one member likes the app in one studio: what they pinned to their own Home, how familiar
 * they are with Roblox analytics (which sets plain or technical words and how much Brain
 * explains), compact or roomy layout, and the date range every game page opens on.
 */

export const HOME_PIN_LIMIT = 12;

export const HomePinSchema = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('metric'), projectId: IdSchema, metric: InsightMetricIdSchema })
    .strict(),
  z.object({ kind: z.literal('agent'), agentId: IdSchema }).strict(),
]);
export type HomePinDto = z.infer<typeof HomePinSchema>;

/** "How familiar are you with Roblox analytics?" Null: not answered or skipped. */
export const FamiliaritySchema = z.enum(['new', 'some', 'pro']);
export type Familiarity = z.infer<typeof FamiliaritySchema>;

export const DensitySchema = z.enum(['roomy', 'compact']);
export type Density = z.infer<typeof DensitySchema>;

export const LayoutRangeSchema = z.enum(['7d', '14d', '28d', '90d']);

export const MemberLayoutSchema = z.object({
  homePins: z.array(HomePinSchema),
  familiarity: FamiliaritySchema.nullable(),
  /** True once the member answered or skipped the familiarity question. */
  familiarityAsked: z.boolean(),
  density: DensitySchema,
  /** The range every game page opens on; null means the default. */
  range: LayoutRangeSchema.nullable(),
});
export type MemberLayoutDto = z.infer<typeof MemberLayoutSchema>;

export const UpdateMemberLayoutRequestSchema = z
  .object({
    homePins: z.array(HomePinSchema).max(HOME_PIN_LIMIT).optional(),
    /** Null skips the question. */
    familiarity: FamiliaritySchema.nullable().optional(),
    density: DensitySchema.optional(),
    range: LayoutRangeSchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateMemberLayoutRequest = z.infer<typeof UpdateMemberLayoutRequestSchema>;
