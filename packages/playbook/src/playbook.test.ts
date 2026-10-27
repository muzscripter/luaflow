import { describe, expect, it } from 'vitest';
import {
  PLAYBOOK_CHECKLIST,
  PLAYBOOK_ENTRIES,
  PLAYBOOK_TOPIC_IDS,
  checkGame,
  playbookEntry,
  retentionBand,
  reviewPriceLadder,
  searchPlaybook,
  simulatePity,
  EXPERIMENT_TEMPLATES,
  experimentIdeas,
  type MetricReading,
} from './index.js';

const reading = (
  metric: MetricReading['metric'],
  recent: number | null,
  extra: Partial<MetricReading> = {},
): MetricReading => ({
  metric,
  label: metric,
  unit: 'share',
  better: 'higher',
  recent,
  days: 14,
  median: null,
  ...extra,
});

describe('playbook content', () => {
  it('has unique entry ids in known topics', () => {
    const ids = PLAYBOOK_ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of PLAYBOOK_ENTRIES) {
      expect(PLAYBOOK_TOPIC_IDS).toContain(entry.topic);
      expect(entry.summary.length).toBeGreaterThan(40);
    }
  });

  it('points every checklist item at a real entry', () => {
    for (const item of PLAYBOOK_CHECKLIST) expect(playbookEntry(item.entry)).toBeDefined();
  });
});

describe('retentionBand', () => {
  it('reads fractions and percentages', () => {
    expect(retentionBand('ForwardD1Retention', 0.12)).toBe('below');
    expect(retentionBand('ForwardD1Retention', 31)).toBe('great');
    expect(retentionBand('ForwardD7Retention', 0.21)).toBe('excellent');
  });
});

describe('checkGame', () => {
  it('asks for data before judging', () => {
    const check = checkGame({ metrics: [], answers: {} });
    expect(check.stage).toBe('collect_data');
    expect(check.measured).toEqual([]);
    expect(check.unanswered[0]).toBe('random-items');
  });

  it('ignores metrics with under 7 days', () => {
    const check = checkGame({
      metrics: [reading('ForwardD1Retention', 0.1, { days: 3 })],
      answers: {},
    });
    expect(check.stage).toBe('collect_data');
  });

  it('starts with day 1 when day 1 is below the bar, and suggests first minute ideas', () => {
    const check = checkGame({
      metrics: [reading('ForwardD1Retention', 0.12), reading('ForwardD7Retention', 0.1)],
      answers: { 'first-reward-30s': 'NO' },
    });
    expect(check.stage).toBe('day1');
    expect(check.measured[0]).toMatchObject({
      band: 'below',
      weak: true,
      bar: { source: 'playbook' },
    });
    expect(check.ideas[0]).toMatchObject({ entry: 'reciprocity', item: 'first-reward-30s' });
    expect(check.ideas.length).toBeLessThanOrEqual(8);
  });

  it('prefers a Roblox benchmark over the playbook bar', () => {
    const check = checkGame({
      metrics: [reading('ForwardD1Retention', 0.25, { median: 0.3 })],
      answers: {},
    });
    expect(check.measured[0]).toMatchObject({ weak: true, bar: { source: 'benchmark' } });
  });

  it('moves on to pricing when retention clears the bars', () => {
    const check = checkGame({
      metrics: [
        reading('ForwardD1Retention', 0.32),
        reading('ForwardD7Retention', 0.12),
        reading('PayingUsersCVR', 0.005, { median: 0.01 }),
      ],
      answers: { 'sells-items': 'YES' },
    });
    expect(check.stage).toBe('pricing');
    expect(check.ideas.some((idea) => idea.entry === 'first-purchase')).toBe(true);
  });

  it('never suggests ideas that do not fit the game', () => {
    const check = checkGame({
      metrics: [reading('ForwardD1Retention', 0.32), reading('ForwardD7Retention', 0.02)],
      answers: {
        'random-items': 'NO',
        multiplayer: 'NO',
        'pity-counter': 'NO',
        'daily-forgiving': 'NOT_A_FIT',
      },
    });
    const entries = check.ideas.map((idea) => idea.entry);
    expect(entries).not.toContain('pity-systems');
    expect(entries).not.toContain('rarity-tiers');
    expect(entries).not.toContain('audience-effects');
    expect(check.unanswered).not.toContain('pity-counter');
    expect(check.unanswered).not.toContain('daily-forgiving');
    expect(check.skipped).toBeGreaterThan(0);
  });

  it('treats crash rate as lower is better', () => {
    const check = checkGame({
      metrics: [
        reading('ForwardD1Retention', 0.35),
        reading('ClientCrashRate15m', 3, { unit: 'percent', better: 'lower', median: 1 }),
      ],
      answers: {},
    });
    expect(check.stage).toBe('day1');
    expect(check.measured.find((m) => m.metric === 'ClientCrashRate15m')?.weak).toBe(true);
  });
});

