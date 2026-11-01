'use client';

import type {
  AuditReportDto,
  GameStoreDto,
  StoreItemDto,
  StoreSectionDto,
} from '@luaflow/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, RefreshCw, Settings } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { DashCard, DataTable, dataTableColumns, Kpi, KpiRow, Unavailable } from '@/components/dash';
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

function columnsFor(hasCheck: boolean) {
  const col = dataTableColumns<Row>();
  return col.columns([
    col.accessor('name', {
      header: 'Name',
      cell: (info) => <span className="font-medium text-fg">{info.getValue() || 'Untitled'}</span>,
    }),
    col.accessor('id', {
      header: 'ID',
      cell: (info) => <code className="text-2xs text-fg-3">{info.getValue()}</code>,
    }),
    col.accessor('priceInRobux', {
      header: 'Price',
      meta: { numeric: true },
      cell: (info) => (
        <span className="whitespace-nowrap">
          {robux(info.getValue())}
          {info.row.original.managedPricing ? (
            <span className="ml-1 text-2xs text-fg-3" title="Roblox sets this price per region">
              managed
            </span>
          ) : null}
        </span>
      ),
    }),
    col.accessor('isForSale', {
      header: 'Status',
      cell: (info) => (
        <span className={info.getValue() ? 'text-fg-2' : 'text-fg-3'}>
          {info.getValue() ? 'On sale' : 'Off sale'}
        </span>
      ),
    }),
    ...(hasCheck
      ? [
          col.accessor('inScripts', {
            header: 'In scripts',
            cell: (info) =>
              info.getValue() ? (
                <span className="text-fg-2">Seen</span>
              ) : (
                <span
                  className={cn(info.row.original.isForSale ? 'text-warning' : 'text-fg-3')}
                  title="The latest Studio check did not find this ID written in a script. IDs kept in a config module or built at runtime are not detected."
                >
                  Not seen
                </span>
              ),
          }),
        ]
      : []),
    col.accessor('updatedAt', {
      header: 'Updated',
      cell: (info) => {
        const at = info.getValue();
        return at ? <span className="whitespace-nowrap text-fg-3">{timeAgo(at)}</span> : '—';
      },
    }),
  ]);
}

/**
 * The game's game passes and developer products, read from Roblox with the approved connection
 * (scopes game-pass:read and developer-product:read), next to what the latest Studio check saw
 * in the scripts. Read-only: prices and items are changed in Creator Hub, never here.
 */
export function GameStoreList() {
  const { org, href: orgHref } = useOrg();
  const { project, href } = useExperience();
  const client = useQueryClient();
  const toast = useToast();
  const [reading, setReading] = useState(false);
  const queryKey = ['orgs', org.id, 'projects', project.id, 'store'] as const;
  const store = useQuery({
    queryKey,
    queryFn: () => apiFetch<GameStoreDto>(`/orgs/${org.id}/store?projectId=${project.id}`),
    staleTime: 60_000,
  });
  const runId = project.lastAudit?.id ?? '';
  const report = useQuery({
    queryKey: keys.report(org.id, project.id, runId),
    queryFn: () =>
      apiFetch<AuditReportDto>(`/orgs/${org.id}/projects/${project.id}/audit-runs/${runId}`),
    enabled: Boolean(runId),
    staleTime: Infinity,
  });
  const inventory = report.data?.inventory?.monetization ?? null;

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

  const data = store.data;
  const passes = useRows(data?.gamePasses, inventory?.gamePassIds ?? null);
  const products = useRows(data?.developerProducts, inventory?.developerProductIds ?? null);
  const hasCheck = inventory !== null;
  const columns = useMemo(() => columnsFor(hasCheck), [hasCheck]);

  if (store.isError) {
    return (
      <Unavailable
        title="Could not load products"
        reason={store.error instanceof ApiError ? store.error.body.message : 'Try again shortly.'}
      />
    );
  }

  const known = (list: string[] | undefined, rows: Row[]) =>
    (list ?? []).filter((id) => !rows.some((row) => row.id === id));
  const unknownPasses =
    data?.gamePasses.state === 'ready' ? known(inventory?.gamePassIds, passes) : [];
  const unknownProducts =
    data?.developerProducts.state === 'ready'
      ? known(inventory?.developerProductIds, products)
      : [];
  const notSeen = [...passes, ...products].filter(
    (row) => row.isForSale && row.inScripts === false,
  );
  const anyReady = data?.gamePasses.state === 'ready' || data?.developerProducts.state === 'ready';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-fg-3">
          Read from Roblox. To change a price or add an item, use Creator Hub.
        </p>
        <span className="flex flex-wrap items-center gap-2 text-2xs text-fg-3">
          {data?.isMock ? <DemoDataBadge label="Demo items" /> : null}
          {data?.fetchedAt ? (
            <span className="whitespace-nowrap">Read from Roblox {timeAgo(data.fetchedAt)}</span>
          ) : null}
          {anyReady ? (
            <Button size="sm" variant="ghost" disabled={reading} onClick={() => void readAgain()}>
              <RefreshCw aria-hidden className={cn(reading && 'animate-spin')} />
              {reading ? 'Reading' : 'Read again'}
            </Button>
          ) : null}
        </span>
      </div>

      {anyReady ? (
        <KpiRow label="Store summary">
          <Kpi
            label="Game passes on sale"
            value={
              data?.gamePasses.state === 'ready'
                ? String(passes.filter((r) => r.isForSale).length)
                : '—'
            }
            hint={
              data?.gamePasses.state === 'ready' ? `${passes.length} in total` : 'Not readable yet'
            }
            state="ready"
          />
          <Kpi
            label="Developer products on sale"
            value={
              data?.developerProducts.state === 'ready'
                ? String(products.filter((r) => r.isForSale).length)
                : '—'
            }
            hint={
              data?.developerProducts.state === 'ready'
                ? `${products.length} in total`
                : 'Not readable yet'
            }
            state="ready"
          />
          <Kpi
            label="On sale, not seen in scripts"
            value={hasCheck ? String(notSeen.length) : '—'}
            hint={
              hasCheck
                ? 'From the latest Studio check'
                : 'Run Check this place in the Studio plugin'
            }
            state="ready"
          />
        </KpiRow>
      ) : null}

      {notSeen.length > 0 ? (
        <p role="note" className="rounded-md bg-surface-2 px-3 py-2 text-xs text-fg-2 hairline">
          {notSeen.length === 1 ? 'One item is' : `${notSeen.length} items are`} on sale but the
          latest Studio check did not find {notSeen.length === 1 ? 'its ID' : 'their IDs'} in a
          script. If players can buy it, make sure a server script grants it (ProcessReceipt for
          products, UserOwnsGamePassAsync for passes). IDs kept in a config module are not detected.
        </p>
      ) : null}

      <StoreCard
        title="Game passes"
        section={data?.gamePasses}
        rows={passes}
        columns={columns}
        loading={store.isPending}
        unknownIds={unknownPasses}
        tableId="game-passes"
        integrations={orgHref('/integrations')}
        settings={href('settings')}
      />
      <StoreCard
        title="Developer products"
        section={data?.developerProducts}
        rows={products}
        columns={columns}
        loading={store.isPending}
        unknownIds={unknownProducts}
        tableId="developer-products"
        integrations={orgHref('/integrations')}
        settings={href('settings')}
      />
    </div>
  );
}

