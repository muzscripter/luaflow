import { MetricIdSchema } from '@luaflow/contracts';
import { withTenant, type DatabaseClient } from '@luaflow/db';
import { metricDefinition } from '../metrics.js';
import { DECLINE_METRICS, anomalyImpact } from './anomaly-math.js';
import { DAY_MS, dayString } from './time.js';

/** Open anomalies from this many recent days become alerts. */
const ALERT_DAYS = 7;
/** A release shipped up to this many days before the unusual day is mentioned next to it. */
const RELEASE_LOOKBACK_DAYS = 3;
const MAX_ALERTS = 20;

export interface AlertAnomaly {
  projectId: string;
  metric: string;
  day: string;
  value: number;
  expected: number;
  direction: 'up' | 'down';
  detectedAt: Date;
}

export interface AlertRelease {
  projectId: string | null;
  name: string;
  releasedAt: Date;
}

/** One alert per game and day: every unusual number that day, with what happened around it. */
export interface GameAlert {
  projectId: string;
  projectName: string;
  day: string;
  /** Any of the numbers moved the wrong way. */
  bad: boolean;
  title: string;
  preview: string;
  body: string[];
  question: string;
  createdAt: Date;
}

function format(unit: string, value: number): string {
  switch (unit) {
    case 'share':
      return `${(value * 100).toFixed(1)}%`;
    case 'percent':
      return `${value.toFixed(2)}%`;
    case 'robux':
      return `R$ ${Math.round(value).toLocaleString('en-US')}`;
    case 'seconds':
      return value >= 120 ? `${(value / 60).toFixed(1)} min` : `${Math.round(value)} s`;
    default:
      return Math.round(value).toLocaleString('en-US');
  }
}

function describe(anomaly: AlertAnomaly) {
  const parsed = MetricIdSchema.safeParse(anomaly.metric);
  const definition = parsed.success ? metricDefinition(parsed.data) : null;
  const label = definition?.label ?? anomaly.metric;
  const unit = definition?.unit ?? 'count';
  const impact = anomalyImpact(definition?.better ?? 'neutral', anomaly.direction);
  if (DECLINE_METRICS.has(anomaly.metric)) {
    const drop =
      anomaly.expected !== 0 ? Math.round((1 - anomaly.value / anomaly.expected) * 100) : 0;
    return {
      impact,
      decline: true,
      short: `${label} fell for a week`,
      line: `${label} averaged ${format(unit, anomaly.value)} over the last 7 days, down ${drop}% from ${format(
        unit,
        anomaly.expected,
      )} the 7 days before.`,
    };
  }
  const verb = anomaly.direction === 'up' ? 'jumped' : 'dropped';
  const change =
    anomaly.expected !== 0
      ? ` (${Math.round(Math.abs(anomaly.value / anomaly.expected - 1) * 100)}% ${
          anomaly.direction === 'up' ? 'above' : 'below'
        } usual)`
      : '';
  return {
    impact,
    decline: false,
    short: `${label} ${verb}`,
    line: `${label} ${verb} to ${format(unit, anomaly.value)}, against about ${format(
      unit,
      anomaly.expected,
    )} on a normal day${change}.`,
  };
}

const longDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

/**
 * Turns open anomalies into inbox alerts, grouped per game and day, and says which release
 * shipped just before. A release next to a change is timing, never proof of cause.
 */
