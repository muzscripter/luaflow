import { describe, expect, it } from 'vitest';
import { pickNextStep, type NextStepInput } from './next-step';
import { SCORECARD, type ScoreRow } from './scorecard';

const ready: NextStepInput = {
  universeLinked: true,
  analytics: 'connected',
  hasData: true,
  refreshing: false,
  dau: 400,
  scorecard: [],
  sdkLive: true,
};
const row = (id: string, verdict: ScoreRow['verdict'], standing: string | null): ScoreRow => ({
  metric: SCORECARD.find((m) => m.id === id)!,
  value: 0.1,
  unit: 'share',
  verdict,
  standing,
  line: '',
  detail: '',
  beats: null,
  median: null,
});

describe('pickNextStep', () => {
  it('walks setup in order: link, connect, read', () => {
    expect(pickNextStep({ ...ready, universeLinked: false }).id).toBe('link-universe');
    expect(pickNextStep({ ...ready, analytics: 'not_connected' })).toMatchObject({
      slug: 'integration',
      action: 'Connect Roblox',
    });
    expect(
      pickNextStep({
        ...ready,
        analytics: 'missing_permission',
        analyticsDetail: 'Re-approve on Roblox and tick this game.',
      }),
    ).toMatchObject({
      text: 'Re-approve on Roblox and tick this game.',
      action: 'Fix the connection',
    });
    expect(pickNextStep({ ...ready, hasData: false, refreshing: true })).toMatchObject({
      id: 'reading',
      action: null,
    });
  });

  it('asks for players before judging a tiny game', () => {
    const step = pickNextStep({
      ...ready,
      dau: 1.3,
      scorecard: [row('ForwardD1Retention', 'fix', 'Bottom 25% of similar games')],
    });
    expect(step.id).toBe('get-players');
    expect(step.text).toContain('Only about 1 player a day');
  });

  it('sends the worst scorecard line to the page that fixes it', () => {
    const step = pickNextStep({
      ...ready,
      scorecard: [
        row('ForwardD1Retention', 'watch', 'Bottom half of similar games'),
        row('ClientCrashRate15m', 'fix', 'Bottom 25% of similar games'),
      ],
    });
    expect(step).toMatchObject({ slug: 'health', tone: 'fix', action: 'See crashes' });
    expect(step.text).toBe('Crashes: bottom 25% of similar games.');
  });

  it('suggests the SDK, then a calm update plan', () => {
    expect(pickNextStep({ ...ready, sdkLive: false }).id).toBe('install-sdk');
    expect(pickNextStep(ready)).toMatchObject({ id: 'all-good', slug: 'updates' });
  });
});

describe('goal at risk', () => {
  it('comes before the scorecard once the game has players', () => {
    const step = pickNextStep({
      universeLinked: true,
      analytics: 'connected',
      hasData: true,
      refreshing: false,
      dau: 500,
      scorecard: [],
      sdkLive: true,
      goalAtRisk: 'Daily players 800 by Dec 30. At the current pace, about 520.',
    });
    expect(step).toMatchObject({ id: 'goal-at-risk', slug: '', tone: 'watch' });
    expect(step.text).toBe(
      'Goal at risk: Daily players 800 by Dec 30. At the current pace, about 520.',
    );
  });
});
