import { z } from 'zod';
import { IdSchema } from './common.js';
import { InsightMetricIdSchema } from './insights.js';

/*
 * Goals a studio sets for one game: a Roblox metric, a target and a date. The honest label
 * (Reachable, Stretch, Needs a big change) is worked out from the game's own trend and similar
 * games' benchmarks when the page reads them, so it moves as the numbers do.
 */

export const GAME_GOAL_LIMIT = 12;

export const CreateGameGoalRequestSchema = z
  .object({
    metric: InsightMetricIdSchema,
    /** In the metric's own unit: a share as a fraction (0.25), minutes, Robux, players. */
    target: z.number().finite().min(0).max(1e9),
    deadline: z.iso.date(),
  })
  .strict();
export type CreateGameGoalRequest = z.infer<typeof CreateGameGoalRequestSchema>;

export const GameGoalParamsSchema = z
  .object({ orgId: IdSchema, projectId: IdSchema, goalId: IdSchema })
  .strict();

export const GameGoalSchema = z.object({
  id: IdSchema,
  metric: InsightMetricIdSchema,
  target: z.number(),
  deadline: z.iso.date(),
  createdBy: z.object({ id: IdSchema, displayName: z.string() }),
  createdAt: z.iso.datetime(),
});
export type GameGoalDto = z.infer<typeof GameGoalSchema>;

export const GameGoalListSchema = z.object({ items: z.array(GameGoalSchema) });
export type GameGoalListDto = z.infer<typeof GameGoalListSchema>;
