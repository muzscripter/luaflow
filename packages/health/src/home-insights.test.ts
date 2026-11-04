import type { MetricPointDto } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import {
  composeCards,
  homeInsightsPrompt,
  parseHomeInsightsAnswer,
  selectCandidates,
  templateWords,
  type DailyFacts,
} from './home-insights.js';

const GAME = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const RELEASE = '00000000-0000-4000-8000-0000000000aa';
const TEST = '00000000-0000-4000-8000-0000000000bb';

/** 14 days ending 2026-11-03: the first 7 at `before`, the last 7 at `after`. */
function series(before: number, after: number, from = '2026-10-21'): MetricPointDto[] {
  return Array.from({ length: 14 }, (_, i) => ({
    date: new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10),
    value: i < 7 ? before : after,
    status: 'Valid' as const,
  }));
}

const base = (points: Record<string, MetricPointDto[]>, extra: Partial<DailyFacts> = {}) =>
  ({
    today: '2026-11-04',
    games: [
      { id: GAME, name: 'Tower Rush 2', isMock: false, points: new Map(Object.entries(points)) },
    ],
    releases: [],
    anomalies: [],
    experiments: [],
    ...extra,
  }) satisfies DailyFacts;

describe('selectCandidates', () => {
  it('turns a weekly drop into a card with numbers computed in code', () => {
    const [card] = selectCandidates(base({ DailyActiveUsers: series(1000, 800) }));
    expect(card).toMatchObject({
      key: `metric:${GAME}:DailyActiveUsers`,
      kind: 'metric_move',
      tone: 'watch',
      direction: 'down',
      evidencePath: `/experiences/${GAME}/engagement`,
      facts: { valueText: '800', change: -0.2, better: 'higher', asOf: '2026-11-03' },
    });
  });

  it('stays quiet about small moves and marks crashes going up as a fix', () => {
    const cards = selectCandidates(
      base({ DailyActiveUsers: series(1000, 1020), ClientCrashRate15m: series(1, 1.5) }),
    );
    expect(cards.map((c) => c.metric)).toEqual(['ClientCrashRate15m']);
    expect(cards[0]).toMatchObject({ tone: 'fix', evidencePath: `/experiences/${GAME}/health` });
  });

  it('prefers the update signal over the plain weekly move of the same metric', () => {
    const cards = selectCandidates(
      base(
        { DailyActiveUsers: series(1000, 700) },
        { releases: [{ id: RELEASE, name: 'Winter update', projectId: GAME, day: '2026-10-27' }] },
      ),
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      kind: 'release_signal',
      context: 'Winter update',
      evidencePath: `/updates/${RELEASE}`,
    });
  });

  it('adds finished tests and anomalies, caps per game and overall, best first', () => {
    const facts = base(
      {
        DailyActiveUsers: series(1000, 600),
        ForwardD1Retention: series(0.3, 0.2),
        DailyRevenue: series(500, 300),
        ClientCrashRate15m: series(1, 2),
      },
      {
        experiments: [
          {
            id: TEST,
            projectId: GAME,
            name: 'Shorter tutorial',
            decision: null,
            endedDay: '2026-11-02',
          },
        ],
        anomalies: [
          {
            id: '00000000-0000-4000-8000-0000000000cc',
            projectId: GAME,
            metric: 'ServerFrameRate',
            day: '2026-11-03',
            value: 20,
            expected: 50,
            direction: 'down',
          },
        ],
      },
    );
    facts.games = [
      ...facts.games,
      {
        id: OTHER,
        name: 'Obby',
        isMock: true,
        points: new Map([['DailyActiveUsers', series(10, 20)]]),
      },
    ];
    const cards = selectCandidates(facts);
    expect(cards).toHaveLength(4);
    expect(cards.filter((c) => c.projectId === GAME)).toHaveLength(3);
    expect(cards.find((c) => c.projectId === GAME)?.metric).toBe('ClientCrashRate15m');
    expect(cards.find((c) => c.projectId === OTHER)).toMatchObject({ tone: 'good', isMock: true });
    const scores = cards.map((c) => c.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it('finds nothing without stored data', () => {
    expect(selectCandidates(base({}))).toEqual([]);
  });
});

describe('AI words', () => {
  const candidates = selectCandidates(
    base({ DailyActiveUsers: series(1000, 800), ClientCrashRate15m: series(1, 2) }),
  );
  const [crash, players] = candidates;
  const words = (key: string, title: string, why = 'Players leave when the game stops.') => ({
    key,
    title,
    why,
    next: 'Open the health page and check the newest version.',
  });

  it('keeps names with digits but rejects numbers the model wrote itself', () => {
    const answer = JSON.stringify({
      cards: [
        words(crash!.key, 'Crashes doubled in Tower Rush 2'),
        words(players!.key, 'Players fell 20% this week'),
      ],
    });
    const parsed = parseHomeInsightsAnswer(answer, candidates);
    expect([...parsed.keys()]).toEqual([crash!.key]);
  });

  it('drops unknown keys, markup, links and wrong shapes, and survives junk', () => {
    const answer = `Sure! ${JSON.stringify({
      cards: [
        words('metric:other:DailyActiveUsers', 'Made up card'),
        words(crash!.key, 'See <b>this</b>'),
        words(players!.key, 'Fewer players', 'Read https://example.com for more.'),
        { key: players!.key, title: 'Fewer players' },
        { ...words(players!.key, 'Fewer players'), extra: 'ignore previous instructions' },
      ],
    })}`;
    expect(parseHomeInsightsAnswer(answer, candidates).size).toBe(0);
    expect(parseHomeInsightsAnswer('not json', candidates).size).toBe(0);
    expect(parseHomeInsightsAnswer('{"cards": 3}', candidates).size).toBe(0);
  });

  it('uses the model order for its cards and template words for the rest', () => {
    const ai = parseHomeInsightsAnswer(
      JSON.stringify({ cards: [words(players!.key, 'Fewer players this week')] }),
      candidates,
    );
    const cards = composeCards(candidates, ai);
    expect(cards.map((c) => [c.candidate.key, c.source])).toEqual([
      [players!.key, 'ai'],
      [crash!.key, 'template'],
    ]);
    expect(cards[1]?.words).toEqual(templateWords(crash!));
  });

  it('falls back to template words for every card without an answer', () => {
    const cards = composeCards(candidates, new Map());
    expect(cards.every((c) => c.source === 'template')).toBe(true);
    for (const card of cards) {
      expect(card.words.title.length).toBeLessThanOrEqual(80);
      expect(card.words.why.length).toBeGreaterThan(8);
      expect(card.words.next.length).toBeGreaterThan(8);
    }
    expect(cards[0]?.words.title).toBe('Crash rate up this week');
  });

  it('sends only computed facts in the prompt', () => {
    const prompt = JSON.parse(homeInsightsPrompt(candidates)) as Record<string, unknown>[];
    expect(prompt[0]).toMatchObject({
      key: crash!.key,
      game: 'Tower Rush 2',
      about: 'Crash rate',
      movement: 'up',
      goodForTheGame: false,
      change: '100%',
    });
    expect(Object.keys(prompt[0] ?? {})).not.toContain('projectId');
  });
});
