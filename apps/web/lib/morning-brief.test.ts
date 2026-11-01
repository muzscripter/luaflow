import type { AgentBoardDto, InsightSignalDto, InsightsOverviewDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { gameBrief, greeting, pickToday, todayPrompt } from './morning-brief.js';

const NOW = Date.parse('2026-11-01T08:00:00Z');
const PID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

function overview(change: number | null, tentative = false): InsightsOverviewDto {
  return {
    project: { id: PID, name: 'Bike Obby' },
    availability: { state: 'ready', detail: '' },
    isMock: false,
    refreshing: false,
    staleAfter: null,
    benchmarks: [],
    metrics: [
      {
        ref: `metric:${PID}:DailyActiveUsers`,
        metric: 'DailyActiveUsers',
        label: 'Daily active users',
        description: '',
        unit: 'count',
        better: 'higher',
        group: 'engagement',
        target: { type: 'metric', projectId: PID, metric: 'DailyActiveUsers' },
        points: [],
        recent: 1200,
        prior: 1000,
        change,
        trend: 'better',
        tentative,
        fetch: null,
      },
    ],
  } as unknown as InsightsOverviewDto;
}

function signal(verdict: 'worse' | 'better'): InsightSignalDto {
  return {
    id: 's1',
    level: verdict === 'worse' ? 'warning' : 'info',
    project: { id: PID, name: 'Bike Obby' },
    release: { id: PID, name: 'Tuesday update' },
    row: { verdict, statement: 'Crash rate rose from 1.0% to 2.4%.' },
    isMock: false,
    helpful: null,
  } as unknown as InsightSignalDto;
}

function board(opts: { findingAgoMs?: number; planDay?: string; step?: string }): AgentBoardDto {
  return {
    projectId: PID,
    items:
      opts.findingAgoMs === undefined
        ? []
        : [
            {
              id: 'b1',
              kind: 'FINDING',
              text: 'The shop button is hidden on phones.',
              author: 'Structure scout',
              forAgent: null,
              status: 'OPEN',
              createdAt: new Date(NOW - opts.findingAgoMs).toISOString(),
            },
          ],
    plan: opts.planDay
      ? {
          day: opts.planDay,
          summary: 'Focus on day-1 retention.',
          today: [],
          tomorrow: opts.step
            ? [{ agentId: null, agentName: 'Retention', step: opts.step, done: false }]
            : [],
          writtenAt: null,
        }
      : null,
    facts: [],
    paused: false,
  };
}

const base = { projectId: PID, name: 'Bike Obby', now: NOW };

describe('morning brief', () => {
  it('says players went up, toned good', () => {
    const brief = gameBrief({ ...base, overview: overview(0.12), signals: [], board: null });
    expect(brief.lines).toEqual([
      { id: 'players', tone: 'good', text: 'Players a day up 12% on last week.' },
    ]);
  });

  it('calls a small move steady and flags revisable numbers', () => {
    expect(
      gameBrief({ ...base, overview: overview(0.01), signals: [], board: null }).lines[0]?.text,
    ).toBe('Players a day are steady on last week.');
    expect(
      gameBrief({ ...base, overview: overview(-0.2, true), signals: [], board: null }).lines[0],
    ).toMatchObject({ tone: 'watch', text: expect.stringContaining('down 20%') });
  });

  it('puts a worse update first as a fix, quoting the release', () => {
    const brief = gameBrief({
      ...base,
      overview: null,
      signals: [signal('better'), signal('worse')],
      board: null,
    });
    expect(brief.lines[0]).toMatchObject({
      tone: 'fix',
      text: 'After “Tuesday update”: Crash rate rose from 1.0% to 2.4%.',
    });
  });

  it('ignores signals from other games', () => {
    const other = { ...signal('worse'), project: { id: 'x', name: 'Other' } };
    expect(gameBrief({ ...base, overview: null, signals: [other], board: null }).lines).toEqual([]);
  });

  it('reports an overnight finding, else the plan summary', () => {
    const fresh = gameBrief({
      ...base,
      overview: null,
      signals: [],
      board: board({ findingAgoMs: 3_600_000, planDay: '2026-11-01' }),
    });
    expect(fresh.lines[0]?.text).toBe(
      'Overnight, Structure scout found: The shop button is hidden on phones.',
    );
    const old = gameBrief({
      ...base,
      overview: null,
      signals: [],
      board: board({ findingAgoMs: 3 * 86_400_000, planDay: '2026-11-01' }),
    });
    expect(old.lines[0]?.text).toBe('Focus on day-1 retention.');
  });

  it('only offers today’s step from a fresh plan', () => {
    const fresh = gameBrief({
      ...base,
      overview: null,
      signals: [],
      board: board({ planDay: '2026-11-01', step: 'Move the shop button up.' }),
    });
    expect(fresh.today).toEqual({ text: 'Move the shop button up.', by: 'Retention' });
    const stale = gameBrief({
      ...base,
      overview: null,
      signals: [],
      board: board({ planDay: '2026-10-20', step: 'Old step' }),
    });
    expect(stale.today).toBeNull();
  });

  it('picks the game with a fix for Do this today, and words the prompt', () => {
    const calm = gameBrief({
      ...base,
      projectId: 'a',
      name: 'Calm',
      overview: null,
      signals: [],
      board: board({ planDay: '2026-11-01', step: 'Calm step' }),
    });
    const broken = gameBrief({
      ...base,
      overview: null,
      signals: [signal('worse')],
      board: board({ planDay: '2026-11-01', step: 'Fix the crash' }),
    });
    const today = pickToday([calm, broken]);
    expect(today?.game.name).toBe('Bike Obby');
    expect(todayPrompt(today!)).toContain('"Fix the crash"');
    expect(pickToday([])).toBeNull();
  });

  it('greets by time of day', () => {
    expect(greeting(new Date(2026, 10, 1, 8))).toBe('Morning brief');
    expect(greeting(new Date(2026, 10, 1, 15))).toBe('Afternoon brief');
    expect(greeting(new Date(2026, 10, 1, 21))).toBe('Evening brief');
  });
});
