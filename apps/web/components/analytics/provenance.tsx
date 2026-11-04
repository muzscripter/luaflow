import type { MetricSource } from '@luaflow/contracts';
import { DemoDataBadge } from '@/components/states';
import { Tag } from '@/components/ui/misc';
import { SOURCE_LABEL } from '@/lib/analytics-format';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';

/** Where a number came from: Roblox's Analytics Query API, or shipLua's own SDK events. */
export function SourceBadge({ source }: { source: MetricSource }) {
  return (
    <Tag
      title={
        source === 'roblox'
          ? 'Read from Roblox’s Analytics Query API, by UTC day'
          : 'Computed by shipLua from events your game server sends with the SDK'
      }
    >
      <span
        aria-hidden
        className={cn('size-1.5 rounded-full', source === 'roblox' ? 'bg-fg-2' : 'bg-accent')}
      />
      {SOURCE_LABEL[source]}
    </Tag>
  );
}

/**
 * The line under every number: source, the exact definition, how fresh it is, and whether any of
 * it is demo data or still projected by Roblox.
 */
export function Provenance({
  source,
  definition,
  freshAt,
  freshLabel = 'Updated',
  isDemo,
  tentative,
  notes = [],
  className,
}: {
  source?: MetricSource | undefined;
  definition?: string | undefined;
  freshAt?: string | null | undefined;
  freshLabel?: string;
  isDemo: boolean;
  tentative?: boolean | undefined;
  notes?: string[] | undefined;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1 text-2xs text-fg-3', className)}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {source ? <SourceBadge source={source} /> : null}
        {isDemo ? <DemoDataBadge label="Demo data" /> : null}
        {freshAt ? (
          <span title={formatDateTime(freshAt)}>
            {freshLabel} {timeAgo(freshAt)}
          </span>
        ) : freshAt === null ? (
          <span>No data received yet</span>
        ) : null}
        {tentative ? (
          <span className="text-status-warn">Projected: Roblox may still revise recent days</span>
        ) : null}
      </p>
      {definition ? <p className="max-w-2xl">{definition}</p> : null}
      {notes.map((note) => (
        <p key={note} className="max-w-2xl">
          {note}
        </p>
      ))}
    </div>
  );
}
