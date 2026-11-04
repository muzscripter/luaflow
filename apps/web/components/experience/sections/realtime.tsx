'use client';

import Link from 'next/link';
import { LiveEvents } from '@/components/analytics/live-events';
import { useOrg } from '@/components/app/org-context';
import { useLiveStats } from '@/components/app/game-cards';
import { AnimatedNumber, ChartFrame, Kpi, KpiRow } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { StatusDot } from '@/components/ui/misc';
import { formatMetric } from '@/lib/insights';
import { useSdkStatus } from '@/lib/sdk-setup';
import { useExperience } from '../experience-context';
import { LivePulse } from '../live-pulse';
import { dayBeforeChange } from '@/lib/game-metrics';
import { useGameInsights } from '../game-metrics';
import { SectionPage } from '../section';

const time = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' });

/**
 * What is happening now: Roblox's public live player count, read every minute, the live pulse
 * from Market's stored readings with update markers, then the SDK's live event stream.
 */
export function RealtimePage() {
  const { org } = useOrg();
  const { project, href } = useExperience();
  const live = useLiveStats(org.id);
  const stats = live.data?.items.find((item) => item.projectId === project.id);
  const { metric } = useGameInsights();
  const dau = metric('DailyActiveUsers');
  const lastDay = dau?.points.at(-1);
  const sdkStage = useSdkStatus(org.id, project.id).data?.stage;
  // shipLua's own request failed: say so, rather than blaming Roblox for a missing count.
  const failed = live.isError && !live.data;

  return (
    <SectionPage
      title="Realtime"
      description="Players in your game right now, from Roblox’s public count, read every minute."
      actions={
        <span className="flex items-center gap-2 text-2xs text-fg-3">
          <StatusDot tone={failed ? 'danger' : live.isFetching ? 'accent' : 'ok'} pulse={!failed} />
          {failed
            ? 'Couldn’t reach shipLua'
            : live.dataUpdatedAt
              ? `Updated ${time.format(live.dataUpdatedAt)}`
              : 'Reading Roblox'}
        </span>
      }
    >
      <KpiRow label="Live numbers">
        <Kpi
          label="Playing now"
          value={
            stats?.playing !== null && stats?.playing !== undefined ? (
              <AnimatedNumber value={stats.playing} />
            ) : (
              '—'
            )
          }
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
              ? 'shipLua’s request failed'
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
          stateText={failed ? 'shipLua’s request failed' : 'Roblox did not return visits'}
        />
        <Kpi
          label="Daily active users, latest day"
          value={lastDay ? formatMetric('count', lastDay.value) : '—'}
          delta={{
            value: dayBeforeChange(dau?.points ?? []),
            better: 'higher',
            period: 'the day before',
            needsData: true,
          }}
          hint={lastDay ? `Roblox’s figure for ${lastDay.date}` : undefined}
          tentative={Boolean(lastDay?.status && lastDay.status !== 'Valid')}
          state={lastDay ? 'ready' : 'unavailable'}
          stateText="Needs Roblox analytics"
        />
      </KpiRow>
      <LivePulse height={240} />
      {sdkStage && sdkStage !== 'no_key' ? (
        <section aria-labelledby="live-events" className="space-y-3">
          <h2 id="live-events" className="text-sm font-medium text-fg">
            Live events from the shipLua SDK
          </h2>
          <LiveEvents projectId={project.id} />
        </section>
      ) : (
        <ChartFrame
          title="Live events"
          subtitle="Sessions, purchases and custom events as your servers send them."
          state="unavailable"
          stateTitle="Needs the shipLua SDK in your game"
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
