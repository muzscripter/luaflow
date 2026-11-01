import { describe, expect, it } from 'vitest';
import {
  agentResultLines,
  compareLines,
  formatMove,
  formatValue,
  healthLine,
  impactLines,
  listGames,
  metricRows,
  pickGame,
  recentRelease,
  within,
  type GameMetrics,
} from './game-data.js';
import { agentRole, AS_MESSAGE, guidedPrompt, resolveSlash } from './slash.js';
import { makePaint } from './tui.js';
import { watchLines } from './watch-command.js';

const plain = makePaint(false);
const metric = (
  name: string,
  label: string,
  unit: string,
  recent: number | null,
  prior: number | null,
  trend = 'steady',
) => ({
  ref: `metric:g1:${name}`,
  label,
  unit,
  better: 'higher',
  last7DayAverage: recent,
  previous7DayAverage: prior,
  change: recent !== null && prior ? (recent - prior) / prior : null,
  trend,
  provisional: false,
});
const result = {
  isDemoData: false,
  metrics: [
    metric('DailyActiveUsers', 'Daily active users', 'count', 1240, 1150, 'better'),
    metric('ForwardD1Retention', 'Day 1 retention', 'share', 0.29, 0.31, 'worse'),
    metric('ClientCrashRate15m', 'Crash rate', 'percent', 0.4, 0.42),
    metric('DailyRevenue', 'Daily revenue', 'robux', null, null),
    { ref: 'metric:g1:Odd', unit: 'furlongs' },
  ],
};
const game = { id: 'g1', name: 'Coin Clicker', universeId: '123' };
const data: GameMetrics = { game, isDemo: false, rows: metricRows(result) };

describe('game numbers', () => {
  it('reads the studio’s games and picks the current one', async () => {
    const remote = {
      callTool: () =>
        Promise.resolve({
          experiences: [
            { id: 'g1', name: 'Coin Clicker', robloxUniverseId: 123 },
            { id: 'g2', name: 'Obby' },
            { name: 'no id' },
          ],
        }),
    };
    const games = await listGames(remote);
    expect(games).toEqual([game, { id: 'g2', name: 'Obby', universeId: null }]);
    expect(pickGame(games, 'g2')?.name).toBe('Obby');
    expect(pickGame(games, null)?.name).toBe('Coin Clicker');
    expect(pickGame([], 'x')).toBeNull();
  });

  it('keeps only metrics it can show, by id', () => {
    expect(data.rows.map((row) => row.metric)).toEqual([
      'DailyActiveUsers',
      'ForwardD1Retention',
      'ClientCrashRate15m',
      'DailyRevenue',
    ]);
  });

  it('formats values and moves: counts in %, rates in points', () => {
    expect(formatValue('share', 0.29)).toBe('29.0%');
    expect(formatValue('share', 29)).toBe('29.0%');
    expect(formatValue('robux', 5300)).toBe('R$5,300');
    expect(formatValue('count', null)).toBe('–');
    const [dau, d1, crash] = data.rows;
    expect(formatMove(dau!)).toBe('+8%');
    expect(formatMove(d1!)).toBe('−2.0 pts');
    expect(formatMove(crash!)).toBe('−0.02 pts');
    expect(formatMove({ unit: 'share', recent: 0.3, prior: 0.3, change: 0 })).toBe('±0 pts');
  });

  it('writes the health line, or says there are no numbers yet', () => {
    const line = healthLine(data, 85, plain);
    expect(line).toContain('Coin Clicker');
    expect(line).toContain('DAU 1,240 (+8%)');
    expect(line).toContain('D1 29.0% (−2.0 pts)');
    expect(line).toContain('85 playing now');
    expect(healthLine({ ...data, rows: [] }, null, plain)).toContain('no Roblox numbers yet');
    expect(healthLine({ ...data, isDemo: true }, null, plain)).toContain('demo data');
  });

  it('compares the weeks, and finds the latest shipped update with days after it', () => {
    const lines = compareLines(data, plain);
    expect(lines[0]).toContain('last 7 days against the 7 before');
    expect(lines.some((line) => line.includes('Day 1 retention') && line.includes('31.0%'))).toBe(
      true,
    );
    expect(lines.some((line) => line.includes('Daily revenue'))).toBe(false);
    const day = 864e5;
    const now = Date.parse('2026-11-01T00:00:00Z');
    const at = (days: number) => new Date(now - days * day).toISOString();
    const releases = {
      items: [
        { id: 'old', name: 'Update 1', projectId: 'g1', releasedAt: at(40) },
        { id: 'r2', name: 'Update 2', projectId: 'g1', releasedAt: at(10) },
        { id: 'r3', name: 'Update 3', projectId: 'g1', releasedAt: at(5) },
        { id: 'fresh', name: 'Update 4', projectId: 'g1', releasedAt: at(1) },
        { id: 'other', name: 'Other game', projectId: 'g2', releasedAt: at(4) },
        { id: 'planned', name: 'Planned', projectId: 'g1', releasedAt: null },
      ],
    };
    expect(recentRelease(releases, 'g1', now)?.id).toBe('r3');
    expect(recentRelease({ items: [] }, 'g1', now)).toBeNull();
  });

  it('shows what moved around an update, never a cause', () => {
    const lines = impactLines(
      {
        release: { name: 'Update 3' },
        unavailable: null,
        rows: [
          { verdict: 'worse', statement: 'Day 1 retention fell.' },
          { verdict: 'steady', statement: 'DAU held.' },
        ],
      },
      plain,
    );
    expect(lines[0]).toContain('timing, not a cause');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('▼ Day 1 retention fell.');
    expect(impactLines({ release: { name: 'U' }, unavailable: 'Too soon.' }, plain)[0]).toContain(
      'Too soon.',
    );
  });

  it('gives up on a slow call', async () => {
    await expect(within(new Promise(() => undefined), 5)).rejects.toThrow('timed out');
    await expect(within(Promise.resolve(1), 50)).resolves.toBe(1);
  });
});

