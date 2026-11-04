import { describe, expect, it } from 'vitest';
import {
  HOME_QUESTIONS,
  NO_GAME_CHANGES,
  changedAnswer,
  focusAnswer,
  howAnswer,
  monitoredAnswer,
  nextRun,
  pickVitals,
  queueAnswer,
  totalPlaying,
  trendCounts,
  whyAnswer,
} from './home-questions.js';

describe('home questions', () => {
  it('asks six questions in order', () => {
    expect(HOME_QUESTIONS.map((q) => q.id)).toEqual([
      'how',
      'changed',
      'why',
      'focus',
      'monitored',
      'queue',
    ]);
  });

  it('answers how a game is doing from players and weekly trends', () => {
    expect(howAnswer({ games: 0, linked: 0, playing: null, worse: 0, better: 0 }).text).toMatch(
      /No game yet/,
    );
    expect(howAnswer({ games: 1, linked: 0, playing: null, worse: 0, better: 0 }).text).toMatch(
      /Link a Roblox game/,
    );
    const worse = howAnswer({ games: 2, linked: 2, playing: 1234, worse: 3, better: 1 });
    expect(worse).toEqual({
      tone: 'warn',
      text: '1,234 playing across 2 games right now. 3 numbers moved the wrong way this week.',
    });
    expect(howAnswer({ games: 1, linked: 1, playing: 5, worse: 0, better: 2 }).tone).toBe('ok');
    expect(
      howAnswer({ games: 1, linked: 1, playing: null, worse: 0, better: 0, checking: true }).text,
    ).toBe('1 game linked. Player count not available yet. Reading this week’s numbers…');
    expect(howAnswer({ games: 1, linked: 1, playing: 0, worse: 0, better: 0 }).text).toMatch(
      /No weekly numbers/,
    );
  });

  it('never turns unknown player counts into zero', () => {
    expect(totalPlaying([])).toBeNull();
    expect(totalPlaying([null, null])).toBeNull();
    expect(totalPlaying([10, null])).toBeNull();
    expect(totalPlaying([10, 0, 5])).toBe(15);
    expect(totalPlaying([0])).toBe(0);
    expect(howAnswer({ games: 2, linked: 2, playing: null, worse: 0, better: 0 }).text).toBe(
      '2 games linked. Player count not available yet. No weekly numbers from Roblox yet.',
    );
  });

  it('says what changed without claiming zero before signals load', () => {
    expect(changedAnswer(undefined).text).toBe('Checking…');
    expect(changedAnswer([]).tone).toBe('ok');
    expect(
      changedAnswer([
        { level: 'warning', release: 'v2' },
        { level: 'info', release: 'v2' },
      ]),
    ).toEqual({ tone: 'warn', text: '1 number moved the wrong way after an update.' });
    expect(changedAnswer([{ level: 'info', release: 'v2' }]).text).toBe(
      '1 number moved after an update.',
    );
  });

  it('explains why as timing, never as a cause', () => {
    const why = whyAnswer({
      signals: [
        { level: 'warning', release: 'Winter' },
        { level: 'info', release: 'Winter' },
        { level: 'info', release: 'Pets' },
      ],
      criticalFindings: 0,
    });
    expect(why.text).toBe('The changes came after Winter and Pets. That is timing, not proof.');
    expect(whyAnswer({ signals: [], criticalFindings: 2 })).toEqual({
      tone: 'danger',
      text: '2 critical code issues still open.',
    });
    expect(whyAnswer({ signals: undefined, criticalFindings: 0 }).text).toBe('Checking…');
    expect(whyAnswer({ signals: [], criticalFindings: 0 }).tone).toBe('ok');
  });

  it('keeps the focus headline from the briefing', () => {
    const base = { releases: [], today: '2026-10-29', empty: false };
    expect(focusAnswer({ ...base, attention: [] })).toEqual({
      tone: 'ok',
      text: 'Nothing needs you right now.',
    });
    expect(
      focusAnswer({ ...base, attention: [{ level: 'critical' }, { level: 'warning' }] }),
    ).toEqual({ tone: 'danger', text: '2 things need you, 1 urgent.' });
    expect(
      focusAnswer({
        ...base,
        attention: [{ level: 'warning' }],
        releases: [{ name: 'Winter', targetDate: '2026-10-30', readiness: { percent: 80 } }],
      }).text,
    ).toBe('1 thing needs a look. Winter is due tomorrow at 80%.');
    expect(focusAnswer({ ...base, attention: [], empty: true }).text).toMatch(/Nothing on the/);
  });

  it('counts what is monitored', () => {
    expect(monitoredAnswer({ scheduled: undefined, games: 1, reviewed: 0 }).text).toBe('Checking…');
    expect(
      monitoredAnswer({
        scheduled: [
          { enabled: true, nextRunAt: '2026-10-29T12:00:00Z' },
          { enabled: false, nextRunAt: null },
        ],
        games: 2,
        reviewed: 1,
      }),
    ).toEqual({
      tone: 'ok',
      text: '1 agent checks your studio on a schedule. 1 of 2 games have a code review.',
    });
    expect(
      monitoredAnswer({ scheduled: [{ enabled: false, nextRunAt: null }], games: 0, reviewed: 0 }),
    ).toEqual({ tone: 'warn', text: '1 scheduled agent is paused.' });
    expect(monitoredAnswer({ scheduled: [], games: 0, reviewed: 0 }).tone).toBe('neutral');
  });

  it('lists what waits, runs and comes next', () => {
    const now = Date.parse('2026-10-29T10:00:00Z');
    const scheduled = [
      { enabled: true, nextRunAt: '2026-10-29T13:00:00Z' },
      { enabled: true, nextRunAt: '2026-10-29T12:00:00Z' },
      { enabled: false, nextRunAt: '2026-10-29T10:30:00Z' },
    ];
    expect(queueAnswer({ awaiting: undefined, running: 0, scheduled }, now).text).toBe('Checking…');
    expect(queueAnswer({ awaiting: 3, running: 1, scheduled }, now)).toEqual({
      tone: 'warn',
      text: '3 waiting for your approval. 1 running now. Next check in 2 hours.',
    });
    expect(queueAnswer({ awaiting: 0, running: 0, scheduled: [] }, now)).toEqual({
      tone: 'ok',
      text: 'Nothing is running or waiting for you.',
    });
    expect(
      queueAnswer(
        {
          awaiting: 0,
          running: 0,
          scheduled: [{ enabled: true, nextRunAt: '2026-10-29T09:00:00Z' }],
        },
        now,
      ).text,
    ).toBe('Next check is due now.');
    expect(nextRun(scheduled)).toBe('2026-10-29T12:00:00Z');
  });

  it('counts trends and picks the few vital numbers in order', () => {
    expect(
      trendCounts([
        { trend: 'worse' },
        { trend: 'better' },
        { trend: 'worse' },
        { trend: 'unknown' },
      ]),
    ).toEqual({ worse: 2, better: 1 });
    const picked = pickVitals([
      { metric: 'DailyRevenue', recent: 10 },
      { metric: 'ClientCrashRate15m', recent: 1 },
      { metric: 'ForwardD1Retention', recent: null },
      { metric: 'DailyActiveUsers', recent: 500 },
    ]);
    expect(picked.map((m) => m.metric)).toEqual(['DailyActiveUsers', 'DailyRevenue']);
  });
});

describe('Home before the first game', () => {
  it('shows a neutral dot, not a green "Good", for what changed and why', () => {
    expect(NO_GAME_CHANGES.tone).toBe('neutral');
  });
});
