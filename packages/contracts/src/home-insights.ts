import { z } from 'zod';
import { IdSchema } from './common.js';

// ───────────── Today's insights on Home ─────────────

/** What a daily card is about. Each kind is found by a fixed check over the studio's own data. */
export const HOME_INSIGHT_KINDS = [
  /** A Roblox metric moved week over week. */
  'metric_move',
  /** A metric moved in the week after an update shipped. */
  'release_signal',
  /** A day far from the metric's recent normal (the anomaly scan). */
  'anomaly',
  /** An A/B test finished in the last week. */
  'experiment_done',
] as const;
export type HomeInsightKind = (typeof HOME_INSIGHT_KINDS)[number];

export type HomeInsightTone = 'good' | 'watch' | 'fix' | 'neutral';

/*
 * Response shapes are plain types: the API builds them from stored rows, and keeping them out of
 * zod keeps every page's bundle (login included) small.
 */

/** The numbers on a card. Always computed in code, never written by the model. */
export interface HomeInsightFactsDto {
  /** The value the card leads with, already formatted ("1,240", "12.5%"), or null. */
  valueText: string | null;
  /** Relative change as a fraction (0.12 = +12%), or null when there is no base. */
  change: number | null;
  better: 'higher' | 'lower' | null;
  unit: 'share' | 'count' | 'minutes' | 'robux' | 'percent' | null;
  /** What the change compares, e.g. "vs the 7 days before". */
  period: string | null;
  /** The UTC day the signal is about (YYYY-MM-DD). */
  asOf: string | null;
  /** True when Roblox may still revise some of the days. */
  tentative: boolean;
}

export interface HomeInsightCardDto {
  id: string;
  /** Stable per signal across days, e.g. "metric:{projectId}:DailyActiveUsers". */
  key: string;
  kind: HomeInsightKind;
  tone: HomeInsightTone;
  project: { id: string; name: string };
  metric: string | null;
  /** Metric group, for the icon. */
  group: 'engagement' | 'stability' | 'monetization' | 'experiment';
  title: string;
  why: string;
  nextStep: string;
  /** "ai" when the words came from the model, "template" for shipLua's plain copy. */
  source: 'ai' | 'template';
  facts: HomeInsightFactsDto;
  /** Studio-relative path of the page with the numbers behind the card. */
  evidencePath: string;
  isMock: boolean;
  /** The member's own thumbs up or down, null until they give one. */
  helpful: boolean | null;
}

export interface HomeInsightsDto {
  /** The UTC day the cards were made for, or null before the first run. */
  day: string | null;
  cards: HomeInsightCardDto[];
}

export const HomeInsightParamsSchema = z.object({ orgId: IdSchema, cardId: IdSchema }).strict();

export const HomeInsightFeedbackRequestSchema = z.object({ helpful: z.boolean() }).strict();
export type HomeInsightFeedbackRequest = z.infer<typeof HomeInsightFeedbackRequestSchema>;
