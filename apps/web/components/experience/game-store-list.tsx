'use client';

import type {
  AuditReportDto,
  GameStoreDto,
  StoreItemDto,
  StoreSectionDto,
} from '@luaflow/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Coins,
  Link2,
  RefreshCw,
  ScanSearch,
  Settings,
  Ticket,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { Kpi, KpiRow, Skeleton, Unavailable } from '@/components/dash';
import { DemoDataBadge } from '@/components/states';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toaster';
import { ApiError, apiFetch } from '@/lib/api';
import { cn } from '@/lib/cn';
import { timeAgo } from '@/lib/format';
import { keys } from '@/lib/queries';
import { useExperience } from './experience-context';

interface Row extends StoreItemDto {
  /** Whether the latest Studio check saw this id in a script; null when there is no check. */
  inScripts: boolean | null;
}

const NO_ROWS: Row[] = [];
const robux = (value: number | null) => (value === null ? '—' : `R$${value.toLocaleString()}`);
/** On sale first, then the highest price. */
const byShelf = (a: Row, b: Row) =>
  Number(b.isForSale) - Number(a.isForSale) || (b.priceInRobux ?? -1) - (a.priceInRobux ?? -1);

/**
 * The game's game passes and developer products, read from Roblox with the approved connection
 * (scopes game-pass:read and developer-product:read), next to what the latest Studio check saw
 * in the scripts. Read-only: prices and items are changed in Creator Hub, never here.
 */
function useGameStore() {
  const { org } = useOrg();
  const { project } = useExperience();
  const queryKey = ['orgs', org.id, 'projects', project.id, 'store'] as const;
  const store = useQuery({
    queryKey,
    queryFn: () => apiFetch<GameStoreDto>(`/orgs/${org.id}/store?projectId=${project.id}`),
    staleTime: 60_000,
  });
  return { store, queryKey };
}

/** Demo badge, when Roblox was read, and Read again: for the page's filter row. */
export function GameStoreStatus() {
  const { org } = useOrg();
  const { project } = useExperience();
  const { store, queryKey } = useGameStore();
  const client = useQueryClient();
  const toast = useToast();
  const [reading, setReading] = useState(false);
  const data = store.data;
  if (!data) return null;
  const anyReady = data.gamePasses.state === 'ready' || data.developerProducts.state === 'ready';

  const readAgain = async () => {
    setReading(true);
    try {
      const fresh = await apiFetch<GameStoreDto>(
        `/orgs/${org.id}/store?projectId=${project.id}&refresh=1`,
      );
      client.setQueryData(queryKey, fresh);
    } catch (error) {
      toast({
        title: 'Roblox was not read',
        description: error instanceof ApiError ? error.body.message : 'Try again.',
      });
    } finally {
      setReading(false);
    }
  };

  return (
    <span className="flex flex-wrap items-center gap-2 text-2xs text-fg-3">
      {data.isMock ? <DemoDataBadge label="Demo items" /> : null}
      {data.fetchedAt ? (
        <span className="whitespace-nowrap">Read from Roblox {timeAgo(data.fetchedAt)}</span>
      ) : null}
      {anyReady ? (
        <Button size="sm" variant="ghost" disabled={reading} onClick={() => void readAgain()}>
          <RefreshCw aria-hidden className={cn(reading && 'animate-spin')} />
          {reading ? 'Reading' : 'Read again'}
        </Button>
      ) : null}
    </span>
  );
}