describe('simulatePity', () => {
  it('matches the plain average without pity', () => {
    const result = simulatePity({ baseChance: 0.01 });
    expect(result.expectedOpens).toBeCloseTo(100, 0);
    expect(result.worstCase).toBeNull();
  });

  it('caps the worst case with hard pity and lowers the average', () => {
    const result = simulatePity({ baseChance: 0.01, hardPity: 50 });
    expect(result.worstCase).toBe(50);
    expect(result.perOpen[49]).toBe(1);
    expect(result.expectedOpens).toBeLessThan(50);
    expect(result.cumulative.at(-1)).toBeCloseTo(1);
  });

  it('heats up with soft pity and rising odds', () => {
    const soft = simulatePity({ baseChance: 0.01, softStart: 40, softStep: 0.05 });
    expect(soft.perOpen[39]).toBeCloseTo(0.06);
    expect(soft.expectedOpens).toBeLessThan(100);
    const rising = simulatePity({ baseChance: 0.01, risePerMiss: 0.002 });
    expect(rising.perOpen[1]).toBeCloseTo(0.012);
  });
});

describe('reviewPriceLadder', () => {
  it('finds missing bands and pricing notes', () => {
    const review = reviewPriceLadder([500, 999, 250]);
    expect(review.missingBands).toEqual(['starter']);
    expect(review.items.find((item) => item.price === 500)).toMatchObject({
      band: 'power',
      net: 350,
    });
    expect(review.notes.join(' ')).toMatch(/starter/);
    expect(review.notes.join(' ')).toMatch(/ending in 9/);
    expect(review.notes.join(' ')).toMatch(/round price/);
  });

  it('handles an empty list', () => {
    expect(reviewPriceLadder([]).missingBands).toHaveLength(4);
  });
});

describe('searchPlaybook', () => {
  it('finds entries by words, topic and metric', () => {
    expect(searchPlaybook({ query: 'soft pity' })[0]?.id).toBe('pity-systems');
    expect(searchPlaybook({ topic: 'community' }).every((e) => e.topic === 'community')).toBe(true);
    expect(
      searchPlaybook({ metric: 'PayingUsersCVR' }).every((e) =>
        e.levers.includes('PayingUsersCVR'),
      ),
    ).toBe(true);
    expect(searchPlaybook({ query: 'zzzz' })).toEqual([]);
  });
});

describe('experiment ideas', () => {
  it('only tests real entries, on two or more metrics', () => {
    for (const template of EXPERIMENT_TEMPLATES) {
      expect(playbookEntry(template.entry)).toBeDefined();
      expect(template.guardrailMetrics).not.toContain(template.primaryMetric);
      expect(template.key).toMatch(/^[A-Z][A-Za-z0-9]{1,63}$/);
    }
  });

  it('follows the check: weak day 1 gives first-minute tests, no pity test without random items', () => {
    const check = checkGame({
      metrics: [reading('ForwardD1Retention', 0.1)],
      answers: { 'random-items': 'NO' },
    });
    const ideas = experimentIdeas(check);
    expect(ideas.length).toBeGreaterThan(0);
    expect(ideas.every((idea) => idea.primaryMetric === 'd1_retention')).toBe(true);
    expect(ideas.map((idea) => idea.entry)).not.toContain('pity-systems');
    expect(ideas[0]?.ref).toMatch(/^playbook:/);
  });

  it('offers nothing when the check has no ideas', () => {
    expect(experimentIdeas({ ideas: [] })).toEqual([]);
  });
});
