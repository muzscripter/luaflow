import { describe, expect, it } from 'vitest';
import { planAllowsModel } from './model-access.js';
import { describeModel } from './model-roster.js';

const ids = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-1'];
const options = ids.map((id) => describeModel(id, 'anthropic', false));

describe('hosted agent model entitlements', () => {
  it.each([
    ['FREE', [true, false, false, false]],
    ['CREATOR', [true, true, false, false]],
    ['STUDIO', [true, true, true, true]],
    ['STUDIO_PRO', [true, true, true, true]],
  ] as const)('%s allows only its roster tiers', (plan, expected) => {
    expect(options.map((o) => planAllowsModel({ plan, unrestricted: false }, o))).toEqual(expected);
  });

  it('lets staff and beta-tester studios keep every model', () => {
    expect(options.every((o) => planAllowsModel({ plan: 'FREE', unrestricted: true }, o))).toBe(
      true,
    );
  });

  it('places a new model id by its roster tier rather than blocking it', () => {
    const next = describeModel('claude-haiku-6', 'anthropic', false);
    expect(planAllowsModel({ plan: 'FREE', unrestricted: false }, next)).toBe(true);
  });

  it('offers no hosted model when the plan has no hosted AI, unless the studio is exempt', () => {
    expect(
      options.some((o) =>
        planAllowsModel({ plan: 'FREE', unrestricted: false, hostedAi: false }, o),
      ),
    ).toBe(false);
    expect(
      options.every((o) =>
        planAllowsModel({ plan: 'FREE', unrestricted: true, hostedAi: false }, o),
      ),
    ).toBe(true);
  });

  it('keeps demo output available', () => {
    const mock = describeModel('mock-agent', 'mock', true);
    expect(planAllowsModel({ plan: 'FREE', unrestricted: false }, mock)).toBe(true);
  });
});
