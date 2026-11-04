import type {
  InsightBenchmarkDto,
  InsightMetricDto,
  InsightMetricId,
  MetricPointDto,
} from '@luaflow/contracts';
import { average, lastDays, revenuePerDailyUser } from './game-metrics';

/*
 * The Insights scorecard: one plain line per metric that says where this game stands against
 * similar Roblox games (Roblox's experimental Benchmarks API) and what that means. Pure, so the
 * wording and the maths are tested without a page.
 */

/** Traffic light on a number: green good, amber watch, red fix, grey not enough data. */
export type Verdict = 'good' | 'watch' | 'fix' | 'unknown';

export const VERDICT_LABEL: Record<Verdict, string> = {
  good: 'Doing well',
  watch: 'Room to improve',
  fix: 'Fix first',
  unknown: 'Not enough data',
};

/** Below this many daily players a rate says little; matches the server's small-game rule. */
export const SMALL_GAME_DAU = 50;
/** Benchmarks cover the last 28 days, so the game's own number does too. */
export const SCORE_DAYS = 28;
const MIN_DAYS = 7;

export interface ScoreMetric {
  id: InsightMetricId | 'ARPPU';
  /** Plain words first; the technical name shows on hover. */
  plain: string;
  technical: string;
  /** Why it matters, in one sentence. */
  why: string;
}

/** The metrics muz expects on the scorecard, in reading order. */
export const SCORECARD: readonly ScoreMetric[] = [
  {
    id: 'ForwardD1Retention',
    plain: 'Came back the next day',
    technical: 'Day 1 retention',
    why: 'The first sign that new players liked their first visit.',
  },
  {
    id: 'ForwardD7Retention',
    plain: 'Came back a week later',
    technical: 'Day 7 retention',
    why: 'Shows whether the game gives players a reason to keep coming back.',
  },
  {
    id: 'AverageSessionLengthMinutes',
    plain: 'Minutes per visit',
    technical: 'Average session length',
    why: 'Longer visits usually mean players found something to do.',
  },
  {
    id: 'PayingUsersCVR',
    plain: 'Players who bought something',
    technical: 'Payer conversion (PCR)',
    why: 'How many players think something in your store is worth Robux.',
  },
  {
    id: 'ARPPU',
    plain: 'Robux per paying player',
    technical: 'ARPPU (average revenue per paying user)',
    why: 'How much a buyer spends, so you know whether prices and bundles work.',
  },
  {
    id: 'ClientCrashRate15m',
    plain: 'Crashes',
    technical: 'Client crash rate (per 15 minutes)',
    why: 'Crashes end sessions and push players away before anything else counts.',
  },
];

export interface ScoreRow {
  metric: ScoreMetric;
  /** The game's number over the last 28 days, already formatted by the caller's unit. */
  value: number | null;
  unit: InsightMetricDto['unit'];
  verdict: Verdict;
  /** "Top 25% of similar games", or null without a comparison. */
  standing: string | null;
  /** One line in plain words: where it stands and what to do. */
  line: string;
  /** The line without the metric name and verdict words, for a row that shows those already. */
  detail: string;
  /** Share of similar games this one beats, 0-100, when Roblox gave a comparison. */
  beats: number | null;
  /** The middle of similar games, for "most games: x". */
  median: number | null;
}

const asFraction = (unit: InsightMetricDto['unit'], value: number) =>
  unit === 'share' && value > 1 ? value / 100 : value;

/**
 * The share of similar games this value beats (0-100), from whatever percentiles Roblox returned.
 * Percentile p normally means p% of games sit at or below its value; when Roblox instead orders
 * them so a higher percentile is always better (values fall as p rises), p is the share beaten.
 * Outside the known marks it clamps just past the nearest one, so it never claims more than Roblox
 * said.
 */
