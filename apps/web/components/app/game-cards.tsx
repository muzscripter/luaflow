'use client';

import type { ReactNode } from 'react';

import {
  discoveryText,
  gameDisplayName,
  discoveryUrl,
  type ProjectDto,
  type ProjectLiveStats,
  type ProjectsLiveResponse,
} from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { GameContextMenu } from './game-context-menu';
import { SEVERITIES, SeverityBadge } from '@/components/ui/severity';
import { apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('en');

/** Public Roblox numbers for linked experiences. Refreshed every minute, like the server cache. */
export function useLiveStats(orgId: string) {
  return useQuery({
    queryKey: ['orgs', orgId, 'projects', 'live'],
    queryFn: () => apiFetch<ProjectsLiveResponse>(`/orgs/${orgId}/projects/live`),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

/**
 * The studio's games as pictures with their live player counts: the first thing a studio lead
 * wants to see. Numbers are Roblox's public counts; nothing here is estimated.
 */
export function GameCards({
  projects,
  limit,
  nextSlot,
}: {
  projects: ProjectDto[];
  limit?: number;
  nextSlot?: ReactNode;
}) {
  const { org } = useOrg();
  const live = useLiveStats(org.id);
  const stats = new Map((live.data?.items ?? []).map((item) => [item.projectId, item]));
  // Busiest games first; games without numbers keep their order after them.
  const sorted = [...projects].sort(
    (a, b) => (stats.get(b.id)?.playing ?? -1) - (stats.get(a.id)?.playing ?? -1),
  );
  const shown = limit ? sorted.slice(0, limit) : sorted;
  return (
    <ul
      className={cn(
        'grid gap-3',
        'grid-cols-1 sm:grid-cols-2',
        shown.length >= 3 && 'lg:grid-cols-3',
      )}
    >
      {shown.map((project) => (
        <GameContextMenu key={project.id} project={project}>
          <li className="flex">
            <GameCard
              project={project}
              stats={stats.get(project.id)}
              loading={live.isPending}
              demo={live.data?.isDemo ?? false}
            />
          </li>
        </GameContextMenu>
      ))}
      {nextSlot ? <li>{nextSlot}</li> : null}
    </ul>
  );
}

function GameCard({
  project,
  stats,
  loading,
  demo,
}: {
  project: ProjectDto;
  stats: ProjectLiveStats | undefined;
  loading: boolean;
  demo: boolean;
}) {
  const { href } = useOrg();
  const worst = SEVERITIES.find((s) => project.openFindings[s] > 0);
  const linked = Boolean(project.robloxUniverseId);
  const name = gameDisplayName(project, stats?.name);
  const discoveryLink = project.discovery ? discoveryUrl(project.robloxUniverseId) : null;
  return (
    <div className="group relative flex w-full flex-col overflow-hidden rounded-lg bg-surface hairline">
      <Link
        href={href(`/experiences/${project.id}`)}
        className="flex flex-1 flex-col outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset"
      >
        <div className="relative aspect-[16/9] overflow-hidden bg-surface-2">
          {stats?.thumbnailUrl ? (
            // Roblox CDN pictures; next/image would proxy them through the web server for nothing.
            <img
              src={stats.thumbnailUrl}
              alt=""
              loading="lazy"
              className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <span
              aria-hidden
              className="flex size-full items-center justify-center text-5xl font-semibold tracking-tight text-fg-4"
            >
              {name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/90 via-black/50 to-transparent"
          />
          <div className="absolute top-2.5 left-2.5 flex gap-1.5">
            {worst ? (
              <SeverityBadge severity={worst} className="bg-black/70" />
            ) : project.lastAudit ? (
              <Pill>All clear</Pill>
            ) : (
              <Pill>Not reviewed</Pill>
            )}
            {demo && stats ? <Pill>Sample numbers</Pill> : null}
          </div>
          <div className="absolute inset-x-3 bottom-3">
            <p className="truncate text-base font-semibold tracking-tight text-white">{name}</p>
            <p className="truncate text-xs text-white/60">
              {project.lastAudit?.finishedAt
                ? `Reviewed ${timeAgo(project.lastAudit.finishedAt)}`
                : 'No code review yet'}
            </p>
          </div>
        </div>
        <dl className="grid flex-1 grid-cols-2 divide-x divide-line border-t border-line">
          {linked ? (
            <>
              <Stat
                label="Playing now"
                value={stats?.playing}
                loading={loading}
                live={(stats?.playing ?? 0) > 0}
              />
              <Stat label="Total visits" value={stats?.visits} loading={loading} compactValue />
            </>
          ) : (
            <div className="col-span-2 flex min-h-[65px] items-center px-3 text-xs text-fg-3">
              Add the universe ID to see live players.
            </div>
          )}
        </dl>
      </Link>
      {project.discovery ? (
        <p className="flex items-center gap-1.5 border-t border-line px-3 py-2 text-2xs text-fg-3">
          <span className="truncate">
            {discoveryText(project.discovery)} · {timeAgo(project.discovery.at)}
          </span>
          {discoveryLink ? (
            <a
              href={discoveryLink}
              target="_blank"
              rel="noreferrer"
              className="ml-auto shrink-0 text-fg-2 underline-offset-4 hover:underline"
            >
              Creator Hub
            </a>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

function Pill({ children }: { children: string }) {
  return (
    <span className="inline-flex h-5 items-center rounded-sm bg-black/70 px-1.5 text-2xs font-medium text-white/80">
      {children}
    </span>
  );
}

function Stat({
  label,
  value,
  loading,
  live,
  compactValue,
}: {
  label: string;
  value: number | null | undefined;
  loading: boolean;
  live?: boolean;
  compactValue?: boolean;
}) {
  return (
    <div className="px-3 py-2.5">
      <dt className="flex items-center gap-1.5 text-2xs text-fg-3">
        {live ? (
          <span aria-hidden className="size-1.5 animate-pulse-dot rounded-full bg-ok" />
        ) : null}
        {label}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tracking-tight text-fg tabular-nums">
        {value === null || value === undefined ? (
          <span className="text-fg-4" title={loading ? 'Loading' : 'Roblox did not answer'}>
            {loading ? '…' : '—'}
          </span>
        ) : compactValue ? (
          compact.format(value)
        ) : (
          whole.format(value)
        )}
      </dd>
    </div>
  );
}