export function GameStoreList() {
  const { org, href: orgHref } = useOrg();
  const { project, href } = useExperience();
  const { store } = useGameStore();
  const runId = project.lastAudit?.id ?? '';
  const report = useQuery({
    queryKey: keys.report(org.id, project.id, runId),
    queryFn: () =>
      apiFetch<AuditReportDto>(`/orgs/${org.id}/projects/${project.id}/audit-runs/${runId}`),
    enabled: Boolean(runId),
    staleTime: Infinity,
  });
  const inventory = report.data?.inventory?.monetization ?? null;

  const data = store.data;
  const passes = useRows(data?.gamePasses, inventory?.gamePassIds ?? null);
  const products = useRows(data?.developerProducts, inventory?.developerProductIds ?? null);
  const hasCheck = inventory !== null;

  if (store.isError) {
    return (
      <Unavailable
        title="Could not load products"
        reason={store.error instanceof ApiError ? store.error.body.message : 'Try again shortly.'}
      />
    );
  }

  const passesReady = data?.gamePasses.state === 'ready';
  const productsReady = data?.developerProducts.state === 'ready';
  const anyReady = passesReady || productsReady;
  const all = [...passes, ...products];
  const onSale = all.filter((row) => row.isForSale);
  const prices = onSale
    .map((row) => row.priceInRobux)
    .filter((p): p is number => p !== null)
    .sort((a, b) => a - b);
  const notSeen = onSale.filter((row) => row.inScripts === false);
  const missing = (list: string[] | undefined, rows: Row[], ready: boolean) =>
    ready ? (list ?? []).filter((id) => !rows.some((row) => row.id === id)) : [];
  const unknownIds = [
    ...missing(inventory?.gamePassIds, passes, passesReady),
    ...missing(inventory?.developerProductIds, products, productsReady),
  ];

  return (
    <div className="space-y-4">
      {anyReady ? (
        <KpiRow label="Store summary">
          <Kpi
            label="On sale"
            value={String(onSale.length)}
            hint={`${all.length} item${all.length === 1 ? '' : 's'} in total`}
            state="ready"
          />
          <Kpi
            label="Price range"
            value={
              prices.length === 0
                ? '—'
                : prices[0] === prices.at(-1)
                  ? robux(prices[0] ?? null)
                  : `${robux(prices[0] ?? null)} – ${robux(prices.at(-1) ?? null)}`
            }
            hint="Default prices of items on sale"
            state="ready"
          />
          {hasCheck ? (
            <Kpi
              label="Granted in scripts"
              value={`${onSale.length - notSeen.length} of ${onSale.length}`}
              hint="Items on sale seen in the latest Studio check"
              state="ready"
            />
          ) : (
            <Kpi
              label="Off sale"
              value={String(all.length - onSale.length)}
              hint="Hidden from players on Roblox"
              state="ready"
            />
          )}
        </KpiRow>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <StoreCard
          title="Game passes"
          icon={Ticket}
          section={data?.gamePasses}
          rows={passes}
          loading={store.isPending}
          integrations={orgHref('/integrations')}
          settings={href('settings')}
        />
        <StoreCard
          title="Developer products"
          icon={Coins}
          section={data?.developerProducts}
          rows={products}
          loading={store.isPending}
          integrations={orgHref('/integrations')}
          settings={href('settings')}
        />
      </div>

      {anyReady ? (
        <ScriptNote
          hasCheck={hasCheck}
          notSeen={notSeen.length}
          unknownIds={unknownIds}
          reviews={href('reviews')}
        />
      ) : null}

      {anyReady ? (
        <p className="text-2xs text-fg-3">
          shipLua only reads these. To add an item or change a price, use{' '}
          <a
            href="https://create.roblox.com/dashboard/creations"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-fg-2 underline-offset-2 hover:underline"
          >
            Creator Hub
            <ArrowUpRight aria-hidden className="size-3" />
          </a>
          .
        </p>
      ) : null}
    </div>
  );
}

function useRows(section: StoreSectionDto | undefined, seen: string[] | null): Row[] {
  return useMemo(() => {
    if (!section || section.state !== 'ready') return NO_ROWS;
    const ids = seen ? new Set(seen) : null;
    return section.items
      .map((item) => ({ ...item, inScripts: ids ? ids.has(item.id) : null }))
      .sort(byShelf);
  }, [section, seen]);
}

/** One line under the lists: what the Studio check says, or how to get one. */
function ScriptNote({
  hasCheck,
  notSeen,
  unknownIds,
  reviews,
}: {
  hasCheck: boolean;
  notSeen: number;
  unknownIds: string[];
  reviews: string;
}) {
  if (!hasCheck) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-surface px-4 py-3 text-xs text-fg-2 hairline">
        <ScanSearch aria-hidden className="size-4 shrink-0 text-fg-3" />
        <span className="min-w-[12rem] flex-1">
          Run <span className="font-medium text-fg">Check this place</span> in the Studio plugin to
          see which items your scripts actually grant.
        </span>
        <Button asChild size="sm" variant="secondary">
          <Link href={reviews}>Code reviews</Link>
        </Button>
      </div>
    );
  }
  if (notSeen === 0 && unknownIds.length === 0) return null;
  return (
    <div className="flex gap-3 rounded-lg bg-surface px-4 py-3 text-xs text-fg-2 hairline">
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
      <div className="space-y-1">
        {notSeen > 0 ? (
          <p>
            <span className="font-medium text-fg">
              {notSeen === 1 ? '1 item on sale is' : `${notSeen} items on sale are`} not seen in
              your scripts.
            </span>{' '}
            Make sure a server script grants {notSeen === 1 ? 'it' : 'them'} (ProcessReceipt for
            products, UserOwnsGamePassAsync for passes). IDs kept in a config module are not
            detected.
          </p>
        ) : null}
        {unknownIds.length > 0 ? (
          <p className="text-fg-3">
            Scripts mention {unknownIds.length === 1 ? 'an ID' : 'IDs'} this game doesn’t sell:{' '}
            <code>{unknownIds.slice(0, 6).join(', ')}</code>
            {unknownIds.length > 6 ? ` and ${unknownIds.length - 6} more` : ''}. They may belong to
            another game or be deleted.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function StoreCard({
  title,
  icon: Icon,
  section,
  rows,
  loading,
  integrations,
  settings,
}: {
  title: string;
  icon: LucideIcon;
  section: StoreSectionDto | undefined;
  rows: Row[];
  loading: boolean;
  integrations: string;
  settings: string;
}) {
  const onSale = rows.filter((row) => row.isForSale).length;
  const ready = section?.state === 'ready';
  return (
    <section className="flex flex-col overflow-hidden rounded-lg bg-surface hairline">
      <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-medium text-fg">
          <Icon aria-hidden className="size-4 text-fg-3" />
          {title}
        </h3>
        {ready && rows.length > 0 ? (
          <span className="text-2xs text-fg-3">
            {onSale} of {rows.length} on sale
          </span>
        ) : null}
      </header>
      {loading ? (
        <div className="space-y-3 p-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : section && !ready ? (
        <div className="px-4 py-2">
          <Unavailable
            title={section.state === 'error' ? 'Roblox did not answer' : 'Not readable yet'}
            reason={section.detail}
            action={
              section.state === 'error' ? undefined : (
                <Button asChild size="sm" variant="secondary">
                  <Link href={section.state === 'needs_universe' ? settings : integrations}>
                    {section.state === 'needs_universe' ? (
                      <Settings aria-hidden />
                    ) : (
                      <Link2 aria-hidden />
                    )}
                    {section.state === 'needs_universe' ? 'Open settings' : 'Open Integrations'}
                  </Link>
                </Button>
              )
            }
          />
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-xs text-fg-3">
          No {title.toLowerCase()} on Roblox yet.
        </p>
      ) : (
        <ul className="max-h-[26rem] divide-y divide-line overflow-y-auto">
          {rows.map((row) => (
            <ItemRow key={row.id} row={row} icon={Icon} />
          ))}
        </ul>
      )}
      {section?.truncated ? (
        <p className="border-t border-line px-4 py-2 text-2xs text-fg-3">Showing the first 500.</p>
      ) : null}
    </section>
  );
}

function ItemRow({ row, icon: Icon }: { row: Row; icon: LucideIcon }) {
  return (
    <li className={cn('flex items-center gap-3 px-4 py-2.5', !row.isForSale && 'opacity-60')}>
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-2 hairline">
        <Icon aria-hidden className="size-4 text-fg-3" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-fg">{row.name || 'Untitled'}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-2xs text-fg-3">
          <span className="tabular-nums">{row.id}</span>
          {row.inScripts === true ? <span>· granted in scripts</span> : null}
          {row.inScripts === false && row.isForSale ? (
            <span
              className="text-warning"
              title="The latest Studio check did not find this ID in a script. IDs kept in a config module are not detected."
            >
              · not seen in scripts
            </span>
          ) : null}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <span className="text-[13px] font-medium tabular-nums text-fg">
          {robux(row.priceInRobux)}
        </span>
        <span className="flex items-center gap-1 text-2xs text-fg-3">
          <span
            aria-hidden
            className={cn('size-1.5 rounded-full', row.isForSale ? 'bg-ok' : 'bg-fg-4')}
          />
          {row.isForSale
            ? row.managedPricing
              ? 'On sale · managed price'
              : 'On sale'
            : 'Off sale'}
        </span>
      </div>
    </li>
  );
}
