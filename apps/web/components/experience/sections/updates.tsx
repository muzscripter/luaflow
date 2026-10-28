'use client';

import type { InsightMetricDto, UpdateTimingDto } from '@luaflow/contracts';
import { ArrowDownRight, ArrowUpRight, CalendarClock, Minus, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { AskAiButton } from '@/components/ai/ask-button';
import { useOrg } from '@/components/app/org-context';
import { QueryState } from '@/components/app/query-state';
import { EmptyState } from '@/components/states';
import { CopyBlock } from '@/components/ui/copy-field';
import { CollapsiblePanel } from '@/components/ui/collapsible-panel';
import { Panel, Tag } from '@/components/ui/misc';
import { DraftList, gameUpdate, useTaskDrafts } from '@/components/work/task-drafts';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { formatMetric } from '@/lib/insights';
import { useEvents } from '@/lib/liveops';
import { WEEKDAY_SHORT, agentUpdatePrompt, useUpdateTiming, utcSlot } from '@/lib/update-planner';
import { formatDay, useReleases } from '@/lib/work';
import { useExperience } from '../experience-context';
import { useGameInsights } from '../game-metrics';
import { SectionPage } from '../section';

const PLAN =
  'Plan the next update for this game. Look at what improved and what slipped, what players ask for, what the playbook says fits, what is already planned and when our players are on. Then propose the update: fixes, quality of life, settings, new content or features that fit, codes if we have a codes system, a lead-up event so players sign up ahead, and when to ship.';

/** Proposed rename for the old “Guidance” / “General default” chip: clearer that the hour is not from this game. */
const CONFIDENCE_LABEL: Record<UpdateTimingDto['confidence'], string> = {
  measured: 'Measured',
  thin: 'Thin data',
  none: 'Not measured',
};

/**
 * Coordinator (formerly Update planner): how the game is doing, when its players are on, what the
 * AI proposed and what is already scheduled. Every plan here is a proposal until a person accepts it.
 */
export function UpdatesPage() {
  const { org, can } = useOrg();
  const { project } = useExperience();
  return (
    <SectionPage
      title="Coordinator"
      description="What to put in the next update and when to ship it, from this game’s own numbers and players. The AI proposes; you decide."
      actions={
        <AskAiButton question={PLAN} projectId={project.id} variant="brand" size="md">
          Plan the next update
        </AskAiButton>
      }
    >
      <ProposedUpdates />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <HowItsGoing />
        {can('analytics.read') ? <BestTime orgId={org.id} projectId={project.id} /> : null}
      </div>
      <ComingUp />
      <Panel
        title="Plan it inside Studio"
        description="Your own coding agent can read the place you have open and plan from what is really in it."
      >
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-fg-2 marker:text-fg-3">
          <li>
            Connect Roblox’s official Studio MCP and shipLua MCP to the same agent (
            <Link href="/docs/ai-tools" className="text-fg underline underline-offset-2">
              how
            </Link>
            ).
          </li>
          <li>
            Run the <span className="font-mono text-xs text-fg">plan_next_update</span> prompt (in
            Claude Code it is a slash command), or paste this:
          </li>
        </ol>
        <CopyBlock className="mt-3" value={agentUpdatePrompt(project.id)} label="Copy prompt" />
        <p className="mt-3 text-xs leading-5 text-fg-3">
          No agent? Press “Check this place” in the shipLua Studio plugin, so the Coordinator knows
          what the place contains. The agent reads the place but does not change it unless you ask.
        </p>
      </Panel>
    </SectionPage>
  );
}

/** Update plans the AI proposed for this game, waiting for someone who manages releases. */
function ProposedUpdates() {
  const { org } = useOrg();
  const { project } = useExperience();
  const drafts = useTaskDrafts(org.id);
  const items = (drafts.data ?? []).filter(
    (draft) => gameUpdate(draft) && draft.project?.id === project.id,
  );
  if (items.length === 0) return null;
  return (
    <CollapsiblePanel
      foldKey={`lf:proposals-folded:${org.id}:updates:${project.id}`}
      title={
        <span className="inline-flex items-center gap-2">
          <Sparkles aria-hidden className="size-3.5 text-brand" />
          Proposed updates
          <span className="text-fg-3 tabular-nums">{items.length}</span>
        </span>
      }
      description="Untick any step you do not want. Accepting creates the update, its tasks and the lead-up event. Minimize a card to keep the list short."
    >
      <DraftList items={items} />
    </CollapsiblePanel>
  );
}

/** The last 7 days against the 7 before, better first and worse called out. */
function HowItsGoing() {
  const { data, hasData } = useGameInsights();
  const moved = (data?.metrics ?? []).filter((metric) => metric.change !== null);
  const order = { worse: 0, better: 1, steady: 2, unknown: 3 } as const;
  return (
    <Panel
      title="How the game is doing"
      description="Last 7 days against the 7 before, from Roblox analytics."
    >
      {!hasData || moved.length === 0 ? (
        <p className="text-sm text-fg-3">
          No week-on-week numbers yet. Once shipLua has two weeks of Roblox analytics for this game,
          what improved and what slipped shows here.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {[...moved]
            .sort((a, b) => order[a.trend] - order[b.trend])
            .map((metric) => (
              <MetricLine key={metric.metric} metric={metric} />
            ))}
        </ul>
      )}
      {data?.isMock ? (
        <p className="mt-3 text-xs text-warn">
          Demo data: this game uses the demo Roblox connection.
        </p>
      ) : null}
    </Panel>
  );
}

function MetricLine({ metric }: { metric: InsightMetricDto }) {
  const Icon =
    metric.trend === 'better'
      ? metric.better === 'higher'
        ? ArrowUpRight
        : ArrowDownRight
      : metric.trend === 'worse'
        ? metric.better === 'higher'
          ? ArrowDownRight
          : ArrowUpRight
        : Minus;
  const change = metric.change === null ? null : Math.round(metric.change * 1000) / 10;
  return (
    <li className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <span className="min-w-0 text-sm text-fg">{metric.label}</span>
      <span className="flex shrink-0 items-baseline gap-2 text-sm tabular-nums">
        <span className="font-medium text-fg">{formatMetric(metric.unit, metric.recent)}</span>
        {change !== null ? (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 text-xs',
              metric.trend === 'better' && 'text-ok',
              metric.trend === 'worse' && 'text-warn',
              metric.trend !== 'better' && metric.trend !== 'worse' && 'text-fg-3',
            )}
          >
            <Icon aria-hidden className="size-3.5" />
            {change > 0 ? '+' : ''}
            {change}%
          </span>
        ) : null}
        {metric.tentative ? <Tag>Provisional</Tag> : null}
      </span>
    </li>
  );
}

