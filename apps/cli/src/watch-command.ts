import { emitKeypressEvents } from 'node:readline';
import {
  formatMove,
  formatValue,
  gameMetrics,
  listGames,
  type Game,
  type GameMetrics,
  type MetricRow,
} from './game-data.js';
import type { Remote } from './remote.js';
import { clip, type Paint } from './tui.js';
import { playingEach } from './watch.js';

/**
 * `shiplua watch`: a live view of the studio's games in the terminal. Players right now (Roblox's
 * public games endpoint) refresh every 30 seconds; the daily Roblox numbers shipLua stored refresh
 * every 10 minutes, since they only change once a day. q or Ctrl+C leaves. Reads only.
 */

export const PLAYING_EVERY_MS = 30_000;
export const METRICS_EVERY_MS = 10 * 60_000;
const MAX_GAMES = 8;
const COLUMNS = [
  'DailyActiveUsers',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'ClientCrashRate15m',
  'DailyRevenue',
];
const HEADS: Record<string, string> = {
  DailyActiveUsers: 'DAU',
  ForwardD1Retention: 'D1',
  ForwardD7Retention: 'D7',
  ClientCrashRate15m: 'Crashes',
  DailyRevenue: 'Revenue/day',
};

export interface WatchState {
  games: Game[];
  metrics: Map<string, GameMetrics>;
  playing: Map<string, number> | null;
  /** Players a refresh ago, for the ▲/▼ next to the count. */
  before: Map<string, number> | null;
  readAt: Date | null;
  error: string | null;
}

const cell = (row: MetricRow | undefined, paint: Paint) => {
  if (!row || row.recent === null) return { text: '–', shown: '–' };
  const value = formatValue(row.unit, row.recent);
  const move = formatMove(row);
  const text = move ? `${value} ${move}` : value;
  const painted =
    row.trend === 'better'
      ? paint.ok(move)
      : row.trend === 'worse'
        ? paint.danger(move)
        : paint.dim(move);
  return { text, shown: move ? `${value} ${painted}` : value };
};

const pad = (shown: string, text: string, width: number) =>
  shown + ' '.repeat(Math.max(0, width - text.length));

/** The whole screen for one moment, as lines (pure, so tests can read it). */
export function watchLines(
  state: WatchState,
  paint: Paint,
  width: number,
  now = new Date(),
): string[] {
  const out = [
    `${paint.accent('●')} ${paint.strong('shipLua watch')} ${paint.dim(`· ${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' })} · players every 30 s, daily numbers every 10 min · q quits`)}`,
    '',
  ];
  if (state.error) out.push(`  ${paint.danger('✗')} ${state.error}`, '');
  if (state.games.length === 0) {
    out.push(
      paint.dim(
        state.readAt
          ? '  No games in this studio yet. Add one in shipLua first.'
          : '  Reading your games…',
      ),
    );
    return out.map((line) => clip(line, width));
  }
  const nameWidth = Math.min(28, Math.max(4, ...state.games.map((game) => game.name.length)));
  const col = 18;
  // Narrow windows drop columns from the right instead of cutting them off.
  const fits = Math.max(1, Math.floor((width - nameWidth - 16) / col));
  const columns = COLUMNS.slice(0, fits);
  out.push(
    paint.dim(
      `  ${'Game'.padEnd(nameWidth)}  ${'Playing'.padEnd(12)}${columns.map((id) => (HEADS[id] ?? id).padEnd(col)).join('')}`,
    ),
  );
  for (const game of state.games.slice(0, MAX_GAMES)) {
    const now = game.universeId ? state.playing?.get(game.universeId) : undefined;
    const was = game.universeId ? state.before?.get(game.universeId) : undefined;
    const arrow =
      now === undefined || was === undefined || now === was
        ? ''
        : now > was
          ? paint.ok(' ▲')
          : paint.danger(' ▼');
    const playingText = now === undefined ? '–' : now.toLocaleString('en');
    const data = state.metrics.get(game.id);
    const cells = columns.map((id) =>
      cell(
        data?.rows.find((row) => row.metric === id),
        paint,
      ),
    );
    out.push(
      `  ${paint.strong(game.name.slice(0, nameWidth).padEnd(nameWidth))}  ${pad(`${playingText}${arrow}`, `${playingText}${arrow ? ' ▲' : ''}`, 12)}${cells.map((c) => pad(c.shown, c.text, col)).join('')}${data?.isDemo ? paint.warn(' demo') : ''}`,
    );
  }
  if (state.games.length > MAX_GAMES)
    out.push(paint.dim(`  … ${state.games.length - MAX_GAMES} more games`));
  out.push(
    '',
    paint.dim(
      '  Changes are the last 7 days against the 7 before. /compare in shiplua chat shows every number.',
    ),
  );
  return out.map((line) => clip(line, width));
}

export async function watchCommand(
  remote: Remote,
  paint: Paint,
  out: NodeJS.WriteStream = process.stdout,
  input: NodeJS.ReadStream = process.stdin,
): Promise<number> {
  const state: WatchState = {
    games: [],
    metrics: new Map(),
    playing: null,
    before: null,
    readAt: null,
    error: null,
  };
  const draw = () => {
    const width = Math.max(40, (out.columns || 100) - 1);
    out.write(`\x1b[H\x1b[2J${watchLines(state, paint, width).join('\n')}\n`);
  };
  const readPlaying = async () => {
    const ids = state.games.flatMap((game) => (game.universeId ? [game.universeId] : []));
    const fresh = await playingEach(ids);
    if (fresh) {
      state.before = state.playing;
      state.playing = fresh;
    }
  };
  const readMetrics = async () => {
    try {
      state.games = await listGames(remote);
      state.error = null;
    } catch (error) {
      state.error = error instanceof Error ? error.message : String(error);
      return;
    }
    for (const game of state.games.slice(0, MAX_GAMES)) {
      try {
        state.metrics.set(game.id, await gameMetrics(remote, game));
      } catch {
        // No analytics for this game yet: its row shows dashes.
      }
    }
    state.readAt = new Date();
  };

  // The alternate screen, so the person's scrollback is untouched when they leave.
  out.write('\x1b[?1049h\x1b[?25l');
  const timers: NodeJS.Timeout[] = [];
  let finish: (code: number) => void = () => undefined;
  const done = new Promise<number>((resolve) => {
    finish = resolve;
  });
  const onKey = (_text: string, key: { name?: string; ctrl?: boolean } | undefined) => {
    if (key?.name === 'q' || key?.name === 'escape' || (key?.ctrl && key.name === 'c')) finish(0);
  };
  if (input.isTTY) {
    emitKeypressEvents(input);
    input.setRawMode(true);
    input.on('keypress', onKey);
    input.resume();
  }
  const onResize = () => draw();
  out.on('resize', onResize);
  process.once('SIGINT', () => finish(0));
  try {
    draw();
    await readMetrics();
    await readPlaying();
    draw();
    timers.push(setInterval(draw, 1_000));
    timers.push(setInterval(() => void readPlaying(), PLAYING_EVERY_MS));
    timers.push(setInterval(() => void readMetrics(), METRICS_EVERY_MS));
    return await done;
  } finally {
    for (const timer of timers) clearInterval(timer);
    out.off('resize', onResize);
    if (input.isTTY) {
      input.off('keypress', onKey);
      input.setRawMode(false);
      input.pause();
    }
    out.write('\x1b[?25h\x1b[?1049l');
  }
}
