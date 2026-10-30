'use client';

import type {
  AuditRunDto,
  InsightSignalDto,
  InsightsOverviewDto,
  ProjectDto,
} from '@luaflow/contracts';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { MonetizationTable } from '@/components/app/monetization-table';
import { PortfolioTable } from '@/components/app/portfolio-table';
import { RecentRuns } from '@/components/app/recent-runs';
import { DeltaBadge } from '@/components/dash';
import { DemoDataBadge, ErrorState, PermissionDeniedState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { errorMessage } from '@/lib/api-errors';
import { pickVitals } from '@/lib/home-questions';
import { formatMetric, insightKeys } from '@/lib/insights';
import { isApiError } from '@/lib/queries';
import { CardNote, Section, SectionLink } from './section';

/** Games on Home have at most this many numbers read; more games link to Insights. */
export const VITAL_GAMES = 5;

/**
 * Weekly Roblox numbers for the studio's linked games, from the same stored insights the
 * Insights page reads (one query per game, shared cache). Reading never starts a Roblox fetch.
 */
export function useGameVitals(orgId: string, projects: ProjectDto[], enabled: boolean) {
  const linked = projects.filter((p) => p.robloxUniverseId).slice(0, VITAL_GAMES);
  const results = useQueries({
    queries: linked.map((project) => ({
      queryKey: insightKeys.overview(orgId, project.id),
      queryFn: () =>
        apiFetch<InsightsOverviewDto>(`/orgs/${orgId}/insights?projectId=${project.id}`),
      enabled,
    })),
  });
  return {
    items: results.flatMap((result) => (result.data ? [result.data] : [])),
    pending: enabled && results.some((result) => result.isPending),
  };
}

/** Per game: players-a-day, day-1 retention and revenue, each with its change on last week. */
export function Vitals({ items }: { items: InsightsOverviewDto[] }) {
  const { href } = useOrg();
  return (
    <Section
      title="Key numbers this week"
      action={<SectionLink href={href('/analytics')}>Insights</SectionLink>}
    >
      {items.length === 0 ? (
        <CardNote>
          No weekly numbers yet. Connect Roblox analytics for a game and they show up here.
        </CardNote>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((game) => {
            const vitals = pickVitals(game.metrics);
            return (
              <li key={game.project.id} className="px-3 py-2.5">
                <p className="flex items-center gap-2 text-[13px]">
                  <Link
                    href={href(`/analytics?project=${game.project.id}`)}
                    className="truncate font-medium text-fg hover:underline"
                  >
                    {game.project.name}
                  </Link>
                  {game.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
                </p>
                {vitals.length === 0 ? (
                  <p className="mt-1 text-xs text-fg-3">
                    {game.availability.state === 'ready'
                      ? 'Roblox has not reported these numbers yet.'
                      : game.availability.detail}
                  </p>
                ) : (
                  <dl className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-3">
                    {vitals.map((metric) => (
                      <div key={metric.metric} className="min-w-0">
                        <dt className="truncate text-2xs text-fg-3">{metric.label}</dt>
                        <dd className="flex items-baseline gap-1.5 text-sm text-fg tabular-nums">
                          {formatMetric(metric.unit, metric.recent)}
                          <DeltaBadge
                            value={metric.change}
                            better={metric.better}
                            period="previous 7 days"
                          />
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

/** The studio's games with Roblox's public counts. */
export function GamesCard({ projects }: { projects: ProjectDto[] }) {
  const { href } = useOrg();
  if (projects.length === 0) return null;
  return (
    <Section
      title="Games"
      action={<SectionLink href={href('/experiences')}>All experiences</SectionLink>}
      flush
    >
      <div className="hidden md:block">
        <PortfolioTable projects={projects} />
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-lg bg-surface hairline md:hidden">
        {projects.map((project) => (
          <li key={project.id}>
            <Link
              href={href(`/experiences/${project.id}`)}
              className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-sm text-fg"
            >
              <span className="truncate">{project.name}</span>
              <ArrowRight className="size-3.5 shrink-0 text-fg-3" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * Purchase handling across games, from the latest code review of each (was the studio
 * Monetization page). Catalog prices and revenue live on each game's Monetization page.
 */
export function MonetizationCard({ projects }: { projects: ProjectDto[] }) {
  const audited = projects.filter((p) => p.lastAudit?.status === 'SUCCEEDED');
  return (
    <Section title="Purchases in code" flush={audited.length > 0}>
      {audited.length === 0 ? (
        <CardNote>
          No reviewed game yet. Run a code review from the Studio plugin to see which developer
          products and game passes your scripts use and whether purchases are handled safely.
        </CardNote>
      ) : (
        <div className="overflow-x-auto">
          <MonetizationTable projects={audited} />
        </div>
      )}
    </Section>
  );
}

/** Metrics that moved after a recent update, one line each with the change. */
export function Changes({ signals }: { signals: InsightSignalDto[] }) {
  const { href } = useOrg();
  return (
    <Section title="Numbers that moved">
      {signals.length === 0 ? (
        <CardNote>No numbers moved in the week after your recent updates.</CardNote>
      ) : (
        <ul className="divide-y divide-line">
          {signals.map((signal) => (
            <li key={signal.id}>
              <Link
                href={href(`/analytics?project=${signal.project.id}&metric=${signal.row.metric}`)}
                className="flex items-start gap-3 px-3 py-2.5 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-fg">
                    {signal.row.label}{' '}
                    <DeltaBadge
                      value={signal.row.change}
                      better={signal.row.better}
                      period={`the week before ${signal.release.name}`}
                    />
                  </span>
                  <span className="mt-0.5 block text-xs text-fg-3">
                    {signal.project.name} · after {signal.release.name}
                    {signal.row.tentative ? ' · may still change' : ''}
                  </span>
                </span>
                {signal.isMock ? <DemoDataBadge label="Demo numbers" /> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const REVIEWS_SHOWN = 6;

/** The studio's latest code reviews (was the studio Code reviews page, 50 most recent). */
export function ReviewsCard({
  query,
  projects,
}: {
  query: UseQueryResult<AuditRunDto[]>;
  projects: ProjectDto[];
}) {
  const [all, setAll] = useState(false);
  if (query.isPending) {
    return (
      <Section title="Code reviews">
        <Skeleton className="m-3 h-16" />
      </Section>
    );
  }
  if (query.isError) {
    return (
      <Section title="Code reviews">
        {isApiError(query.error, 403) ? (
          <PermissionDeniedState action="see code reviews" />
        ) : (
          <ErrorState
            title="Code reviews could not be loaded"
            requestId={isApiError(query.error) ? query.error.body.requestId : undefined}
            onRetry={() => void query.refetch()}
          >
            {errorMessage(query.error)}
          </ErrorState>
        )}
      </Section>
    );
  }
  const runs = query.data;
  const shown = all ? runs : runs.slice(0, REVIEWS_SHOWN);
  return (
    <Section title="Code reviews">
      {runs.length === 0 ? (
        <CardNote>
          No code reviews yet. Connect Roblox Studio with the shipLua plugin, open your place and
          press Check this place.
        </CardNote>
      ) : (
        <>
          <RecentRuns runs={shown} projects={projects} />
          {runs.length > REVIEWS_SHOWN ? (
            <div className="border-t border-line px-3 py-2">
              <Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>
                {all ? 'Show fewer' : `Show all ${runs.length}`}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Section>
  );
}
