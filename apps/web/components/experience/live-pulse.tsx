'use client';

import { Activity } from 'lucide-react';
import { useMemo } from 'react';
import { useLiveStats } from '@/components/app/game-cards';
import { useOrg } from '@/components/app/org-context';
import { ChartFrame, TrendChart } from '@/components/dash';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatNumber } from '@/lib/format';
import { useReleaseImpact } from '@/lib/insights';
import { buildPulse, latestShipped, sinceUpdate } from '@/lib/live-pulse';
import { useMarketIntel, useTrackMarketGame } from '@/lib/market';
import { useReleases } from '@/lib/work';
import { useExperience } from './experience-context';

const hourFmt = new Intl.DateTimeFormat('en', {
  weekday: 'short',
  hour: 'numeric',
});
const dayFmt = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

/**
 * Players-now over the last week (hourly) or month (daily), from Market's stored Roblox readings,
 * with a dashed line where an update shipped and "since update" from the release impact.
 */
export function LivePulse({ height = 200 }: { height?: number }) {
  const { org, csrfToken, can } = useOrg();
  const { project } = useExperience();
  const toast = useToast();
  const universeId = project.robloxUniverseId;
  const intel = useMarketIntel(universeId ?? '');
  const live = useLiveStats(org.id);
  const stats = live.data?.items.find((item) => item.projectId === project.id);
  const releases = (useReleases(org.id).data ?? []).filter((r) => r.projectId === project.id);
  const latest = latestShipped(releases);
  const impact = useReleaseImpact(org.id, latest?.id ?? '', Boolean(latest));
  const track = useTrackMarketGame(org.id, csrfToken);

  const pulse = useMemo(
    () =>
      buildPulse({
        hourly: intel.data?.hourly ?? [],
        daily: intel.data?.daily ?? [],
        now:
          stats?.playing !== null && stats?.playing !== undefined && live.dataUpdatedAt
            ? { at: new Date(live.dataUpdatedAt).toISOString(), playing: stats.playing }
            : null,
        releases,
        robloxUpdates: (intel.data?.milestones ?? [])
          .filter((m) => m.kind === 'updated')
          .map((m) => m.at),
      }),
    [intel.data, stats?.playing, live.dataUpdatedAt, releases],
  );
  const since = sinceUpdate(impact.data);
  const notTracked = intel.error instanceof ApiError && intel.error.status === 404;

  const state = !universeId
    ? 'unavailable'
    : intel.isPending
      ? 'loading'
      : notTracked || (!intel.isError && pulse.points.length < 2)
        ? 'empty'
        : intel.isError
          ? 'error'
          : 'ready';

  return (
    <ChartFrame
      askTitle="Live pulse"
      title={
        <span className="flex items-center gap-2">
          <Activity aria-hidden className="size-3.5 text-brand" />
          Live pulse
          {intel.data?.isDemo ? <DemoDataBadge /> : null}
        </span>
      }
      subtitle={
        pulse.grain === 'hour'
          ? 'Players in the game, hour by hour this week. Dashed lines are updates.'
          : 'Average players each day. Dashed lines are updates.'
      }
      toolbar={
        since ? (
          <span
            className={cn(
              'rounded-sm px-1.5 py-0.5 text-2xs font-medium tabular-nums',
              since.tone === 'good'
                ? 'bg-ok/10 text-ok'
                : since.tone === 'bad'
                  ? 'bg-danger/10 text-danger'
                  : 'bg-surface-2 text-fg-2',
            )}
            title="Roblox's numbers for the days after the update against the days before. Timing, not proof."
          >
            {since.text}
          </span>
        ) : stats?.playing !== null && stats?.playing !== undefined ? (
          <span className="text-2xs text-fg-3 tabular-nums">
            {formatNumber(stats.playing)} playing now
          </span>
        ) : null
      }
      height={height}
      state={state}
      stateTitle={
        !universeId
          ? 'Link the Roblox game first'
          : notTracked
            ? 'shipLua is not recording this game’s player count yet'
            : 'The first readings are on their way'
      }
      stateDetail={
        !universeId
          ? 'Settings → Roblox game tells shipLua which game this is.'
          : notTracked
            ? 'Start recording and a reading lands every few minutes. The line fills in over the next hours.'
            : intel.isError
              ? 'shipLua’s own request failed, not Roblox. It tries again shortly.'
              : 'Readings come in every few minutes; the line needs two.'
      }
      stateAction={
        notTracked && stats?.url && can('analytics.read') ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={track.isPending}
            onClick={() =>
              track.mutate(stats.url, {
                onSuccess: () => void intel.refetch(),
                onError: (error) =>
                  toast({
                    title: 'Recording did not start',
                    description: error instanceof ApiError ? error.body.message : 'Try again.',
                  }),
              })
            }
          >
            Start recording
          </Button>
        ) : undefined
      }
      table={{
        caption: 'Players by time',
        columns: [
          { id: 'when', header: pulse.grain === 'hour' ? 'Hour' : 'Day' },
          { id: 'players', header: 'Players', numeric: true },
        ],
        rows: pulse.points.slice(-48).map((p) => ({
          id: p.date,
          cells: {
            when: (pulse.grain === 'hour' ? hourFmt : dayFmt).format(new Date(p.date)),
            players: formatNumber(p.value),
          },
        })),
      }}
    >
      <TrendChart
        series={[{ id: 'playing', label: 'Players', points: pulse.points }]}
        kind="area"
        markers={pulse.markers}
        dateFormat={(d) => (pulse.grain === 'hour' ? hourFmt : dayFmt).format(new Date(d))}
        label="Players in the game over time, with update markers"
      />
    </ChartFrame>
  );
}