export function shareBeaten(
  own: number,
  percentiles: { percentile: string; value: number }[],
  better: 'higher' | 'lower',
): number | null {
  const marks = percentiles
    .map((p) => ({ p: Number(p.percentile), v: p.value }))
    .filter((m) => Number.isFinite(m.p) && m.p > 0 && m.p < 100 && Number.isFinite(m.v))
    .sort((a, b) => a.p - b.p);
  if (marks.length === 0) return null;
  const first = marks[0]!;
  const last = marks.at(-1)!;
  // With one mark there is no order to read; assume the usual one.
  const rising = marks.length === 1 || last.v >= first.v;
  // "Goodness" of each mark: the share of games it beats.
  const good = marks.map((m) => ({
    v: m.v,
    g: rising ? (better === 'higher' ? m.p : 100 - m.p) : m.p,
  }));
  // Sort by goodness so we walk from worst to best.
  good.sort((a, b) => a.g - b.g);
  const isBetter = (a: number, b: number) => (better === 'higher' ? a > b : a < b);
  const worst = good[0]!;
  const best = good.at(-1)!;
  if (!isBetter(own, worst.v) && own !== worst.v) return Math.max(0, worst.g - 1);
  if (isBetter(own, best.v) || own === best.v) return best.g;
  for (let i = 1; i < good.length; i++) {
    const lo = good[i - 1]!;
    const hi = good[i]!;
    if (isBetter(own, hi.v)) continue;
    const span = hi.v - lo.v;
    const t = span === 0 ? 1 : (own - lo.v) / span;
    return lo.g + Math.min(Math.max(t, 0), 1) * (hi.g - lo.g);
  }
  return best.g;
}

export function standingText(beats: number): string {
  if (beats >= 90) return 'Top 10% of similar games';
  if (beats >= 75) return 'Top 25% of similar games';
  if (beats >= 50) return 'Top half of similar games';
  if (beats >= 25) return 'Bottom half of similar games';
  return 'Bottom 25% of similar games';
}

export function verdictFor(beats: number): Verdict {
  if (beats >= 50) return 'good';
  if (beats >= 25) return 'watch';
  return 'fix';
}

interface ScoreInput {
  metrics: InsightMetricDto[];
  benchmarks: InsightBenchmarkDto[];
  /** Formats a value in the metric's unit, e.g. "18%". */
  format: (unit: InsightMetricDto['unit'], value: number) => string;
  /** The last day to read back from (YYYY-MM-DD); defaults to each metric's latest day. */
  end?: string;
}

/** Scorecard rows for one game, in SCORECARD order. Never invents a comparison. */
export function buildScorecard(input: ScoreInput): ScoreRow[] {
  return scoreRows(input).map((row) => ({
    ...row,
    detail: row.detail ?? row.line.replace(`${row.metric.plain}: `, ''),
  }));
}

type DraftRow = Omit<ScoreRow, 'detail'> & { detail?: string };

function scoreRows({ metrics, benchmarks, format, end }: ScoreInput): DraftRow[] {
  const byId = new Map(metrics.map((m) => [m.metric, m]));
  const dauPoints = byId.get('DailyActiveUsers')?.points ?? [];
  const dau = average(lastDays(dauPoints, SCORE_DAYS, end));
  const small = dau !== null && dau < SMALL_GAME_DAU;
  return SCORECARD.flatMap((metric): DraftRow[] => {
    if (metric.id === 'ARPPU') {
      const row = arppuRow(metric, byId, small, dau, format, end);
      return row ? [row] : [];
    }
    const m = byId.get(metric.id);
    if (!m) return [];
    const recent = lastDays(m.points, SCORE_DAYS, end);
    const value = average(recent);
    const bench = benchmarks.find((b) => b.metric === metric.id);
    const median = bench?.percentiles.find((p) => p.percentile === '50')?.value ?? null;
    const base = { metric, value, unit: m.unit, median };
    if (value === null || recent.length < MIN_DAYS) {
      return [
        {
          ...base,
          verdict: 'unknown',
          standing: null,
          beats: null,
          line: `${metric.plain}: fewer than ${MIN_DAYS} days from Roblox yet. Check back in a few days.`,
        },
      ];
    }
    const shown = format(m.unit, value);
    if (small) {
      return [
        {
          ...base,
          verdict: 'unknown',
          standing: null,
          beats: null,
          line: `${metric.plain}: ${shown}, from about ${Math.round(dau)} players a day. Too few players to compare yet; aim for ${SMALL_GAME_DAU}+ a day.`,
        },
      ];
    }
    if (!bench || bench.percentiles.length === 0) {
      return [
        {
          ...base,
          verdict: 'unknown',
          standing: null,
          beats: null,
          line: `${metric.plain}: ${shown}. Roblox has no comparison with similar games for this yet.`,
        },
      ];
    }
    const own = asFraction(m.unit, value);
    const marks = bench.percentiles.map((p) => ({ ...p, value: asFraction(m.unit, p.value) }));
    const beats = shareBeaten(own, marks, m.better);
    if (beats === null) {
      return [
        {
          ...base,
          verdict: 'unknown',
          standing: null,
          beats: null,
          line: `${metric.plain}: ${shown}. Roblox's comparison for this could not be read.`,
        },
      ];
    }
    const verdict = verdictFor(beats);
    const standing = standingText(beats);
    const most = median === null ? '' : ` (most similar games: ${format(m.unit, median)})`;
    const advice =
      verdict === 'good'
        ? 'Doing well.'
        : verdict === 'watch'
          ? 'Room to improve.'
          : 'Fix this first.';
    return [
      {
        ...base,
        verdict,
        standing,
        beats,
        line: `${metric.plain}: ${shown}${most}. ${standing}. ${advice}`,
        detail: `${shown}${most}`,
      },
    ];
  });
}