export function buildAlerts(
  anomalies: AlertAnomaly[],
  releases: AlertRelease[],
  projects: ReadonlyMap<string, string>,
): GameAlert[] {
  const groups = new Map<string, AlertAnomaly[]>();
  for (const anomaly of anomalies) {
    if (!projects.has(anomaly.projectId)) continue;
    const key = `${anomaly.projectId}:${anomaly.day}`;
    groups.set(key, [...(groups.get(key) ?? []), anomaly]);
  }
  const alerts: GameAlert[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    if (!first) continue;
    const described = group.map(describe);
    // Bad news first (a week-long decline ahead of a single unusual day), then the rest.
    const rank = (d: (typeof described)[number]) =>
      Number(d.impact === 'bad') * 2 + Number(d.decline);
    const order = described.map((d, i) => ({ d, i })).sort((a, b) => rank(b.d) - rank(a.d));
    const projectName = projects.get(first.projectId) ?? 'your game';
    const lead = order[0]?.d;
    if (!lead) continue;
    const dayStart = new Date(`${first.day}T00:00:00Z`).getTime();
    const nearby = releases
      .filter(
        (release) =>
          release.projectId === first.projectId &&
          release.releasedAt.getTime() >= dayStart - RELEASE_LOOKBACK_DAYS * DAY_MS &&
          release.releasedAt.getTime() < dayStart + DAY_MS,
      )
      .sort((a, b) => b.releasedAt.getTime() - a.releasedAt.getTime());
    const body = order.map(({ d }) => d.line);
    const release = nearby[0];
    if (release) {
      body.push(
        `Release “${release.name}” shipped on ${longDay(dayString(release.releasedAt))}. That is timing, not proof it caused this; ask the AI to compare before and after.`,
      );
    } else {
      body.push(
        'No release was logged in the three days before. Check for a Roblox outage, a creator video, a sale or event ending, or a change made without a release.',
      );
    }
    const others = group.length > 1 ? ` and ${group.length - 1} more` : '';
    alerts.push({
      projectId: first.projectId,
      projectName,
      day: first.day,
      bad: described.some((d) => d.impact === 'bad'),
      title: `${lead.short} in ${projectName}${others}`,
      preview: `${longDay(first.day)}: ${lead.line}`,
      body,
      question: [
        `On ${first.day} in this game: ${body.slice(0, -1).join(' ')}`,
        release ? `Release “${release.name}” shipped ${dayString(release.releasedAt)}.` : '',
        'What most likely caused this, and what should we check or do first? Compare with the days before, look at crashes, player feedback and releases, and say how sure you are.',
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 1000),
      createdAt: group.reduce(
        (latest, a) => (a.detectedAt > latest ? a.detectedAt : latest),
        first.detectedAt,
      ),
    });
  }
  return alerts
    .sort((a, b) => b.day.localeCompare(a.day) || Number(b.bad) - Number(a.bad))
    .slice(0, MAX_ALERTS);
}

/**
 * Reads one studio's open anomalies from the last week and builds alerts. `games` limits it
 * to the games a member can see (null is every game).
 */
export class GameAlertsService {
  private readonly clock: () => Date;

  constructor(
    private readonly db: DatabaseClient,
    options: { clock?: () => Date } = {},
  ) {
    this.clock = options.clock ?? (() => new Date());
  }

  async forStudio(orgId: string, games: ReadonlySet<string> | null): Promise<GameAlert[]> {
    const now = this.clock();
    const since = new Date(`${dayString(new Date(now.getTime() - ALERT_DAYS * DAY_MS))}T00:00:00Z`);
    const gameWhere = games === null ? {} : { projectId: { in: [...games] } };
    return withTenant(this.db, orgId, async (tx) => {
      const rows = await tx.analyticsAnomaly.findMany({
        where: { orgId, status: 'OPEN', day: { gte: since }, ...gameWhere },
        orderBy: { day: 'desc' },
        take: 100,
      });
      if (rows.length === 0) return [];
      const projectIds = [...new Set(rows.map((row) => row.projectId))];
      const projects = await tx.project.findMany({
        where: { orgId, id: { in: projectIds }, deletedAt: null },
        select: { id: true, name: true },
      });
      const releases = await tx.release.findMany({
        where: {
          orgId,
          projectId: { in: projectIds },
          releasedAt: { gte: new Date(since.getTime() - RELEASE_LOOKBACK_DAYS * DAY_MS) },
        },
        select: { projectId: true, name: true, releasedAt: true },
      });
      return buildAlerts(
        rows.map((row) => ({
          projectId: row.projectId,
          metric: row.metric,
          day: dayString(row.day),
          value: row.value,
          expected: row.expected,
          direction: row.direction === 'down' ? 'down' : 'up',
          detectedAt: row.detectedAt,
        })),
        releases.flatMap((r) =>
          r.releasedAt ? [{ projectId: r.projectId, name: r.name, releasedAt: r.releasedAt }] : [],
        ),
        new Map(projects.map((p) => [p.id, p.name])),
      );
    });
  }
}