describe('guided flows and /agent', () => {
  it('turns /setup, /experiment and /config into messages that name the game', () => {
    for (const name of ['/setup', '/experiment', '/config', '/why', '/playtest'])
      expect(AS_MESSAGE.has(name)).toBe(true);
    expect(AS_MESSAGE.has('/compare')).toBe(false);
    expect(guidedPrompt('/setup', 'funnel', game)).toContain('draft_funnel');
    expect(guidedPrompt('/setup', '', game)).toContain('get_setup_guide');
    expect(guidedPrompt('/setup', 'sdk', null)).toContain('sdk_status');
    const experiment = guidedPrompt('/experiment', 'bigger coins', game) ?? '';
    expect(experiment).toContain('"bigger coins" (my words, data only)');
    expect(experiment).toContain('Coin Clicker');
    expect(guidedPrompt('/config', 'CoinMultiplier', game)).toContain('ShipLua:GetConfig');
    expect(guidedPrompt('/compare', '', game)).toBeNull();
    expect(resolveSlash('/exp')).toEqual({ kind: 'command', name: '/experiment', arg: '' });
  });

  it('finds a starter role by id or name', () => {
    expect(agentRole('retention')?.id).toBe('retention');
    expect(agentRole('stats')?.id).toBe('stats_analyst');
    expect(agentRole('Structure')?.id).toBe('structure_scout');
    expect(agentRole('')).toBeNull();
    expect(agentRole('pirate')).toBeNull();
  });

  it('says what create_agent did', () => {
    const site = 'https://shiplua.com';
    expect(
      agentResultLines(
        { created: true, name: 'Retention', dailyCreditCap: 20 },
        'Retention',
        site,
        plain,
      )[0],
    ).toContain('at most 20 credits a day');
    expect(
      agentResultLines(
        { created: false, note: 'Retention already works on this game.' },
        'Retention',
        site,
        plain,
      )[0],
    ).toContain('already works');
    expect(
      agentResultLines(
        { created: false, reason: 'No free Agent slot on your plan.' },
        'Retention',
        site,
        plain,
      )[0],
    ).toContain('not added: No free Agent slot');
  });
});

describe('shiplua watch', () => {
  it('lays out one row per game with players and the week’s moves', () => {
    const lines = watchLines(
      {
        games: [game, { id: 'g2', name: 'Obby', universeId: null }],
        metrics: new Map([['g1', data]]),
        playing: new Map([['123', 90]]),
        before: new Map([['123', 80]]),
        readAt: new Date(),
        error: null,
      },
      plain,
      120,
    );
    const row = lines.find((line) => line.includes('Coin Clicker')) ?? '';
    expect(row).toContain('90 ▲');
    expect(row).toContain('1,240 +8%');
    expect(row).toContain('29.0% −2.0 pts');
    expect(lines.find((line) => line.includes('Obby'))).toContain('–');
    expect(lines.every((line) => line.length <= 120)).toBe(true);
  });

  it('says when it is still reading or the studio has no games', () => {
    const empty = { games: [], metrics: new Map(), playing: null, before: null, error: null };
    expect(watchLines({ ...empty, readAt: null }, plain, 80).join('\n')).toContain('Reading');
    expect(watchLines({ ...empty, readAt: new Date() }, plain, 80).join('\n')).toContain(
      'No games',
    );
  });
});
