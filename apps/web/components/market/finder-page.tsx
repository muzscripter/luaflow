'use client';

import {
  MARKET_MOMENTUM,
  MARKET_SORTS,
  MARKET_WINDOWS,
  type MarketMomentum,
  type MarketSort,
  type MarketWindow,
} from '@luaflow/contracts';
import { LayoutGrid, List, Search, SlidersHorizontal, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useOrg } from '@/components/app/org-context';
import { ToggleGroup } from '@/components/dash/toggle-group';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { MOMENTUM_LABEL, WINDOW_LABEL, useMarketFacets, useMarketFinder } from '@/lib/market';
import { GameCard, GameCardSkeleton, GameRow } from './game-card';
import { RobloxResults, useOpenRobloxLink } from './roblox-search';
import { MarketMeta, MarketShell, Pager } from './shell';

export const SORT_LABEL: Record<MarketSort, string> = {
  trending: 'Trending',
  growth: 'Growth rate',
  gain: 'Players gained',
  drop: 'Players lost',
  popularity: 'Players now',
  visits: 'Visits',
  'visits-gain': 'Visits gained',
  engagement: 'Like ratio',
  newest: 'Newest',
  discovered: 'Recently discovered',
  opportunity: 'Opportunity score',
};

/** Filter keys the finder understands, with chip labels. Order is the chip order. */
const FILTER_LABELS: Record<string, (v: string) => string> = {
  q: (v) => `“${v}”`,
  genre: (v) => v,
  subgenre: (v) => v,
  tag: (v) => `Theme: ${v}`,
  creator: (v) => `Creator: ${v}`,
  momentum: (v) =>
    v
      .split(',')
      .map((m) => MOMENTUM_LABEL[m as MarketMomentum] ?? m)
      .join(', '),
  minPlaying: (v) => `≥ ${v} playing`,
  maxPlaying: (v) => `≤ ${v} playing`,
  minGrowth24h: (v) => `24h ≥ ${v}%`,
  maxGrowth24h: (v) => `24h ≤ ${v}%`,
  minGrowth7d: (v) => `7d ≥ ${v}%`,
  maxGrowth7d: (v) => `7d ≤ ${v}%`,
  minGrowth30d: (v) => `30d ≥ ${v}%`,
  maxGrowth30d: (v) => `30d ≤ ${v}%`,
  minVisits: (v) => `≥ ${v} visits`,
  maxVisits: (v) => `≤ ${v} visits`,
  minVisitGrowth7d: (v) => `Visits +${v}% this week`,
  minLikes: (v) => `≥ ${v} likes`,
  maxDislikes: (v) => `≤ ${v} dislikes`,
  minLikeRatio: (v) => `≥ ${v}% liked`,
  maxLikeRatio: (v) => `≤ ${v}% liked`,
  createdAfter: (v) => `Created after ${v}`,
  createdBefore: (v) => `Created before ${v}`,
  discoveredAfter: (v) => `Found after ${v}`,
  discoveredBefore: (v) => `Found before ${v}`,
  minPeakShare: (v) => `≥ ${v}% of peak`,
  maxPeakShare: (v) => `≤ ${v}% of peak`,
  minOpportunity: (v) => `Score ≥ ${v}`,
  foundEarly: () => 'Found early',
};
const CONTROL_KEYS = ['sort', 'window', 'order', 'page', 'pageSize', 'view'];

