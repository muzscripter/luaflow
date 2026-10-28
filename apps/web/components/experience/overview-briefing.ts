import type { AttentionItemDto, InsightMetricId, MetricPointDto } from '@luaflow/contracts';
import { rangeDays, type Range } from '../dash/range';

export interface BriefingMetric {
  metric: InsightMetricId;
  label: string;
  unit: 'share' | 'count' | 'minutes' | 'robux' | 'percent';
  better: 'higher' | 'lower';
  points: readonly MetricPointDto[];
}

export interface BriefingAction {
  id: string;
  label: string;
  href: string;
}

export interface OverviewBriefing {
  headline: string;
  explanation: string;
  actions: BriefingAction[];
  /** Metric to link in the briefing chart, when one drove the story. */
  chartMetric?: InsightMetricId;
}

const KIND_FOCUS: Record<AttentionItemDto['kind'], string> = {
  overdue_task: 'overdue work',
  blocked_task: 'a blocked task',
  release_at_risk: 'an update at risk',
  critical_finding: 'a critical code finding',
  unassigned_urgent: 'unassigned urgent work',
  event_soon: 'an upcoming LiveOps event',
  event_review: 'a LiveOps event that needs a review',
};

type PathHref = (path?: string) => string;

/**
 * Build a briefing from real attention + metric deltas only. Never invents competitor names or
 * fabricated percentages — if nothing material is known, returns a calm empty-ready briefing.
 */
export function buildOverviewBriefing({
  attention,
  metrics,
  range,
  compare,
  gameHref,
  orgHref,
  aiHref,
}: {
  attention: readonly AttentionItemDto[];
  metrics: readonly BriefingMetric[];
  range: Range;
  compare: boolean;
  gameHref: PathHref;
  orgHref: PathHref;
  aiHref: string;
}): OverviewBriefing {
  const critical = attention.filter((a) => a.level === 'critical');
  const top = critical[0] ?? attention[0];
  if (top) {
    return {
      headline: top.title,
      explanation: `${top.detail} Focus: ${KIND_FOCUS[top.kind]}.`,
      actions: [
        { id: 'attention', label: 'Open item', href: attentionHref(top, gameHref, orgHref) },
        { id: 'ask', label: 'Ask Brain', href: aiHref },
        { id: 'ops', label: 'Agents and approvals', href: orgHref('/operations') },
      ],
    };
  }

  if (compare) {
    const moved = metrics
      .map((m) => ({ m, change: windowChange(m.points, range, howFor(m.metric)) }))
      .filter((row) => row.change.delta !== null && Math.abs(row.change.delta) >= 0.05)
      .sort((a, b) => Math.abs(b.change.delta!) - Math.abs(a.change.delta!));
    const lead = moved[0];
    if (lead && lead.change.delta !== null && lead.change.value !== null) {
      const pct = Math.round(Math.abs(lead.change.delta) * 1000) / 10;
      const direction = lead.change.delta > 0 ? 'up' : 'down';
      return {
        headline: `${lead.m.label} is ${direction} ${pct}% vs the prior ${rangeDays(range)} days`,
        explanation: `Latest reading ${formatBriefMetric(lead.m.unit, lead.change.value)}. Other watched metrics stay within a smaller band, or lack a full compare window.`,
        chartMetric: lead.m.metric,
        actions: [
          { id: 'trend', label: 'See trend', href: `${gameHref()}?metric=${lead.m.metric}` },
          { id: 'ask', label: 'Ask Brain why', href: aiHref },
          { id: 'analytics', label: 'Open analytics', href: `${gameHref()}?tab=analytics` },
        ],
      };
    }
  }

  const withData = metrics.filter(
    (m) => windowChange(m.points, range, howFor(m.metric)).value !== null,
  );
  if (withData.length === 0) {
    return {
      headline: 'Waiting on Roblox analytics',
      explanation:
        'Once shipLua has daily readings for this game, this briefing will highlight what moved and what needs a person.',
      actions: [
        { id: 'integration', label: 'Check connection', href: gameHref('integration') },
        { id: 'ask', label: 'Ask Brain', href: aiHref },
      ],
    };
  }

  return {
    headline: 'No urgent attention items',
    explanation: `Watched metrics have readings for the last ${rangeDays(range)} days. Turn on compare to see period-over-period changes, or ask Brain to investigate a specific question.`,
    actions: [
      { id: 'ask', label: 'Ask Brain', href: aiHref },
      { id: 'health', label: 'Open Health', href: gameHref('health') },
      { id: 'ops', label: 'Schedule a watcher', href: orgHref('/operations') },
    ],
  };
}

