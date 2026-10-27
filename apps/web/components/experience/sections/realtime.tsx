'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LiveEvents } from '@/components/analytics/live-events';
import { useOrg } from '@/components/app/org-context';
import { useLiveStats } from '@/components/app/game-cards';
import { ChartFrame, Kpi, KpiRow, TrendChart } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { formatMetric } from '@/lib/insights';
import { useSdkStatus } from '@/lib/sdk-setup';
import { useExperience } from '../experience-context';
import { useGameInsights } from '../game-metrics';
import { SectionPage } from '../section';

interface Sample {
  date: string;
  value: number;
}

const time = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });

/**
 * What is happening now: Roblox's public live player count, read every minute, and a line of
 * the readings taken while this page is open, then the SDK's live event stream once it is set up.
 */
export function RealtimePage() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const live = useLiveStats(org.id);
  const stats = live.data?.items.find((item) => item.projectId === project.id);
  const { metric } = useGameInsights();
  const dau = metric('DailyActiveUsers');
  const lastDay = dau?.points.at(-1);
  const [samples, setSamples] = useState<Sample[]>([]);
  const sdkStage = useSdkStatus(org.id, project.id).data?.stage;
  // ShipLua's own request failed: say so, rather than blaming Roblox for a missing count.
  const failed = live.isError && !live.data;

  // One reading per refetch; the page keeps the last hour of them.
  useEffect(() => {
    const playing = stats?.playing;
    if (playing === null || playing === undefined || !live.dataUpdatedAt) return;
    const at = new Date(live.dataUpdatedAt).toISOString();
    setSamples((list) =>
      list.at(-1)?.date === at ? list : [...list, { date: at, value: playing }].slice(-60),
    );
  }, [stats?.playing, live.dataUpdatedAt]);

  return (
    <SectionPage
      title="Realtime"
      description="Players in your game right now, from Roblox’s public count, read every minute."
      actions={
        <span className="flex items-center gap-2 text-2xs text-fg-3">
          <StatusDot tone={failed ? 'danger' : live.isFetching ? 'accent' : 'ok'} pulse={!failed} />
          {failed
            ? 'Couldn’t reach ShipLua'
            : live.dataUpdatedAt
              ? `Updated ${time.format(live.dataUpdatedAt)}`
              : 'Reading Roblox'}
        </span>
      }
    >
      <KpiRow label="Live numbers">
        <Kpi
          label="Playing now"
          value={stats?.playing?.toLocaleString('en') ?? '—'}
          state={
            failed
              ? 'error'
              : live.isPending
                ? 'loading'
                : (stats?.playing ?? null) === null
                  ? 'unavailable'
                  : 'ready'
          }
          stateText={
            failed
              ? 'ShipLua’s request failed'
              : project.robloxUniverseId
                ? 'Roblox did not return a count'
                : 'Link the universe'
          }
        />
        <Kpi
          label="Visits, all time"
          value={stats?.visits?.toLocaleString('en') ?? '—'}
          state={
            failed
              ? 'error'
              : live.isPending
                ? 'loading'
                : (stats?.visits ?? null) === null
                  ? 'unavailable'
                  : 'ready'
          }
          stateText={failed ? 'ShipLua’s request failed' : 'Roblox did not return visits'}
        />
        <Kpi
          label="Daily active users, latest day"
          value={lastDay ? formatMetric('count', lastDay.value) : '—'}
          hint={lastDay ? `Roblox’s figure for ${lastDay.date}` : undefined}
          tentative={Boolean(lastDay?.status && lastDay.status !== 'Valid')}
          state={lastDay ? 'ready' : 'unavailable'}
          stateText="Needs Roblox analytics"
        />
      </KpiRow>
      <ChartFrame
        title="Playing now, while this page is open"
        subtitle="One reading a minute. Leave the page open to build the line."
        height={samples.length < 2 ? 96 : 240}
        state={failed && samples.length < 2 ? 'error' : samples.length < 2 ? 'empty' : 'ready'}
        stateTitle={
          failed
            ? 'The live count could not be loaded'
            : samples.length === 0
              ? 'Waiting for the first reading'
              : 'Next reading in about a minute'
        }
        stateDetail={
          failed
            ? 'ShipLua’s own request failed, not Roblox. It tries again every minute.'
            : 'Roblox publishes the live count; ShipLua does not store it between visits.'
        }
      >
        <TrendChart
          series={[{ id: 'playing', label: 'Playing now', points: samples }]}
          kind="area"
          dateFormat={(date) => time.format(new Date(date))}
          label="Players online by minute"
        />
      </ChartFrame>
      {sdkStage && sdkStage !== 'no_key' ? (
        <section aria-labelledby="live-events" className="space-y-3">
          <h2 id="live-events" className="text-sm font-medium text-fg">
            Live events from the ShipLua SDK
          </h2>
          <LiveEvents projectId={project.id} />
        </section>
      ) : (
        <ChartFrame
          title="Live events"
          subtitle="Sessions, purchases and custom events as your servers send them."
          state="unavailable"
          stateTitle="Needs the ShipLua SDK in your game"
          stateDetail="Roblox does not stream events to outside tools. Add the SDK to your server scripts and events appear here as they arrive."
          stateAction={
            <Button asChild variant="secondary" size="sm">
              <Link href={href('integration')}>Set up the SDK</Link>
            </Button>
          }
          height={140}
        >
          {null}
        </ChartFrame>
      )}
    </SectionPage>
  );
}
