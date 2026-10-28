import { describe, expect, it } from 'vitest';
import { planResetDecision } from './plan-reset.js';

describe('plan reset', () => {
  it('clears a local plan when Stripe has no subscription, and leaves a Stripe subscription alone', () => {
    expect(planResetDecision(null)).toEqual({ clearComp: true, clearPaidPlan: true });
    expect(planResetDecision('sub_123')).toEqual({ clearComp: true, clearPaidPlan: false });
  });
});
