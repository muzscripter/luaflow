import { describe, expect, it } from 'vitest';
import { buildSuggestions, type SuggestionFacts } from './suggestions.js';

const base: SuggestionFacts = {
  today: '2026-10-27',
  project: { id: '00000000-0000-4000-8000-000000000001', name: 'Tower Rush' },
  plans: [],
  signals: [],
  crash: null,
  players: null,
  adVerdict: null,
  runningCampaigns: 0,
};

describe('buildSuggestions', () => {
  it('suggests a quick themed event when a holiday is near and nothing is planned', () => {
    const [first] = buildSuggestions(base);
    expect(first).toMatchObject({ kind: 'season', id: 'season:halloween:2026-10-31' });
    expect(first?.title).toContain('Halloween is in 4 days');
    expect(first?.prompt).toContain('Tower Rush');
  });

  it('stays quiet about a season that already has a plan', () => {
    const planned = buildSuggestions({
      ...base,
      plans: [{ name: 'Spooky weekend', from: '2026-10-30', to: '2026-11-01' }],
    });
    expect(planned.some((s) => s.kind === 'season')).toBe(false);
  });

  it('turns a release signal into a question that does not claim a cause', () => {
    const [first] = buildSuggestions({
      ...base,
      signals: [
        {
          id: 'r1:ClientCrashRate15m',
          metricLabel: 'Crash rate',
          statement:
            'Crash rate rose 30% in the 7 days after Winter map shipped. This shows timing, not a cause.',
          projectId: base.project!.id,
          releaseId: '00000000-0000-4000-8000-000000000002',
          releaseName: 'Winter map',
        },
      ],
    });
    expect(first?.kind).toBe('release_signal');
    expect(first?.prompt).toMatch(/apart from what might explain it/);
  });

  it('only talks about ad budgets when a campaign is marked running', () => {
    expect(
      buildSuggestions({ ...base, players: { trend: 'better', change: 0.3 } }).some(
        (s) => s.kind === 'ads',
      ),
    ).toBe(false);
    const growing = buildSuggestions({
      ...base,
      runningCampaigns: 1,
      players: { trend: 'better', change: 0.3 },
    });
    expect(growing.find((s) => s.kind === 'ads')?.title).toMatch(/same ad budget/);
    const unstable = buildSuggestions({
      ...base,
      runningCampaigns: 1,
      adVerdict: 'fix_stability_first',
    });
    expect(unstable.find((s) => s.kind === 'ads')?.title).toMatch(/Hold ad spend/);
  });
});
