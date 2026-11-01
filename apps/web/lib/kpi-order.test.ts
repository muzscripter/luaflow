import { INSIGHT_METRICS } from '@luaflow/contracts';
import { expect, it } from 'vitest';
import { inKpiOrder, KPI_ORDER } from './kpi-order';

it('places every metric, in the order Players, Came back, Play time, Revenue, Crashes', () => {
  expect([...KPI_ORDER].sort()).toEqual([...INSIGHT_METRICS].sort());
  expect(
    inKpiOrder(['ClientCrashRate15m', 'DailyRevenue', 'ForwardD1Retention', 'DailyActiveUsers']),
  ).toEqual(['DailyActiveUsers', 'ForwardD1Retention', 'DailyRevenue', 'ClientCrashRate15m']);
});
