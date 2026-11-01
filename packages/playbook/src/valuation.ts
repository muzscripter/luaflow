/**
 * A rough, explainable value range for a game from its own Robux revenue. Every number comes
 * from the inputs and the assumptions listed with it; nothing here is an appraisal.
 */

/** Standard DevEx rate in USD per earned Robux (create.roblox.com/docs, checked 2026-11-01). */
export const DEVEX_USD_PER_ROBUX = 0.0038;
export const DEVEX_RATE_CHECKED = '2026-11-01';

/** Days in each comparison window. */
export const VALUATION_WINDOW_DAYS = 28;
/** Fewer final days than this in the latest window and there is no estimate. */
export const VALUATION_MIN_DAYS = 21;
/** The observed monthly trend is capped to this either way before it is projected. */
export const TREND_CAP = 0.2;

export interface RevenueDay {
  /** UTC day, YYYY-MM-DD. */
  date: string;
  /** Robux that day. */
  value: number;
  /** Roblox's data-point status; Projected days are estimates and are left out. */
  status?: string | null;
}

export interface ValuationAssumptions {
  /** Share of the reported revenue you keep as earned Robux (1 = all of it). */
  earnedShare: number;
  /** USD per earned Robux at DevEx. */
  devexRate: number;
  /** Multiples of one year's projected DevEx value, low to high. */
  multiples: readonly [number, number];
}

export const DEFAULT_VALUATION: ValuationAssumptions = {
  earnedShare: 1,
  devexRate: DEVEX_USD_PER_ROBUX,
  multiples: [1, 3],
};

export interface Scenario {
  id: 'shrink' | 'flat' | 'trend' | 'grow';
  label: string;
  /** Change per month applied for 12 months, e.g. -0.05. */
  monthlyChange: number;
  /** Earned Robux over the next 12 months. */
  robux: number;
  /** The same at the DevEx rate, in USD. */
  usd: number;
}

export type Valuation =
  | { state: 'not_enough_data'; daysFound: number; daysNeeded: number }
  | {
      state: 'ready';
      /** Final days used from the latest window. */
      days: number;
      window: { from: string; to: string };
      /** Average earned Robux per day in the latest window. */
      robuxPerDay: number;
      /** Earned Robux in a 30-day month at that rate. */
      robuxPerMonth: number;
      /** The latest window against the one before, as a monthly change; null without history. */
      trend: number | null;
      scenarios: Scenario[];
      /** One year at the flat (or trend, when known) scenario, times the multiples, in USD. */
      range: { low: number; high: number; basis: Scenario['id'] };
      assumptions: ValuationAssumptions;
    };

const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
const dayString = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** Sum of 12 months starting at `month` with a compounding monthly change. */
function yearAhead(month: number, change: number): number {
  let total = 0;
  let current = month;
  for (let i = 0; i < 12; i++) {
    current *= 1 + change;
    total += current;
  }
  return total;
}

function windowAverage(byDay: Map<number, number>, lastDay: number): { avg: number; days: number } {
  let sum = 0;
  let days = 0;
  for (let d = lastDay - VALUATION_WINDOW_DAYS + 1; d <= lastDay; d++) {
    const value = byDay.get(d);
    if (value === undefined) continue;
    sum += value;
    days++;
  }
  return { avg: days === 0 ? 0 : sum / days, days };
}

/**
 * Values a game from its daily revenue: the latest 28 days set the monthly rate, the 28 before
 * set the trend, and four scenarios project a year. The range is the base year's DevEx value
 * times the chosen multiples.
 */
export function valueGame(
  revenue: readonly RevenueDay[],
  assumptions: ValuationAssumptions = DEFAULT_VALUATION,
): Valuation {
  const final = revenue.filter((day) => day.status !== 'Projected');
  const byDay = new Map(final.map((day) => [dayNumber(day.date), day.value]));
  const last = Math.max(...byDay.keys());
  if (!Number.isFinite(last)) {
    return { state: 'not_enough_data', daysFound: 0, daysNeeded: VALUATION_MIN_DAYS };
  }
  const latest = windowAverage(byDay, last);
  if (latest.days < VALUATION_MIN_DAYS) {
    return { state: 'not_enough_data', daysFound: latest.days, daysNeeded: VALUATION_MIN_DAYS };
  }
  const before = windowAverage(byDay, last - VALUATION_WINDOW_DAYS);
  const share = Math.min(Math.max(assumptions.earnedShare, 0), 1);
  const robuxPerDay = latest.avg * share;
  const robuxPerMonth = robuxPerDay * 30;
  // 28 days is close enough to a month that the window change is used as the monthly change.
  const trend =
    before.days >= VALUATION_MIN_DAYS && before.avg > 0
      ? Math.min(Math.max(latest.avg / before.avg - 1, -TREND_CAP), TREND_CAP)
      : null;
  const scenario = (id: Scenario['id'], label: string, monthlyChange: number): Scenario => {
    const robux = yearAhead(robuxPerMonth, monthlyChange);
    return { id, label, monthlyChange, robux, usd: robux * assumptions.devexRate };
  };
  const scenarios = [
    scenario('shrink', 'Shrinks 5% a month', -0.05),
    scenario('flat', 'Stays where it is', 0),
    ...(trend === null ? [] : [scenario('trend', 'Keeps its recent trend', trend)]),
    scenario('grow', 'Grows 5% a month', 0.05),
  ];
  const basis = trend === null ? 'flat' : 'trend';
  const base = scenarios.find((s) => s.id === basis)?.usd ?? 0;
  const [lowMultiple, highMultiple] = assumptions.multiples;
  return {
    state: 'ready',
    days: latest.days,
    window: { from: dayString(last - VALUATION_WINDOW_DAYS + 1), to: dayString(last) },
    robuxPerDay,
    robuxPerMonth,
    trend,
    scenarios,
    range: {
      low: base * Math.min(lowMultiple, highMultiple),
      high: base * Math.max(lowMultiple, highMultiple),
      basis,
    },
    assumptions,
  };
}