/** Advanced game finder: every filter combines, lives in the URL and survives paging. */
export function FinderPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const get = (k: string) => params.get(k);
  const sort = (MARKET_SORTS as readonly string[]).includes(get('sort') ?? '')
    ? (get('sort') as MarketSort)
    : 'trending';
  const window = (MARKET_WINDOWS as readonly string[]).includes(get('window') ?? '')
    ? (get('window') as MarketWindow)
    : '7d';
  const view = get('view') === 'list' ? 'list' : 'grid';
  const page = Math.max(1, Number(get('page') ?? '1') || 1);

  // The API query: every known key from the URL, minus view.
  const apiQuery = useMemo(() => {
    const q = new URLSearchParams();
    for (const [k, v] of params.entries()) {
      if (v !== '' && k !== 'view' && (k in FILTER_LABELS || CONTROL_KEYS.includes(k))) q.set(k, v);
    }
    q.set('pageSize', '24');
    return q.toString();
  }, [params]);
  const finder = useMarketFinder(apiQuery);

  const update = (changes: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete('page');
    router.replace(`${href('/market/finder')}?${next.toString()}`, { scroll: false });
  };
  const active = [...params.entries()].filter(([k, v]) => v !== '' && k in FILTER_LABELS);
  const clearAll = () => {
    const next = new URLSearchParams();
    for (const k of ['sort', 'window', 'view']) {
      const v = params.get(k);
      if (v) next.set(k, v);
    }
    router.replace(`${href('/market/finder')}?${next.toString()}`, { scroll: false });
  };
  const data = finder.data;

  return (
    <MarketShell
      title="Game finder"
      description="Filter tracked Roblox games by players, growth, visits, likes, age and more. Filters combine and stay in the link, so you can share or bookmark a search."
      meta={
        data ? (
          <MarketMeta
            isDemo={data.isDemo}
            tracked={data.tracked}
            observedAt={data.observedAt}
            cadence={data.cadence}
          />
        ) : null
      }
    >
      <div className="grid gap-6 lg:grid-cols-[264px_minmax(0,1fr)]">
        <aside className={cn('lg:block', filtersOpen ? 'block' : 'hidden')} aria-label="Filters">
          <div className="space-y-5 rounded-xl bg-surface p-4 hairline lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
            <Filters params={params} update={update} />
          </div>
        </aside>
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="lg:hidden"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
            >
              <SlidersHorizontal aria-hidden /> Filters{active.length ? ` (${active.length})` : ''}
            </Button>
            <Select
              aria-label="Sort by"
              value={sort}
              onChange={(e) => update({ sort: e.target.value })}
              className="h-7 w-auto text-xs"
            >
              {MARKET_SORTS.map((s) => (
                <option key={s} value={s}>
                  Sort: {SORT_LABEL[s]}
                </option>
              ))}
            </Select>
            <ToggleGroup
              label="Order"
              value={get('order') === 'asc' ? 'asc' : 'desc'}
              onChange={(o) => update({ order: o === 'desc' ? null : o })}
              options={[
                { value: 'desc', label: 'High → low' },
                { value: 'asc', label: 'Low → high' },
              ]}
            />
            <ToggleGroup
              label="Growth window"
              value={window}
              onChange={(w) => update({ window: w })}
              options={MARKET_WINDOWS.map((w) => ({
                value: w,
                label: w,
                title: `Growth over ${WINDOW_LABEL[w]}`,
              }))}
            />
            <div className="ml-auto">
              <ToggleGroup
                label="View"
                iconOnly
                value={view}
                onChange={(v) => update({ view: v === 'grid' ? null : v }, true)}
                options={[
                  { value: 'grid', label: 'Cards', icon: LayoutGrid },
                  { value: 'list', label: 'List', icon: List },
                ]}
              />
            </div>
          </div>
          {active.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {active.map(([k, v]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => update({ [k]: null })}
                  className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-2 pr-1.5 pl-2.5 text-xs text-fg-2 hairline hover:text-fg"
                  aria-label={`Remove filter ${FILTER_LABELS[k]?.(v) ?? k}`}
                >
                  {FILTER_LABELS[k]?.(v) ?? k}
                  <X className="size-3" aria-hidden />
                </button>
              ))}
              <button
                type="button"
                onClick={clearAll}
                className="h-6 px-2 text-xs text-fg-3 underline-offset-2 hover:text-fg hover:underline"
              >
                Clear all
              </button>
            </div>
          ) : null}
          {finder.isPending ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4" aria-busy="true">
              {Array.from({ length: 8 }, (_, i) => (
                <GameCardSkeleton key={i} />
              ))}
            </div>
          ) : finder.isError ? (
            <EmptyState icon={Search} title="The search could not run">
              {finder.error.message}
            </EmptyState>
          ) : data && data.games.length === 0 ? (
            <EmptyState
              icon={Search}
              title={active.length ? 'No games match these filters' : 'No games yet'}
              action={
                active.length ? (
                  <Button size="sm" onClick={clearAll}>
                    Clear all filters
                  </Button>
                ) : undefined
              }
            >
              {get('q')
                ? 'None of the games Market tracks match. Roblox’s own search results are below.'
                : active.length
                  ? 'Loosen a filter or two. Growth filters only match games with a comparable period of readings.'
                  : 'Games appear as Market reads Roblox charts, related games and studios.'}
            </EmptyState>
          ) : data ? (
            <div
              className={cn(
                'space-y-4 transition-opacity',
                finder.isPlaceholderData && 'opacity-60',
              )}
            >
              {view === 'list' ? (
                <ul className="overflow-hidden rounded-xl bg-surface hairline">
                  {data.games.map((g, i) => (
                    <GameRow
                      key={g.universeId}
                      game={g}
                      window={window}
                      rank={(page - 1) * data.pageSize + i + 1}
                    />
                  ))}
                </ul>
              ) : (
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4">
                  {data.games.map((g) => (
                    <GameCard key={g.universeId} game={g} window={window} />
                  ))}
                </div>
              )}
              <Pager
                page={data.page}
                total={data.total}
                pageSize={data.pageSize}
                onPage={(p) => {
                  update({ page: p === 1 ? null : String(p) }, true);
                  globalThis.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </div>
          ) : null}
          {get('q') && data && page === 1 ? (
            <RobloxResults
              key={get('q')}
              q={get('q') ?? ''}
              auto={data.total < 6}
              exclude={data.games.map((g) => g.universeId)}
            />
          ) : null}
        </div>
      </div>
    </MarketShell>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-2xs font-medium tracking-wide text-fg-3 uppercase">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

/** A text or number box that commits on Enter or blur, so typing does not refetch per key. */
function Commit({
  value,
  onCommit,
  label,
  type = 'number',
  placeholder,
  suffix,
}: {
  value: string | null;
  onCommit: (v: string | null) => void;
  label: string;
  type?: 'number' | 'text' | 'date';
  placeholder?: string;
  suffix?: string;
}) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  const commit = () => {
    const v = draft.trim();
    if (v !== (value ?? '')) onCommit(v === '' ? null : v);
  };
  return (
    <label className="relative block min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <Input
        type={type}
        inputMode={type === 'number' ? 'decimal' : undefined}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
        className={cn('h-7 text-xs', suffix && 'pr-6')}
      />
      {suffix ? (
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-2xs text-fg-3">
          {suffix}
        </span>
      ) : null}
    </label>
  );
}