/** When this game's players are on and when to go live, with where each part came from. */
function BestTime({ orgId, projectId }: { orgId: string; projectId: string }) {
  const timing = useUpdateTiming(orgId, projectId);
  return (
    <Panel
      title="Best time to ship"
      description="From when this game’s own players are on. Going live a little before the busiest hour lets players arrive to it."
    >
      <QueryState query={timing}>
        {(data) => (
          <div className="space-y-4">
            {data.recommended ? (
              <div className="rounded-md bg-bg-subtle p-3 hairline">
                <div className="flex flex-wrap items-center gap-2">
                  <CalendarClock aria-hidden className="size-4 text-brand" />
                  <span className="text-sm font-medium text-fg">
                    {utcSlot(data.recommended.weekday, data.recommended.hourUtc)}
                  </span>
                  <Tag className={cn(data.confidence !== 'measured' && 'text-warn')}>
                    {CONFIDENCE_LABEL[data.confidence]}
                  </Tag>
                </div>
                <p className="mt-1 text-xs text-fg-2">
                  Next: {formatDateTime(data.recommended.nextAt)} your time
                  {data.recommended.localLabel ? `, ${data.recommended.localLabel}` : ''}.
                </p>
                <p className="mt-1.5 text-xs leading-5 text-fg-3">{data.recommended.reason}</p>
              </div>
            ) : null}
            {data.heat ? <Heat heat={data.heat} peak={data.peak} /> : null}
            <Audience data={data} />
            <ul className="space-y-1 text-xs leading-5 text-fg-3">
              {data.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        )}
      </QueryState>
    </Panel>
  );
}

/** Average players by weekday and UTC hour; darker is busier. */
function Heat({ heat, peak }: { heat: number[][]; peak: UpdateTimingDto['peak'] }) {
  const max = Math.max(1, ...heat.flat());
  return (
    <figure>
      <figcaption className="mb-1.5 text-xs text-fg-3">
        Average players by hour (UTC), last 14 days
      </figcaption>
      <div
        role="img"
        aria-label={
          peak ? `Busiest: ${utcSlot(peak.weekday, peak.hourUtc)}` : 'Players by weekday and hour'
        }
        className="grid grid-cols-[2rem_repeat(24,minmax(0,1fr))] gap-px"
      >
        {heat.map((row, weekday) => (
          <div key={weekday} className="contents">
            <span className="pr-1 text-2xs leading-4 text-fg-3">{WEEKDAY_SHORT[weekday]}</span>
            {row.map((value, hour) => (
              <span
                key={hour}
                title={`${utcSlot(weekday, hour)}: ${value} players`}
                className={cn(
                  'h-4 rounded-[2px] bg-brand',
                  peak?.weekday === weekday && peak.hourUtc === hour && 'ring-1 ring-fg',
                )}
                style={{ opacity: 0.08 + 0.92 * (value / max) }}
              />
            ))}
          </div>
        ))}
        <span />
        {Array.from({ length: 24 }, (_, hour) => (
          <span key={hour} className="text-center text-2xs text-fg-4">
            {hour % 6 === 0 ? hour : ''}
          </span>
        ))}
      </div>
    </figure>
  );
}

function Audience({ data }: { data: UpdateTimingDto }) {
  if (data.countries.length === 0 && data.platforms.length === 0) return null;
  const list = (title: string, rows: UpdateTimingDto['countries']) =>
    rows.length === 0 ? null : (
      <div>
        <h3 className="text-xs font-medium text-fg-3">{title}</h3>
        <ul className="mt-1 space-y-1">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center gap-2 text-xs">
              <span className="w-24 shrink-0 truncate text-fg-2">{row.label}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                <span
                  className="block h-full rounded-full bg-brand"
                  style={{ width: `${Math.round(row.share * 100)}%` }}
                />
              </span>
              <span className="w-9 text-right text-fg tabular-nums">
                {Math.round(row.share * 100)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {list('Main countries', data.countries)}
      {list('Platforms', data.platforms)}
    </div>
  );
}

/** Releases and LiveOps events for this game that have not happened yet. */
function ComingUp() {
  const { org, href } = useOrg();
  const { project } = useExperience();
  const releases = (useReleases(org.id).data ?? []).filter(
    (release) =>
      release.projectId === project.id &&
      (release.status === 'PLANNED' || release.status === 'IN_PROGRESS'),
  );
  const now = Date.now();
  const events = (useEvents(org.id).data ?? []).filter(
    (event) => event.project?.id === project.id && Date.parse(event.endsAt) > now,
  );
  return (
    <Panel title="Coming up" description="Updates and events already planned for this game.">
      {releases.length === 0 && events.length === 0 ? (
        <EmptyState title="Nothing scheduled" icon={CalendarClock}>
          Ask the AI to plan the next update, or add an update yourself.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {releases.map((release) => (
            <li key={release.id} className="flex items-baseline justify-between gap-3 py-2">
              <Link
                href={href(`/updates/${release.id}`)}
                className="min-w-0 truncate text-sm text-fg hover:underline"
              >
                {release.name}
              </Link>
              <span className="shrink-0 text-xs text-fg-3">
                Update · {release.targetDate ? formatDay(release.targetDate) : 'No date'}
              </span>
            </li>
          ))}
          {events.map((event) => (
            <li key={event.id} className="flex items-baseline justify-between gap-3 py-2">
              <Link
                href={href(`/liveops/${event.id}`)}
                className="min-w-0 truncate text-sm text-fg hover:underline"
              >
                {event.name}
              </Link>
              <span className="shrink-0 text-xs text-fg-3">
                Event · {formatDateTime(event.startsAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
