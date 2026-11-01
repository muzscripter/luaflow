'use client';

import type { InsightMetricId } from '@luaflow/contracts';
import Link from 'next/link';
import { ChartFrame } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { useExperience } from '../experience-context';
import {
  AnalyticsGate,
  DailyMetricsTable,
  GameFilterBar,
  GameFilters,
  InsightsStatus,
  HoursPlayedKpi,
  MetricKpis,
  MetricTrend,
  useGameInsights,
} from '../game-metrics';
import { SectionPage } from '../section';
import { FirstMinutes } from '../first-minutes';

const METRICS: InsightMetricId[] = [
  'DailyActiveUsers',
  'PeakConcurrentPlayers',
  'ForwardD1Retention',
  'ForwardD7Retention',
  'ForwardD30Retention',
  'AverageSessionLengthMinutes',
  'AveragePlayTimeMinutesPerDAU',
];

export function EngagementPage() {
  return (
    <GameFilters>
      <Engagement />
    </GameFilters>
  );
}

/** Who comes back and for how long, from Roblox's daily engagement metrics. */
function Engagement() {
  const { data } = useGameInsights();
  const { href } = useExperience();
  return (
    <SectionPage
      title="Engagement"
      analyticsGated
      description="Daily and peak players, day 1, 7 and 30 retention, and time in game, as Roblox reports them."
      filters={<GameFilterBar right={<InsightsStatus data={data} />} />}
    >
      <AnalyticsGate>
        <MetricKpis
          metrics={METRICS}
          extra={<HoursPlayedKpi />}
          minTileWidth="10rem"
          maxColumns={4}
        />
        <div className="grid gap-6 xl:grid-cols-2">
          <MetricTrend metrics={['DailyActiveUsers']} kind="area" height={240} />
          <MetricTrend metrics={['PeakConcurrentPlayers']} kind="area" height={240} />
        </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <MetricTrend
            metrics={['ForwardD1Retention', 'ForwardD7Retention', 'ForwardD30Retention']}
            title="Retention"
            subtitle="Share of a day’s new players who came back 1, 7 and 30 days later. Day 30 trails by a month, so it needs a long range."
          />
          <MetricTrend
            metrics={['AverageSessionLengthMinutes', 'AveragePlayTimeMinutesPerDAU']}
            title="Time in game"
            subtitle="Minutes per session, and minutes per daily player across all their sessions."
          />
        </div>
        <FirstMinutes />
        <ChartFrame
          title="Retention by cohort"
          subtitle="Each day’s new players, followed day by day."
          state="unavailable"
          stateTitle="Needs player events from the shipLua SDK"
          stateDetail="Roblox reports retention as one number per day, not per cohort, so this table fills in once your game sends sessions through the SDK."
          stateAction={
            <Button asChild variant="secondary" size="sm">
              <Link href={href('integration')}>Set up the SDK</Link>
            </Button>
          }
          height={140}
        >
          {null}
        </ChartFrame>
        <DailyMetricsTable id="engagement-daily" metrics={METRICS} />
      </AnalyticsGate>
    </SectionPage>
  );
}