function Range({
  params,
  update,
  min,
  max,
  label,
  suffix,
}: {
  params: URLSearchParams;
  update: (c: Record<string, string | null>) => void;
  min: string;
  max: string;
  label: string;
  suffix?: string;
}) {
  return (
    <div>
      <p className="mb-1 text-xs text-fg-2">{label}</p>
      <div className="flex items-center gap-1.5">
        <Commit
          label={`${label} minimum`}
          placeholder="Min"
          suffix={suffix}
          value={params.get(min)}
          onCommit={(v) => update({ [min]: v })}
        />
        <span className="text-fg-4" aria-hidden>
          –
        </span>
        <Commit
          label={`${label} maximum`}
          placeholder="Max"
          suffix={suffix}
          value={params.get(max)}
          onCommit={(v) => update({ [max]: v })}
        />
      </div>
    </div>
  );
}

function Filters({
  params,
  update,
}: {
  params: URLSearchParams;
  update: (c: Record<string, string | null>) => void;
}) {
  const facets = useMarketFacets();
  const openLink = useOpenRobloxLink();
  const genre = params.get('genre');
  const momentum = new Set((params.get('momentum') ?? '').split(',').filter(Boolean));
  const subgenres = (facets.data?.subgenres ?? []).filter((s) => !genre || s.genre === genre);
  const toggleMomentum = (m: MarketMomentum) => {
    const next = new Set(momentum);
    if (next.has(m)) next.delete(m);
    else next.add(m);
    update({ momentum: next.size ? [...next].join(',') : null });
  };
  return (
    <>
      <Group title="Search">
        <Commit
          type="text"
          label="Game name, keyword or Roblox link"
          placeholder="Name, keyword or game link"
          value={params.get('q')}
          onCommit={(v) => {
            if (!v || !openLink.open(v)) update({ q: v });
          }}
        />
        <Commit
          type="text"
          label="Developer or studio"
          placeholder="Developer or studio"
          value={params.get('creator')}
          onCommit={(v) => update({ creator: v })}
        />
      </Group>
      <Group title="Genre and tags">
        <Select
          aria-label="Genre"
          value={genre ?? ''}
          onChange={(e) => update({ genre: e.target.value || null, subgenre: null })}
          className="h-7 text-xs"
        >
          <option value="">All genres</option>
          {(facets.data?.genres ?? []).map((g) => (
            <option key={g.name} value={g.name}>
              {g.name} ({g.games})
            </option>
          ))}
        </Select>
        <Select
          aria-label="Tag"
          value={params.get('subgenre') ?? ''}
          onChange={(e) => update({ subgenre: e.target.value || null })}
          className="h-7 text-xs"
          disabled={subgenres.length === 0}
        >
          <option value="">{subgenres.length ? 'All tags' : 'No tags for this genre'}</option>
          {subgenres.map((s) => (
            <option key={`${s.genre}:${s.name}`} value={s.name}>
              {s.name} ({s.games})
            </option>
          ))}
        </Select>
      </Group>
      <Group title="Momentum">
        <div className="flex flex-wrap gap-1.5">
          {MARKET_MOMENTUM.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={momentum.has(m)}
              onClick={() => toggleMomentum(m)}
              className={cn(
                'h-6 rounded-full px-2.5 text-xs hairline transition-colors',
                momentum.has(m) ? 'bg-fg text-bg' : 'bg-surface-2 text-fg-2 hover:text-fg',
              )}
            >
              {MOMENTUM_LABEL[m]}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 pt-1 text-xs text-fg-2">
          <input
            type="checkbox"
            checked={params.get('foundEarly') === 'true'}
            onChange={(e) => update({ foundEarly: e.target.checked ? 'true' : null })}
            className="accent-[var(--color-brand)]"
          />
          Found early only
        </label>
        <Commit
          label="Minimum opportunity score"
          placeholder="Min opportunity score (0-100)"
          value={params.get('minOpportunity')}
          onCommit={(v) => update({ minOpportunity: v })}
        />
      </Group>
      <Group title="Players">
        <Range
          params={params}
          update={update}
          label="Playing now"
          min="minPlaying"
          max="maxPlaying"
        />
        <Range
          params={params}
          update={update}
          label="Now vs highest we read"
          min="minPeakShare"
          max="maxPeakShare"
          suffix="%"
        />
      </Group>
      <Group title="Player growth">
        <Range
          params={params}
          update={update}
          label="Last 24 hours"
          min="minGrowth24h"
          max="maxGrowth24h"
          suffix="%"
        />
        <Range
          params={params}
          update={update}
          label="Last 7 days"
          min="minGrowth7d"
          max="maxGrowth7d"
          suffix="%"
        />
        <Range
          params={params}
          update={update}
          label="Last 30 days"
          min="minGrowth30d"
          max="maxGrowth30d"
          suffix="%"
        />
      </Group>
      <Group title="Visits">
        <Range
          params={params}
          update={update}
          label="Total visits"
          min="minVisits"
          max="maxVisits"
        />
        <div>
          <p className="mb-1 text-xs text-fg-2">Visit growth, 7 days</p>
          <Commit
            label="Minimum visit growth"
            placeholder="Min"
            suffix="%"
            value={params.get('minVisitGrowth7d')}
            onCommit={(v) => update({ minVisitGrowth7d: v })}
          />
        </div>
      </Group>
      <Group title="Engagement">
        <Range
          params={params}
          update={update}
          label="Like percentage"
          min="minLikeRatio"
          max="maxLikeRatio"
          suffix="%"
        />
        <div className="flex gap-1.5">
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs text-fg-2">Min likes</p>
            <Commit
              label="Minimum likes"
              value={params.get('minLikes')}
              onCommit={(v) => update({ minLikes: v })}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="mb-1 text-xs text-fg-2">Max dislikes</p>
            <Commit
              label="Maximum dislikes"
              value={params.get('maxDislikes')}
              onCommit={(v) => update({ maxDislikes: v })}
            />
          </div>
        </div>
      </Group>
      <Group title="Dates">
        <div>
          <p className="mb-1 text-xs text-fg-2">Created on Roblox</p>
          <div className="space-y-1.5">
            <Commit
              type="date"
              label="Created after"
              value={params.get('createdAfter')}
              onCommit={(v) => update({ createdAfter: v })}
            />
            <Commit
              type="date"
              label="Created before"
              value={params.get('createdBefore')}
              onCommit={(v) => update({ createdBefore: v })}
            />
          </div>
        </div>
        <div>
          <p className="mb-1 text-xs text-fg-2">First discovered by shipLua</p>
          <div className="space-y-1.5">
            <Commit
              type="date"
              label="Discovered after"
              value={params.get('discoveredAfter')}
              onCommit={(v) => update({ discoveredAfter: v })}
            />
            <Commit
              type="date"
              label="Discovered before"
              value={params.get('discoveredBefore')}
              onCommit={(v) => update({ discoveredBefore: v })}
            />
          </div>
        </div>
      </Group>
    </>
  );
}
