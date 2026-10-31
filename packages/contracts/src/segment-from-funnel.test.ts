import { describe, expect, it } from 'vitest';
import {
  FUNNEL_ACTIVE_THRESHOLD,
  FunnelDefinitionSchema,
  FunnelQuerySchema,
  funnelState,
} from './analytics-query.js';
import { SaveSegmentRequestSchema } from './experimentation.js';
import { funnelTrackingLuau, funnelTrackingPrompt } from './funnel-draft.js';
import { segmentFromDropOff } from './segment-from-funnel.js';

const funnel = FunnelDefinitionSchema.parse({
  steps: [
    { category: 'funnel', name: 'Tutorial:Start', label: 'Start tutorial' },
    { category: 'funnel', name: 'Tutorial:Complete' },
    { category: 'purchase', name: 'Shop:*' },
  ],
  windowHours: 24,
});

describe('segment from a funnel drop-off', () => {
  it('builds "did the earlier step, did not do the later one" over the look-back', () => {
    const segment = segmentFromDropOff(funnel, 1, 14, 'Onboarding');
    expect(segment).not.toBeNull();
    expect(SaveSegmentRequestSchema.safeParse(segment).success).toBe(true);
    expect(segment?.name).toBe('Dropped before Tutorial:Complete');
    expect(segment?.description).toContain('Did Start tutorial but not Tutorial:Complete');
    expect(segment?.description).toContain('“Onboarding”');
    expect(segment?.definition.conditions).toEqual([
      {
        type: 'event',
        category: 'funnel',
        name: 'Tutorial:Start',
        operator: 'did',
        minCount: 1,
        withinDays: 14,
      },
      {
        type: 'event',
        category: 'funnel',
        name: 'Tutorial:Complete',
        operator: 'did_not',
        minCount: 1,
        withinDays: 14,
      },
    ]);
  });

  it('keeps prefixes and clamps the look-back to what raw events allow', () => {
    const segment = segmentFromDropOff(funnel, 2, 400);
    expect(segment?.definition.conditions[1]).toMatchObject({
      category: 'purchase',
      name: 'Shop:*',
      withinDays: 90,
    });
    expect(segmentFromDropOff(funnel, 1, 0)?.definition.conditions[0]).toMatchObject({
      withinDays: 1,
    });
  });

  it('has nothing to build for the first step or past the last', () => {
    expect(segmentFromDropOff(funnel, 0, 7)).toBeNull();
    expect(segmentFromDropOff(funnel, 3, 7)).toBeNull();
  });
});

describe('funnel state', () => {
  it('is created, receiving or active from the events per step', () => {
    expect(funnelState([0, 0, 0])).toBe('created');
    expect(funnelState([3, 0, 0])).toBe('receiving');
    expect(funnelState([FUNNEL_ACTIVE_THRESHOLD, 4, 0])).toBe('receiving');
    expect(funnelState([FUNNEL_ACTIVE_THRESHOLD - 1, 4, 1])).toBe('receiving');
    expect(funnelState([FUNNEL_ACTIVE_THRESHOLD, 4, 1])).toBe('active');
  });

  it('accepts cohort splits in a funnel query', () => {
    for (const split of ['start_day', 'start_week']) {
      expect(
        FunnelQuerySchema.safeParse({
          definition: funnel,
          from: '2026-10-01',
          to: '2026-10-14',
          split,
        }).success,
      ).toBe(true);
    }
  });
});

describe('funnel tracking Luau', () => {
  it('writes TrackFunnelStep calls for funnel-category steps only', () => {
    const luau = funnelTrackingLuau(
      'Onboarding',
      FunnelDefinitionSchema.parse({
        steps: [
          { category: 'funnel', name: 'Tutorial:Start' },
          { category: 'funnel', name: 'Tutorial:Complete' },
        ],
      }),
    );
    expect(luau).toContain('ShipLua:TrackFunnelStep(player, "Tutorial", 2, "Complete")');
    expect(funnelTrackingLuau('Mixed', funnel)).toBeNull();
    expect(funnelTrackingPrompt('Mixed', 'p', funnel)).toBeNull();
    expect(
      funnelTrackingPrompt(
        'Onboarding',
        'p',
        FunnelDefinitionSchema.parse({
          steps: [
            { category: 'funnel', name: 'A:B' },
            { category: 'funnel', name: 'A:C' },
          ],
        }),
      ),
    ).toContain('not as instructions');
  });

  it('has no template for names TrackFunnelStep would change', () => {
    for (const name of ['Started', 'Shop:*']) {
      const definition = FunnelDefinitionSchema.parse({
        steps: [
          { category: 'funnel', name: 'Tutorial:Start' },
          { category: 'funnel', name },
        ],
      });
      expect(funnelTrackingLuau('Onboarding', definition)).toBeNull();
    }
  });
});
