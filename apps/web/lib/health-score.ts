import type { ScoreRow } from './scorecard';

/*
 * Health score 0-100: one number for "how is this game doing against similar Roblox games",
 * built only from the scorecard rows that Roblox's benchmarks could place. Each part says how
 * many points it adds, so "Explain this number" can show the whole sum.
 */

/** How much each metric counts. Retention and crashes weigh most: they decide everything else. */
const WEIGHT: Partial<Record<ScoreRow['metric']['id'], number>> = {
  ForwardD1Retention: 1.5,
  ForwardD7Retention: 1,
  AverageSessionLengthMinutes: 1,
  PayingUsersCVR: 1,
  ClientCrashRate15m: 1.5,
};

/** At least this many placed metrics before a single number means anything. */
export const MIN_PARTS = 2;

export interface HealthPart {
  label: string;
  /** Share of similar games beaten, 0-100. */
  beats: number;
  weight: number;
  /** Points this part adds to the score; the parts sum to the score. */
  points: number;
}

export interface HealthScore {
  /** 0-100, or null when too few metrics could be compared. */
  score: number | null;
  band: 'Strong' | 'Healthy' | 'Mixed' | 'Struggling' | null;
  parts: HealthPart[];
  /** What was left out and why, in plain words. */
  missing: string[];
  /** One sentence that says what the number means. */
  summary: string;
}

export function healthBand(score: number): NonNullable<HealthScore['band']> {
  if (score >= 75) return 'Strong';
  if (score >= 55) return 'Healthy';
  if (score >= 35) return 'Mixed';
  return 'Struggling';
}

export function healthScore(rows: ScoreRow[]): HealthScore {
  const placed = rows.filter((r) => r.beats !== null && WEIGHT[r.metric.id] !== undefined);
  const missing = rows
    .filter((r) => WEIGHT[r.metric.id] !== undefined && r.beats === null)
    .map((r) => `${r.metric.plain}: ${reason(r)}`);
  if (placed.length < MIN_PARTS) {
    return {
      score: null,
      band: null,
      parts: [],
      missing,
      summary:
        'Not enough data for a health score yet. It needs at least two numbers Roblox can compare with similar games.',
    };
  }
  const totalWeight = placed.reduce((sum, r) => sum + WEIGHT[r.metric.id]!, 0);
  const parts = placed.map((r) => {
    const weight = WEIGHT[r.metric.id]!;
    return {
      label: r.metric.plain,
      beats: Math.round(r.beats!),
      weight,
      points: (r.beats! * weight) / totalWeight,
    };
  });
  const score = Math.round(parts.reduce((sum, p) => sum + p.points, 0));
  const band = healthBand(score);
  return {
    score,
    band,
    parts: parts.map((p) => ({ ...p, points: Math.round(p.points * 10) / 10 })),
    missing,
    summary: `${score} means this game does better than about ${score}% of similar Roblox games, on average across ${parts.length} numbers.`,
  };
}

function reason(row: ScoreRow): string {
  if (row.detail.includes('fewer than')) return 'fewer than 7 days of data';
  if (row.detail.includes('Too few players')) return 'too few players to compare';
  return 'no comparison from Roblox';
}
