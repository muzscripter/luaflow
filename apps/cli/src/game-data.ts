import type { Remote } from './remote.js';
import type { Paint } from './tui.js';

/**
 * The member's game numbers in the terminal, straight from the shipLua MCP tools (no model, no
 * credits): the health line when chat starts, /compare (this week against last week, or the
 * week around a release when one shipped lately), and `shiplua watch`. Every number is what
 * Roblox reported and shipLua stored; a move next to a release is timing, not a cause.
 */

export interface Game {
  id: string;
  name: string;
  universeId: string | null;
}

export interface MetricRow {
  metric: string;
  label: string;
  unit: 'share' | 'count' | 'minutes' | 'robux' | 'percent';
  better: 'higher' | 'lower';
  recent: number | null;
  prior: number | null;
  change: number | null;
  trend: 'better' | 'worse' | 'steady' | 'unknown';
  provisional: boolean;
}

export interface GameMetrics {
  game: Game;
  isDemo: boolean;
  rows: MetricRow[];
}

const asString = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : null;
const asNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The games in this sign-in's studio. */
export async function listGames(remote: Pick<Remote, 'callTool'>): Promise<Game[]> {
  const studio = await remote.callTool('get_studio', {});
  const games = Array.isArray(studio.experiences) ? (studio.experiences as unknown[]) : [];
  return games.flatMap((item) => {
    const game = item as { id?: unknown; name?: unknown; robloxUniverseId?: unknown } | null;
    const id = asString(game?.id);
    if (!id) return [];
    return [
      {
        id,
        name: asString(game?.name) ?? 'Untitled game',
        universeId: asString(game?.robloxUniverseId),
      },
    ];
  });
}

/** The game picked with /games, else the studio's first. */
export function pickGame(games: Game[], projectId: string | null | undefined): Game | null {
  return games.find((game) => game.id === projectId) ?? games[0] ?? null;
}

export function metricRows(result: Record<string, unknown>): MetricRow[] {
  const metrics = Array.isArray(result.metrics) ? (result.metrics as unknown[]) : [];
  return metrics.flatMap((item) => {
    const row = item as Record<string, unknown> | null;
    if (!row) return [];
    const ref = asString(row.ref) ?? '';
    const unit = row.unit;
    if (
      unit !== 'share' &&
      unit !== 'count' &&
      unit !== 'minutes' &&
      unit !== 'robux' &&
      unit !== 'percent'
    )
      return [];
    const trend = row.trend;
    return [
      {
        metric: ref.split(':').at(-1) ?? '',
        label: asString(row.label) ?? ref,
        unit,
        better: row.better === 'lower' ? 'lower' : 'higher',
        recent: asNumber(row.last7DayAverage),
        prior: asNumber(row.previous7DayAverage),
        change: asNumber(row.change),
        trend: trend === 'better' || trend === 'worse' || trend === 'steady' ? trend : 'unknown',
        provisional: row.provisional === true,
      },
    ];
  });
}

export async function gameMetrics(
  remote: Pick<Remote, 'callTool'>,
  game: Game,
): Promise<GameMetrics> {
  const result = await remote.callTool('get_game_metrics', { projectId: game.id });
  return { game, isDemo: result.isDemoData === true, rows: metricRows(result) };
}

/** Retention can arrive as 0.23 or 23; both mean 23%. */
const fraction = (value: number) => (value > 1 ? value / 100 : value);

