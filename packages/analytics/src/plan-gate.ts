import type { TransactionClient } from '@luaflow/db';

/**
 * The plan's count limits on funnels and A/B tests, enforced where they are created. Implemented
 * by FeatureLimits in @luaflow/billing; analytics only supplies the count for the cap's scope.
 */
export interface PlanFeatureGate {
  assertCanAdd(
    tx: TransactionClient,
    input: {
      orgId: string;
      feature: 'funnels' | 'experiments';
      count: (per: 'studio' | 'game') => Promise<number>;
    },
  ): Promise<void>;
}
