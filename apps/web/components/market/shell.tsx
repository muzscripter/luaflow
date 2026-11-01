'use client';

import type { MarketCadenceDto } from '@luaflow/contracts';
import { ChevronLeft, ChevronRight, GitCompareArrows, X } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { PageBody, PageHeader } from '@/components/app/page-header';
import { TabsNav } from '@/components/dash/tabs-nav';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { formatNumber, timeAgo } from '@/lib/format';
import { useCompareSet } from '@/lib/market-compare';
import { useSavedIds } from '@/lib/market';

/** The Market area: one header with section tabs, the page, and the compare tray. */
export function MarketShell({
  title,
  description,
  actions,
  meta,
  filters,
  crumbs,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  filters?: ReactNode;
  crumbs?: { label: string; href: string }[];
  children: ReactNode;
}) {
  const { href, org } = useOrg();
  const saved = useSavedIds(org.id);
  const unread = saved.data?.unread ?? 0;
  return (
    <>
      <PageHeader
        width="wide"
        title={title}
        description={description}
        help={{
          title: 'Market',
          body: 'Public Roblox charts and games you save. This is not your studio’s own analytics.',
          href: '/docs/what-shiplua-does',
        }}
        actions={actions}
        meta={meta}
        crumbs={crumbs}
        filters={filters}
        tabsFlush
        tabs={
          <TabsNav
            label="Market sections"
            items={[
              { href: href('/market'), label: 'Discover', exact: true },
              { href: href('/market/insights'), label: 'Trend insights' },
              { href: href('/market/finder'), label: 'Game finder' },
              { href: href('/market/opportunities'), label: 'Opportunities' },
              { href: href('/market/studios'), label: 'Studios' },
              {
                href: href('/market/saved'),
                label: 'Tracked',
                ...(unread > 0 ? { count: unread } : {}),
              },
              { href: href('/market/compare'), label: 'Compare' },
              { href: href('/market/charts'), label: 'Roblox charts' },
            ]}
          />
        }
      />
      <PageBody width="wide">{children}</PageBody>
      <CompareTray />
    </>
  );
}

/** "Sample games", tracked count and freshness, shown under every Market title. */
export function MarketMeta({
  isDemo,
  tracked,
  observedAt,
  cadence,
}: {
  isDemo: boolean;
  tracked?: number;
  observedAt?: string | null;
  /** How often the worker reads Roblox; shown so nobody mistakes periodic scans for live data. */
  cadence?: MarketCadenceDto;
}) {
  return (
    <>
      {isDemo ? <DemoDataBadge label="Sample games" /> : null}
      {tracked !== undefined ? <span>{formatNumber(tracked)} games tracked</span> : null}
      {observedAt ? <span>Last read {timeAgo(observedAt)}</span> : null}
      {cadence ? (
        <span
          title={`A scan runs every ${cadence.tickMinutes} minutes. Games on Roblox's charts or with 1,000+ players are read every ${cadence.hotMinutes} minutes, quiet games every ${Math.round(cadence.coldMinutes / 60)} hours. Scores and lists update with each reading; this is scheduled, not live.`}
        >
          Scans every {cadence.tickMinutes} min
        </span>
      ) : null}
    </>
  );
}

function CompareTray() {
  const { href } = useOrg();
  const compare = useCompareSet();
  if (compare.ids.length === 0) return null;
  const ready = compare.ids.length >= 2;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-surface-2 py-1.5 pr-1.5 pl-4 text-sm shadow-pop hairline">
        <GitCompareArrows className="size-4 text-brand" aria-hidden />
        <span>
          {ready
            ? `${compare.ids.length} games selected`
            : '1 game selected · pick one more to compare'}
        </span>
        <button
          type="button"
          onClick={compare.clear}
          className="rounded-full p-1 text-fg-3 hover:bg-surface-3 hover:text-fg"
          aria-label="Clear comparison"
        >
          <X className="size-3.5" aria-hidden />
        </button>
        <Button asChild size="sm" variant="primary" className="rounded-full">
          <Link href={`${href('/market/compare')}?ids=${compare.ids.join(',')}`}>
            {ready ? `Compare ${compare.ids.length} games` : 'Open compare'}
          </Link>
        </Button>
      </div>
    </div>
  );
}

/** Numbered pages with previous and next; keeps every other query parameter. */
export function Pager({
  page,
  total,
  pageSize,
  onPage,
}: {
  page: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const shown = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const list = [...shown].sort((a, b) => a - b);
  const cell =
    'inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 font-mono text-xs tabular-nums transition-colors';
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-fg-3">
        Showing {formatNumber((page - 1) * pageSize + 1)}–
        {formatNumber(Math.min(page * pageSize, total))} of {formatNumber(total)}
      </p>
      <ul className="flex items-center gap-1">
        <li>
          <button
            type="button"
            className={cn(cell, 'text-fg-2 hover:bg-surface-2 disabled:opacity-40')}
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        </li>
        {list.map((p, i) => (
          <li key={p} className="flex items-center gap-1">
            {i > 0 && p - (list[i - 1] ?? p) > 1 ? (
              <span className="px-1 text-xs text-fg-4" aria-hidden>
                …
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => onPage(p)}
              aria-current={p === page ? 'page' : undefined}
              className={cn(
                cell,
                p === page ? 'bg-fg text-bg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
              )}
            >
              {p}
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            className={cn(cell, 'text-fg-2 hover:bg-surface-2 disabled:opacity-40')}
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
            aria-label="Next page"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </li>
      </ul>
    </nav>
  );
}