/** Robux per paying player for each day Roblox reported revenue, players and payer conversion. */
export function arppuDays(
  revenue: MetricPointDto[],
  cvr: Pick<InsightMetricDto, 'points' | 'unit'>,
  players: MetricPointDto[],
): { date: string; value: number }[] {
  const conversion = new Map(cvr.points.map((p) => [p.date, asFraction(cvr.unit, p.value)]));
  return revenuePerDailyUser(revenue, players).flatMap((p) => {
    const c = conversion.get(p.date);
    return c && c > 0 ? [{ date: p.date, value: p.value / c }] : [];
  });
}

/**
 * Robux per paying player: revenue ÷ (payer conversion × daily players), per day, averaged.
 * Derived from three Roblox metrics and with no Roblox benchmark, so it never gets a colour.
 */
function arppuRow(
  metric: ScoreMetric,
  byId: Map<string, InsightMetricDto>,
  small: boolean,
  dau: number | null,
  format: ScoreInput['format'],
  end: string | undefined,
): DraftRow | null {
  const revenue = byId.get('DailyRevenue');
  const cvr = byId.get('PayingUsersCVR');
  const players = byId.get('DailyActiveUsers');
  if (!revenue || !cvr || !players) return null;
  const daily = lastDays(arppuDays(revenue.points, cvr, players.points), SCORE_DAYS, end).map(
    (p) => p.value,
  );
  const value = daily.length ? daily.reduce((a, b) => a + b, 0) / daily.length : null;
  const base = {
    metric,
    value,
    unit: 'robux' as const,
    verdict: 'unknown' as const,
    standing: null,
    beats: null,
    median: null,
  };
  if (value === null || daily.length < MIN_DAYS) {
    return {
      ...base,
      line: `${metric.plain}: not enough paying days yet. It shows once players buy on ${MIN_DAYS}+ days.`,
    };
  }
  const shown = format('robux', value);
  return {
    ...base,
    line: small
      ? `${metric.plain}: ${shown}, from about ${Math.round(dau ?? 0)} players a day. Too few buyers to judge prices yet.`
      : `${metric.plain}: ${shown}. Roblox has no comparison for this; watch it after price changes.`,
  };
}

/** The scorecard's one-line summary: what to look at first. */
export function scorecardHeadline(rows: ScoreRow[]): { verdict: Verdict; text: string } {
  const fix = rows.filter((r) => r.verdict === 'fix');
  const watch = rows.filter((r) => r.verdict === 'watch');
  const good = rows.filter((r) => r.verdict === 'good');
  if (fix.length > 0) {
    return {
      verdict: 'fix',
      text: `Start with ${lower(fix[0]!.metric.plain)}: it trails most similar games.`,
    };
  }
  if (watch.length > 0) {
    return {
      verdict: 'watch',
      text: `Mostly fine. Most room to improve: ${lower(watch[0]!.metric.plain)}.`,
    };
  }
  if (good.length > 0) {
    return {
      verdict: 'good',
      text: 'Doing well against similar games on everything Roblox compares.',
    };
  }
  return {
    verdict: 'unknown',
    text: 'Not enough data to compare with similar games yet.',
  };
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