function useRows(section: StoreSectionDto | undefined, seen: string[] | null): Row[] {
  return useMemo(() => {
    if (!section || section.state !== 'ready') return NO_ROWS;
    const ids = seen ? new Set(seen) : null;
    return section.items.map((item) => ({ ...item, inScripts: ids ? ids.has(item.id) : null }));
  }, [section, seen]);
}

function StoreCard({
  title,
  section,
  rows,
  columns,
  loading,
  unknownIds,
  tableId,
  integrations,
  settings,
}: {
  title: string;
  section: StoreSectionDto | undefined;
  rows: Row[];
  columns: ReturnType<typeof columnsFor>;
  loading: boolean;
  unknownIds: string[];
  tableId: string;
  integrations: string;
  settings: string;
}) {
  if (section && section.state !== 'ready') {
    const toSettings = section.state === 'needs_universe';
    return (
      <DashCard title={title}>
        <Unavailable
          title={section.state === 'error' ? 'Roblox did not answer' : 'Not readable yet'}
          reason={section.detail}
          action={
            section.state === 'error' ? undefined : (
              <Button asChild size="sm" variant="secondary">
                <Link href={toSettings ? settings : integrations}>
                  {toSettings ? <Settings aria-hidden /> : <Link2 aria-hidden />}
                  {toSettings ? 'Open settings' : 'Open Integrations'}
                </Link>
              </Button>
            )
          }
        />
      </DashCard>
    );
  }
  return (
    <DashCard
      title={title}
      description={section?.truncated ? 'Showing the first 500.' : undefined}
      padding="none"
    >
      <DataTable
        id={tableId}
        label={title}
        columns={columns}
        data={rows}
        getRowId={(row) => row.id}
        defaultSorting={[{ id: 'priceInRobux', desc: true }]}
        defaultPageSize={10}
        searchable={rows.length > 10}
        searchPlaceholder={`Search ${title.toLowerCase()}`}
        state={loading ? 'loading' : rows.length === 0 ? 'empty' : 'ready'}
        stateTitle={`No ${title.toLowerCase()} on Roblox yet`}
      />
      {unknownIds.length > 0 ? (
        <p className="border-t border-line px-4 py-2 text-2xs text-fg-3">
          Scripts mention {unknownIds.length === 1 ? 'an ID' : 'IDs'} not listed for this game:{' '}
          <code>{unknownIds.slice(0, 8).join(', ')}</code>
          {unknownIds.length > 8 ? ` and ${unknownIds.length - 8} more` : ''}. They may belong to
          another game or have been deleted.
        </p>
      ) : null}
    </DashCard>
  );
}
