import { describe, expect, it } from 'vitest';
import { buildOverviewBriefing, isThumbnailExperiment } from './overview-briefing';

const gameHref = (path = '') => `/game${path ? `/${path}` : ''}`;
const orgHref = (path = '') => `/org${path}`;

describe('buildOverviewBriefing', () => {
  it('prefers critical attention over metric chatter', () => {
    const briefing = buildOverviewBriefing({
      attention: [
        {
          kind: 'critical_finding',
          level: 'critical',
          title: 'Session lock missing',
          detail: 'Players can overwrite each other’s saves.',
          target: { type: 'finding', projectId: 'p1', findingId: 'f1' },
        },
      ],
      metrics: [],
      range: '7d',
      compare: true,
      gameHref,
      orgHref,
      aiHref: '/org/ai',
    });
    expect(briefing.headline).toBe('Session lock missing');
    expect(briefing.actions[0]?.href).toContain('/reviews');
  });

  it('stays calm when there is data but nothing urgent', () => {
    const briefing = buildOverviewBriefing({
      attention: [],
      metrics: [
        {
          metric: 'DailyActiveUsers',
          label: 'Daily active users',
          unit: 'count',
          better: 'higher',
          points: [{ date: '2026-10-01', value: 100, status: 'Valid' }],
        },
      ],
      range: '7d',
      compare: false,
      gameHref,
      orgHref,
      aiHref: '/org/ai',
    });
    expect(briefing.headline).toMatch(/No urgent/i);
    expect(briefing.actions.some((a) => a.label === 'Ask Brain')).toBe(true);
  });
});

describe('isThumbnailExperiment', () => {
  it('matches media-like variant values and thumbnail copy', () => {
    expect(
      isThumbnailExperiment({
        key: 'thumb_test',
        name: 'Thumbnail A/B',
        description: null,
        hypothesis: null,
        variants: [{ value: 'https://cdn.example/a.png' }],
      }),
    ).toBe(true);
    expect(
      isThumbnailExperiment({
        key: 'price',
        name: 'Price ladder',
        description: null,
        hypothesis: null,
        variants: [{ value: 99 }],
      }),
    ).toBe(false);
  });
});