function attentionHref(item: AttentionItemDto, gameHref: PathHref, orgHref: PathHref): string {
  switch (item.target.type) {
    case 'task':
      return orgHref(`/tasks?task=${item.target.number}`);
    case 'release':
      return orgHref(`/updates/${item.target.releaseId}`);
    case 'finding':
      return orgHref(`/experiences/${item.target.projectId}/reviews`);
    case 'event':
      return orgHref(`/liveops/${item.target.eventId}`);
  }
}

/** Heuristic: experiment copy or variant values look like icon/thumbnail media. */
export function isThumbnailExperiment(exp: {
  key: string;
  name: string;
  description: string | null;
  hypothesis: string | null;
  variants: readonly { value: unknown }[];
}): boolean {
  const hay = `${exp.key} ${exp.name} ${exp.description ?? ''} ${exp.hypothesis ?? ''}`.toLowerCase();
  if (/(thumb|icon|image|tile|artwork|cover|splash)/.test(hay)) return true;
  return exp.variants.some((v) => valueLooksLikeMedia(v.value));
}

function valueLooksLikeMedia(value: unknown): boolean {
  if (typeof value === 'string') {
    return /^https?:\/\//i.test(value) || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(value);
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const key of ['url', 'imageUrl', 'thumbnailUrl', 'iconUrl', 'src']) {
      if (typeof record[key] === 'string' && valueLooksLikeMedia(record[key])) return true;
    }
  }
  return false;
}

type How = 'sum' | 'average' | 'max';

function howFor(metric: InsightMetricId): How {
  if (metric === 'DailyRevenue') return 'sum';
  if (metric === 'PeakConcurrentPlayers') return 'max';
  return 'average';
}

function shiftDay(date: string, by: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

function lastDays(points: readonly MetricPointDto[], days: number): MetricPointDto[] {
  if (points.length === 0) return [];
  const last = points[points.length - 1]!.date;
  const from = shiftDay(last, -(days - 1));
  return points.filter((p) => p.date >= from && p.date <= last);
}

function priorDays(points: readonly MetricPointDto[], days: number): MetricPointDto[] {
  if (points.length === 0) return [];
  const last = points[points.length - 1]!.date;
  return lastDays(points, days).length
    ? points.filter((p) => {
        const end = shiftDay(last, -days);
        const from = shiftDay(end, -(days - 1));
        return p.date >= from && p.date <= end;
      })
    : [];
}

function pick(points: MetricPointDto[], how: How): number | null {
  if (points.length === 0) return null;
  if (how === 'sum') return points.reduce((s, p) => s + p.value, 0);
  if (how === 'max') return Math.max(...points.map((p) => p.value));
  return points.reduce((s, p) => s + p.value, 0) / points.length;
}

function windowChange(
  points: readonly MetricPointDto[],
  range: Range,
  how: How,
): { value: number | null; delta: number | null } {
  const days = rangeDays(range);
  const now = lastDays(points, days);
  const before = priorDays(points, days);
  const value = pick(now, how);
  const previous = before.length >= Math.ceil(days * 0.8) ? pick(before, how) : null;
  const delta =
    value !== null && previous !== null && previous !== 0 ? (value - previous) / previous : null;
  return { value, delta };
}

function formatBriefMetric(
  unit: BriefingMetric['unit'],
  value: number,
): string {
  switch (unit) {
    case 'share':
      return `${(value * 100).toFixed(1)}%`;
    case 'percent':
      return `${value.toFixed(2)}%`;
    case 'minutes':
      return `${value.toFixed(1)} min`;
    case 'robux':
      return `R$${Math.round(value).toLocaleString('en')}`;
    case 'count':
      return Math.round(value).toLocaleString('en');
  }
}