export function formatValue(unit: MetricRow['unit'], value: number | null): string {
  if (value === null) return '–';
  switch (unit) {
    case 'share':
      return `${(fraction(value) * 100).toFixed(1)}%`;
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

/** "+8%" for counts, "−2.1 pts" for retention and other rates. */
export function formatMove(row: Pick<MetricRow, 'unit' | 'recent' | 'prior' | 'change'>): string {
  if (row.recent === null || row.prior === null) return '';
  const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±');
  if (row.unit === 'share' || row.unit === 'percent') {
    const scale = row.unit === 'share' ? 100 : 1;
    const before = row.unit === 'share' ? fraction(row.prior) : row.prior;
    const after = row.unit === 'share' ? fraction(row.recent) : row.recent;
    const points = (after - before) * scale;
    // Crash rates are small (0.40%): they need the second decimal to show a move.
    const digits = row.unit === 'percent' ? 2 : 1;
    const shown = Math.abs(points).toFixed(digits);
    return Number(shown) === 0 ? '±0 pts' : `${sign(points)}${shown} pts`;
  }
  if (row.change === null) return '';
  const pct = Math.round(row.change * 100);
  return pct === 0 ? '±0%' : `${sign(pct)}${Math.abs(pct)}%`;
}

const paintMove = (row: MetricRow, text: string, paint: Paint) =>
  row.trend === 'better'
    ? paint.ok(text)
    : row.trend === 'worse'
      ? paint.danger(text)
      : paint.dim(text);

const HEALTH_METRICS = ['DailyActiveUsers', 'ForwardD1Retention', 'ClientCrashRate15m'];
const SHORT: Record<string, string> = {
  DailyActiveUsers: 'DAU',
  ForwardD1Retention: 'D1',
  ForwardD7Retention: 'D7',
  ClientCrashRate15m: 'crashes',
  DailyRevenue: 'revenue',
  PeakConcurrentPlayers: 'peak',
};

/** One line under the banner: the game, three numbers against last week, who is playing now. */
export function healthLine(data: GameMetrics, playing: number | null, paint: Paint): string {
  const parts = HEALTH_METRICS.flatMap((id) => {
    const row = data.rows.find((r) => r.metric === id);
    if (!row || row.recent === null) return [];
    const move = formatMove(row);
    return [
      `${SHORT[id] ?? row.label} ${formatValue(row.unit, row.recent)}${move ? ` ${paintMove(row, `(${move})`, paint)}` : ''}`,
    ];
  });
  const head = `${paint.accent('●')} ${paint.strong(data.game.name)}`;
  if (parts.length === 0) {
    return `${head} ${paint.dim('· no Roblox numbers yet · connect analytics in the dashboard')}`;
  }
  return [
    head,
    ...parts,
    ...(playing !== null ? [`${playing.toLocaleString('en')} playing now`] : []),
    ...(data.isDemo ? [paint.warn('demo data')] : []),
  ].join(paint.dim(' · '));
}

export interface ReleaseRef {
  id: string;
  name: string;
  releasedAt: string;
  projectId: string | null;
}

/** The newest shipped release of this game with 3 to 30 days of numbers after it. */
export function recentRelease(
  result: Record<string, unknown>,
  gameId: string,
  now = Date.now(),
): ReleaseRef | null {
  const items = Array.isArray(result.items) ? (result.items as unknown[]) : [];
  const day = 24 * 60 * 60 * 1000;
  const shipped = items.flatMap((item) => {
    const release = item as Record<string, unknown> | null;
    const id = asString(release?.id);
    const releasedAt = asString(release?.releasedAt);
    if (!id || !releasedAt) return [];
    const projectId = asString(release?.projectId);
    if (projectId && projectId !== gameId) return [];
    const age = now - Date.parse(releasedAt);
    if (!(age >= 3 * day && age <= 30 * day)) return [];
    return [{ id, name: asString(release?.name) ?? 'Update', releasedAt, projectId }];
  });
  shipped.sort((a, b) => Date.parse(b.releasedAt) - Date.parse(a.releasedAt));
  return shipped[0] ?? null;
}

/** The /compare table: one row per metric, last 7 days against the 7 before. */
export function compareLines(data: GameMetrics, paint: Paint, width = 80): string[] {
  const rows = data.rows.filter((row) => row.recent !== null || row.prior !== null);
  if (rows.length === 0) {
    return [
      `${paint.accent('●')} ${data.game.name}: no Roblox numbers yet. Connect analytics in the dashboard, then they come in daily.`,
    ];
  }
  const labelWidth = Math.min(24, Math.max(...rows.map((row) => row.label.length)));
  const out = [
    `${paint.accent('●')} ${paint.strong(data.game.name)} ${paint.dim('· last 7 days against the 7 before')}${data.isDemo ? ` ${paint.warn('· demo data')}` : ''}`,
    paint.dim(
      `  ${''.padEnd(labelWidth)}  ${'Before'.padStart(10)}  ${'Now'.padStart(10)}  Change`,
    ),
  ];
  for (const row of rows) {
    const move = formatMove(row);
    const line = `  ${row.label.slice(0, labelWidth).padEnd(labelWidth)}  ${formatValue(row.unit, row.prior).padStart(10)}  ${formatValue(row.unit, row.recent).padStart(10)}  ${move ? paintMove(row, move, paint) : ''}${row.provisional ? paint.dim(' (may change)') : ''}`;
    out.push(width < 60 ? line.replace(/ {2,}/g, '  ') : line);
  }
  return out;
}

export function impactLines(result: Record<string, unknown>, paint: Paint): string[] {
  const release = result.release as { name?: unknown } | undefined;
  const name = asString(release?.name) ?? 'the update';
  if (typeof result.unavailable === 'string' && result.unavailable) {
    return [paint.dim(`  ${name}: ${result.unavailable}`)];
  }
  const rows = Array.isArray(result.rows) ? (result.rows as Record<string, unknown>[]) : [];
  const moved = rows.filter((row) => row.verdict === 'better' || row.verdict === 'worse');
  return [
    `${paint.accent('●')} ${paint.strong(`Around ${name}`)} ${paint.dim('· 7 days before against 7 after · timing, not a cause')}`,
    ...(moved.length === 0
      ? [paint.dim('  Nothing moved past the steady threshold.')]
      : moved.map((row) => {
          const text = asString(row.statement) ?? '';
          return `  ${row.verdict === 'better' ? paint.ok('▲') : paint.danger('▼')} ${text}`;
        })),
  ];
}

/** Rejects when `promise` takes longer than `ms`, so a slow call never holds up the start. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** What create_agent answered: added, already there, or why not (no free slot, no rights). */
export function agentResultLines(
  result: Record<string, unknown>,
  roleName: string,
  site: string,
  paint: Paint,
): string[] {
  const name = asString(result.name) ?? roleName;
  if (typeof result.reason === 'string') {
    return [`${paint.warn('●')} ${roleName} was not added: ${result.reason}`];
  }
  if (result.created !== true) {
    return [
      `${paint.accent('●')} ${asString(result.note) ?? `${name} already works on this game.`}`,
    ];
  }
  const cap = asNumber(result.dailyCreditCap);
  return [
    `${paint.ok('✓')} Added ${paint.strong(name)}. It starts on its own schedule${cap !== null ? `, at most ${cap} credits a day` : ''}, and only reads.`,
    paint.dim(
      `  Its notes land on the game board: ${site}/app (Agents). Changes it wants are drafts you approve.`,
    ),
  ];
}
