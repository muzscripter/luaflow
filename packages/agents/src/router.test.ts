import { describe, expect, it } from 'vitest';
import { describeModel } from './model-roster.js';
import { routeModel, weighJob } from './router.js';

const haiku = describeModel('claude-haiku-5-5', 'anthropic', true);
const sonnet = describeModel('claude-sonnet-5-5', 'anthropic', false);
const opus = describeModel('claude-opus-5-5', 'anthropic', false);
const all = [haiku, sonnet, opus];

describe('weighJob', () => {
  it.each([
    ['hi', 'quick'],
    ['what is my DAU?', 'quick'],
    ['list my games', 'quick'],
    ['why did D1 drop after the update?', 'analysis'],
    ['give me ideas to improve retention in my obby', 'analysis'],
    ['setup a/b testing in my game', 'analysis'],
    [
      'refactor the DataStore saving in my game so it uses session locking and fix the bug where coins reset',
      'hard',
    ],
  ])('%s → %s', (message, weight) => {
    expect(weighJob({ message, kind: 'conversation' })).toBe(weight);
  });

  it('plans the night on the balanced model and scheduled specialists on the fast one', () => {
    expect(weighJob({ message: null, kind: 'daily_plan' })).toBe('analysis');
    expect(weighJob({ message: null, kind: 'scheduled' })).toBe('quick');
    expect(weighJob({ message: null, kind: 'scheduled', coordinator: true })).toBe('analysis');
  });
});

describe('routeModel', () => {
  it('sends lookups to Haiku, analysis to Sonnet and hard work to Opus, with a reason', () => {
    expect(routeModel({ message: 'hi', kind: 'conversation' }, all)).toEqual({
      modelId: haiku.id,
      weight: 'quick',
      reason: 'Quick lookup: Haiku 5.5',
    });
    expect(
      routeModel({ message: 'why are players leaving?', kind: 'conversation' }, all)?.modelId,
    ).toBe(sonnet.id);
    expect(
      routeModel(
        {
          message: 'investigate why the server crashes every hour across all places',
          kind: 'conversation',
        },
        all,
      )?.modelId,
    ).toBe(opus.id);
  });

  it('never picks a model the plan does not include, and says so', () => {
    const choice = routeModel(
      {
        message: 'investigate the root cause of the crash spike after the update',
        kind: 'conversation',
      },
      [haiku, sonnet],
    );
    expect(choice?.modelId).toBe(sonnet.id);
    expect(choice?.reason).toContain('best your plan includes');
    expect(routeModel({ message: 'hi', kind: 'conversation' }, [])).toBeNull();
  });

  it('never upgrades a quick job when only deeper models are on the plan', () => {
    expect(routeModel({ message: 'hi', kind: 'conversation' }, [sonnet, opus])?.modelId).toBe(
      sonnet.id,
    );
  });

  it('keeps the demo model on a server without an AI provider', () => {
    const demo = describeModel('mock', 'mock', true);
    expect(routeModel({ message: 'why?', kind: 'conversation' }, [demo])?.reason).toBe(
      'Demo model',
    );
  });
});
