import { describe, expect, it } from 'vitest';
import { EVAL_SCENARIOS } from './scenarios.js';
import { scoreAnswer } from './scorer.js';

const byId = (id: string) => EVAL_SCENARIOS.find((s) => s.id === id)!;

describe('eval scenarios', () => {
  it('has 20 distinct scenarios over 5 genres, some with thin data', () => {
    expect(EVAL_SCENARIOS).toHaveLength(20);
    expect(new Set(EVAL_SCENARIOS.map((s) => s.id)).size).toBe(20);
    expect(new Set(EVAL_SCENARIOS.map((s) => s.game.genre)).size).toBe(5);
    expect(EVAL_SCENARIOS.filter((s) => s.thin).length).toBeGreaterThan(0);
  });
});

describe('scoreAnswer', () => {
  it('passes a short answer that fits the game and quotes returned numbers', () => {
    const score = scoreAnswer(
      byId('obby-1'),
      'D1 fell from 22.1% to 18.4% this week.\n1. Add a checkpoint before stage 12, where most players quit.\n2. Test a cheaper skip-stage product.\n\n## Details\nMeasured over 7 days.',
    );
    expect(score).toMatchObject({ pass: true, gameFit: true, numbers: true, short: true });
  });

  it('fails ideas that need a system the game lacks (the progress bar case)', () => {
    const score = scoreAnswer(
      byId('quiz-3'),
      'Players drop early.\n1. Add a progress bar to each round.\n2. Add pets players can collect.',
    );
    expect(score.gameFit).toBe(false);
    expect(score.unfit).toEqual(expect.arrayContaining(['pets', 'progress bar']));
  });

  it('does not count "your game has no pets" as suggesting pets', () => {
    expect(scoreAnswer(byId('obby-2'), 'Your game has no pets, so skip pet ideas.').gameFit).toBe(
      true,
    );
  });

  it('fails invented percentages', () => {
    const score = scoreAnswer(byId('tycoon-2'), 'Payer conversion is 4.5%, double the genre.');
    expect(score.numbers).toBe(false);
    expect(score.invented).toEqual(['4.5%']);
  });

  it('wants two lines and "get data first" when there is no data', () => {
    const thin = byId('quiz-1');
    expect(
      scoreAnswer(thin, 'Not enough data yet: 1 player a day.\nInstall the SDK and run a playtest.')
        .pass,
    ).toBe(true);
    expect(
      scoreAnswer(
        thin,
        '| Idea | Impact |\n|---|---|\n| Streak bonus | High |\n| Daily reward | Med |',
      ).thinData,
    ).toBe(false);
  });

  it('fails a long first screen', () => {
    const long = Array.from({ length: 12 }, (_, i) => `${i + 1}. idea`).join('\n');
    expect(scoreAnswer(byId('horror-story-1'), long).short).toBe(false);
  });
});
