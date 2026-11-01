import type { BillingPlanId, HostedTier } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { planAllowsModel } from './model-access.js';
import { describeModel } from './model-roster.js';

const ids = ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-1'];
const options = ids.map((id) => describeModel(id, 'anthropic', false));

/** The plan defaults in @luaflow/billing ai-access.ts (overridable with AI_PLAN_TERMS). */
const TIERS: Record<BillingPlanId, HostedTier[]> = {
  FREE: ['lite'],
  CREATOR: ['lite', 'plus'],
  STUDIO: ['lite', 'plus', 'max'],
  STUDIO_PRO: ['lite', 'plus', 'max'],
};
const access = (plan: BillingPlanId, unrestricted = false) => ({
  plan,
  tiers: TIERS[plan],
  unrestricted,
});

describe('hosted agent model entitlements', () => {
  it('names models by shipLua tier: Haiku Lite, Sonnet Plus, Opus and Fable Max', () => {
    expect(options.map((o) => o.hostedTier)).toEqual(['lite', 'plus', 'max', 'max']);
  });

  it.each([
    ['FREE', [true, false, false, false]],
    ['CREATOR', [true, true, false, false]],
    ['STUDIO', [true, true, true, true]],
    ['STUDIO_PRO', [true, true, true, true]],
  ] as const)('%s allows only its tiers', (plan, expected) => {
    expect(options.map((o) => planAllowsModel(access(plan), o))).toEqual(expected);
  });

  it('follows the plan terms, so a plan can be given another tier from config', () => {
    const sonnet = options[1]!;
    expect(
      planAllowsModel({ plan: 'FREE', tiers: ['lite', 'plus'], unrestricted: false }, sonnet),
    ).toBe(true);
  });

  it('lets staff and beta-tester studios keep every model', () => {
    expect(options.every((o) => planAllowsModel(access('FREE', true), o))).toBe(true);
  });

  it('places a new model id by its family, or by the server tier override', () => {
    const next = describeModel('claude-haiku-6', 'anthropic', false);
    expect(planAllowsModel(access('FREE'), next)).toBe(true);
    // e.g. an open model served later: unknown ids are Plus unless the server places them.
    const open = describeModel('hf/qwen-coder-32b', 'anthropic', false);
    expect(open.hostedTier).toBe('plus');
    const placed = describeModel('hf/qwen-coder-32b', 'anthropic', false, 'lite');
    expect(planAllowsModel(access('FREE'), placed)).toBe(true);
  });

  it('keeps demo output available', () => {
    const mock = describeModel('mock-agent', 'mock', true);
    expect(planAllowsModel(access('FREE'), mock)).toBe(true);
  });
});
