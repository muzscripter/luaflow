'use client';

import type { QueryResultDto } from '@luaflow/contracts';
import { BarChart3, Cable, Clock, Code2, Users } from 'lucide-react';
import Link from 'next/link';
import { useOrg } from '@/components/app/org-context';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { SoftGlow } from '@/components/ui/soft-glow';

export type EmptyReason = NonNullable<QueryResultDto['meta']['emptyReason']>;

/**
 * Why a chart has no data, and the one thing to do about it. Keyed by `meta.emptyReason` from the
 * analytics API.
 */
export function AnalyticsEmpty({
  reason,
  projectId,
  className,
  variant = 'inline',
  height,
}: {
  reason: EmptyReason | null;
  projectId: string;
  className?: string;
  /** `inline` inside a chart or card; `page` only when the empty state replaces the whole view. */
  variant?: 'inline' | 'page';
  /** Inline only: keeps the chart's height so nothing jumps when data arrives. */
  height?: number;
}) {
  const body = (
    <ReasonEmpty reason={reason} projectId={projectId} variant={variant} className={className} />
  );
  return variant === 'inline' && height ? (
    <div style={{ minHeight: height }} className="relative isolate flex items-center">
      <SoftGlow at="center" />
      {body}
    </div>
  ) : (
    body
  );
}

const SHORT: Record<EmptyReason, { text: string; link?: { label: string; path: string } }> = {
  no_sdk: { text: 'Needs the shipLua SDK.', link: { label: 'Set up', path: '/integration' } },
  no_events: { text: 'No events in this range.' },
  no_roblox_connection: {
    text: 'Roblox isn’t connected.',
    link: { label: 'Connect', path: '/integration' },
  },
  not_fetched: { text: 'Not read from Roblox yet.' },
  insufficient_data: { text: 'Not enough players yet.' },
};

/**
 * The one-line version for a small number tile, so a row of tiles with the same cause shows the
 * cause once per tile in a line instead of the full explanation four times over.
 */
export function AnalyticsEmptyLine({
  reason,
  projectId,
}: {
  reason: EmptyReason | null;
  projectId: string;
}) {
  const { href } = useOrg();
  const short = reason ? SHORT[reason] : undefined;
  return (
    <p className="mt-1 text-2xs text-fg-3">
      {short?.text ?? 'No data for this range.'}
      {short?.link ? (
        <>
          {' '}
          <Link
            href={href(`/experiences/${projectId}${short.link.path}`)}
            className="text-fg-2 underline underline-offset-4 hover:text-fg"
          >
            {short.link.label}
          </Link>
        </>
      ) : null}
    </p>
  );
}

function ReasonEmpty({
  reason,
  projectId,
  className,
  variant,
}: {
  reason: EmptyReason | null;
  projectId: string;
  className?: string | undefined;
  variant: 'inline' | 'page';
}) {
  const { href } = useOrg();
  const base = href(`/experiences/${projectId}`);
  const action = (label: string, to: string) => (
    <Button asChild size="sm" variant="secondary">
      <Link href={to}>{label}</Link>
    </Button>
  );
  switch (reason) {
    case 'no_sdk':
      return (
        <EmptyState
          variant={variant}
          icon={Code2}
          title="The shipLua SDK isn’t sending events yet"
          action={action('Set up the SDK', `${base}/integration`)}
          className={className}
        >
          This number is computed from events your game server sends. Add the SDK to your place and
          the first events show up here within a minute.
        </EmptyState>
      );
    case 'no_events':
      return (
        <EmptyState
          variant={variant}
          icon={BarChart3}
          title="No events in this range"
          action={action('Open the live event debugger', `${base}/realtime?tab=events`)}
          className={className}
        >
          The SDK is connected, but nothing matching this query arrived in these days. Try a longer
          range, or check the event name in the live debugger.
        </EmptyState>
      );
    case 'no_roblox_connection':
      return (
        <EmptyState
          variant={variant}
          icon={Cable}
          title="Roblox isn’t connected for this experience"
          action={action('Connect this game', `${base}/integration`)}
          className={className}
        >
          Roblox metrics are read from the Analytics Query API with a connection that has
          universe.analytics:read. Connect Roblox and link it to this experience.
        </EmptyState>
      );
    case 'not_fetched':
      return (
        <EmptyState
          variant={variant}
          icon={Clock}
          title="Roblox hasn’t been read for these days yet"
          action={action('Open Insights', `${base}?tab=insights`)}
          className={className}
        >
          shipLua reads Roblox once a day and keeps 28 days of crash data. Read it now from
          Insights, or pick days that have already been read.
        </EmptyState>
      );
    case 'insufficient_data':
      return (
        <EmptyState
          variant={variant}
          icon={Users}
          title="Not enough players yet"
          className={className}
        >
          There are too few players in this range for a number that means anything. Try a longer
          range or remove a filter.
        </EmptyState>
      );
    default:
      return (
        <EmptyState
          variant={variant}
          icon={BarChart3}
          title="No data for this query"
          className={className}
        >
          Try a longer date range or fewer filters.
        </EmptyState>
      );
  }
}
