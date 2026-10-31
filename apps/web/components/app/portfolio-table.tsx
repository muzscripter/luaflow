'use client';

import { gameDisplayName, type ProjectDto, type ProjectLiveStats } from '@luaflow/contracts';
import Link from 'next/link';
import { useMemo } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DataTable } from '@/components/dash/data-table';
import { dataTableColumns } from '@/components/dash/data-table-features';
import { GameIcon } from '@/components/experience/game-icon';
import { DemoDataBadge } from '@/components/states';
import { StatusDot } from '@/components/ui/misc';
import { SEVERITIES, SeverityBadge } from '@/components/ui/severity';
import { timeAgo } from '@/lib/format';
import { GameContextMenu } from './game-context-menu';
import { useLiveStats } from './game-cards';

interface Row {
  project: ProjectDto;
  stats: ProjectLiveStats | undefined;
}

const whole = new Intl.NumberFormat('en');
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const DASH = <span className="text-fg-4">—</span>;

const col = dataTableColumns<Row>();

/**
 * The studio's games as one sortable table: Roblox's public numbers (players now, visits, likes,
 * favorites) and the latest code review. Busiest first. A game without a linked universe says so
 * instead of showing zeros.
 */
export function PortfolioTable({ projects }: { projects: ProjectDto[] }) {
  const { org, href } = useOrg();
  const live = useLiveStats(org.id);
  const rows = useMemo(() => {
    const stats = new Map((live.data?.items ?? []).map((item) => [item.projectId, item]));
    return projects.map((project) => ({ project, stats: stats.get(project.id) }));
  }, [projects, live.data]);

  const columns = useMemo(
    () =>
      col.columns([
        col.accessor((row) => row.project.name, {
          id: 'game',
          header: 'Game',
          cell: ({ row }) => (
            <GameContextMenu project={row.original.project}>
              <Link
                href={href(`/experiences/${row.original.project.id}`)}
                className="flex min-w-0 items-center gap-2.5 text-fg hover:underline"
              >
                <GameIcon project={row.original.project} className="size-6" />
                <span className="truncate font-medium">
                  {gameDisplayName(row.original.project, row.original.stats?.name)}
                </span>
              </Link>
            </GameContextMenu>
          ),
        }),
        col.accessor((row) => row.stats?.playing ?? null, {
          id: 'playing',
          header: 'Playing now',
          meta: { numeric: true },
          cell: ({ row, getValue }) => {
            const value = getValue();
            if (!row.original.project.robloxUniverseId)
              return <span className="text-2xs text-fg-4">No universe linked</span>;
            if (value === null) return DASH;
            return (
              <span className="inline-flex items-center gap-1.5">
                {value > 0 ? <StatusDot tone="ok" pulse /> : null}
                {whole.format(value)}
              </span>
            );
          },
        }),
        col.accessor((row) => row.stats?.visits ?? null, {
          id: 'visits',
          header: 'Visits',
          meta: { numeric: true },
          cell: ({ getValue }) => {
            const value = getValue();
            return value === null ? DASH : compact.format(value);
          },
        }),
        col.accessor((row) => row.stats?.likeRatio ?? null, {
          id: 'likes',
          header: 'Likes',
          meta: { numeric: true },
          cell: ({ getValue }) => {
            const value = getValue();
            return value === null ? DASH : `${Math.round(value * 100)}%`;
          },
        }),
        col.accessor((row) => row.stats?.favorites ?? null, {
          id: 'favorites',
          header: 'Favorites',
          meta: { numeric: true },
          cell: ({ getValue }) => {
            const value = getValue();
            return value === null ? DASH : compact.format(value);
          },
        }),
        col.accessor((row) => SEVERITIES.findIndex((s) => row.project.openFindings[s] > 0), {
          id: 'review',
          header: 'Code review',
          cell: ({ row }) => {
            const project = row.original.project;
            const worst = SEVERITIES.find((s) => project.openFindings[s] > 0);
            if (worst) return <SeverityBadge severity={worst} />;
            if (project.lastAudit?.finishedAt)
              return (
                <span className="text-fg-3">
                  All clear, {timeAgo(project.lastAudit.finishedAt)}
                </span>
              );
            return <span className="text-fg-4">Not reviewed</span>;
          },
        }),
      ]),
    [href],
  );

  return (
    <DataTable
      id="studio-games"
      label="Games"
      searchable={projects.length > 8}
      columns={columns}
      data={rows}
      getRowId={(row) => row.project.id}
      defaultSorting={[{ id: 'playing', desc: true }]}
      defaultPageSize={10}
      toolbar={live.data?.isDemo ? <DemoDataBadge label="Sample numbers" /> : undefined}
      state={rows.length === 0 ? 'empty' : 'ready'}
      stateTitle="No games yet"
    />
  );
}
