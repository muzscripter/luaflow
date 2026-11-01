'use client';

import {
  MARKET_OPPORTUNITY_KINDS,
  type MarketOpportunityCardDto,
  type MarketOpportunityKind,
} from '@luaflow/contracts';
import { Lock, Radar } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useOrg } from '@/components/app/org-context';
import { Spark } from '@/components/dash/spark';
import { ToggleGroup } from '@/components/dash/toggle-group';
import { EmptyState } from '@/components/states';
import { Select } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { useMarketFacets, useMarketOpportunities } from '@/lib/market';
import { GameImage, Growth, MomentumChip, formatDay, likePct, num } from './bits';
import { Reasons } from './game-intel-page';
import { SaveButton } from './save-button';
import { MarketMeta, MarketShell, Pager } from './shell';

const KIND_LABEL: Record<MarketOpportunityKind, string> = {
  all: 'Top opportunities',
  'found-early': 'Found early',
  emerging: 'Emerging',
  accelerating: 'Accelerating',
  breakout: 'Breakout hits',
  declining: 'Losing momentum',
};
const KIND_ABOUT: Record<MarketOpportunityKind, string> = {
  all: 'Ranked by opportunity score: weekly growth, the last 24 hours, room to grow, age, likes and visit growth. Shrinking games are left out.',
  'found-early':
    'Our first stored reading caught these under 1,000 players; they now average at least three times that.',
  emerging: 'Up 20%+ week over week while still under 20,000 average players.',
  accelerating: 'Growing over the week and still speeding up in the last 24 hours.',
  breakout: 'At least 2.5× last week’s players, with 300+ on average.',
  declining: 'Down 20%+ week over week: useful for spotting what stopped working.',
};
const SIZES = [
  { value: '', label: 'Any size' },
  { value: '1000', label: 'Under 1K playing' },
  { value: '10000', label: 'Under 10K playing' },
  { value: '50000', label: 'Under 50K playing' },
];

const isKind = (v: string | null): v is MarketOpportunityKind =>
  v !== null && (MARKET_OPPORTUNITY_KINDS as readonly string[]).includes(v);

/** Games worth studying before they are mainstream, each with the reason it was surfaced. */
export function OpportunitiesPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { href } = useOrg();
  const kind = isKind(params.get('kind')) ? (params.get('kind') as MarketOpportunityKind) : 'all';
  const genre = params.get('genre');
  const maxPlaying = params.get('maxPlaying');
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1);
  const query = new URLSearchParams({ kind, page: String(page) });
  if (genre) query.set('genre', genre);
  if (maxPlaying) query.set('maxPlaying', maxPlaying);
  const opp = useMarketOpportunities(query.toString());
  const facets = useMarketFacets();
  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in changes)) next.delete('page');
    router.replace(`${href('/market/opportunities')}?${next.toString()}`, { scroll: false });
  };
  const data = opp.data;
  return (
    <MarketShell
      title="Opportunities"
      description="Games gaining traction, explained. Every card says why it was surfaced and shows the readings behind it, so a large game that is simply popular never passes for an early find."
      meta={
        data ? (
          <MarketMeta isDemo={data.isDemo} observedAt={data.observedAt} cadence={data.cadence} />
        ) : null
      }
      filters={
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            label="Opportunity type"
            value={kind}
            onChange={(k) => go({ kind: k === 'all' ? null : k })}
            options={MARKET_OPPORTUNITY_KINDS.map((k) => ({
              value: k,
              label: `${KIND_LABEL[k]}${data ? ` ${data.counts[k] ?? 0}` : ''}`,
            }))}
            className="max-w-full overflow-x-auto"
          />
          <Select
            aria-label="Genre"
            value={genre ?? ''}
            onChange={(e) => go({ genre: e.target.value || null })}
            className="h-7 w-40 text-xs"
          >
            <option value="">All genres</option>
            {(facets.data?.genres ?? []).map((g) => (
              <option key={g.name} value={g.name}>
                {g.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Game size"
            value={maxPlaying ?? ''}
            onChange={(e) => go({ maxPlaying: e.target.value || null })}
            className="h-7 w-40 text-xs"
          >
            {SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </div>
      }
    >
      <p className="mb-4 max-w-3xl text-sm text-fg-2">{KIND_ABOUT[kind]}</p>
      {opp.isPending ? (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-44 animate-pulse rounded-xl bg-surface hairline" />
          ))}
        </div>
      ) : opp.isError ? (
        <EmptyState icon={Radar} title="Opportunities could not be loaded">
          {opp.error.message}
        </EmptyState>
      ) : data && data.cards.length === 0 && data.locked ? (
        <LockedOpportunities
          hidden={data.locked.hidden}
          visible={data.locked.visible}
          unlock={data.locked.unlock}
          previews={data.locked.previews}
        />
      ) : data && data.cards.length === 0 ? (
        <EmptyState icon={Radar} title="Nothing qualifies yet">
          Opportunities need at least a comparable week of readings per game. As history fills in,
          games show up here; nothing is labelled without the records behind it.
        </EmptyState>
      ) : data ? (
        <div className={cn('space-y-3 pb-16', opp.isPlaceholderData && 'opacity-60')}>
          {data.cards.map((c, i) => (
            <OpportunityCard
              key={c.game.universeId}
              card={c}
              rank={(page - 1) * data.pageSize + i + 1}
            />
          ))}
          {data.locked ? (
            <LockedOpportunities
              hidden={data.locked.hidden}
              visible={data.locked.visible}
              unlock={data.locked.unlock}
              previews={data.locked.previews}
            />
          ) : null}
          <Pager
            page={data.page}
            total={data.locked ? data.locked.visible : data.total}
            pageSize={data.pageSize}
            onPage={(p) => {
              go({ page: p === 1 ? null : String(p) });
              globalThis.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </div>
      ) : null}
    </MarketShell>
  );
}

/** Access screen for locked opportunities — copy comes from the API unlock payload when present. */
function LockedOpportunities({
  hidden,
  visible,
  unlock,
  previews = [],
}: {
  hidden: number;
  visible: number;
  unlock?: { title: string; body: string; cta: { label: string }; demoAvailable?: boolean } | null;
  previews?: { slot: number; genre: string | null; locked: true }[];
}) {
  const { href } = useOrg();
  return (
    <div className="space-y-3 rounded-xl bg-surface p-4 hairline">
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-9 items-center justify-center rounded-lg bg-brand/15 text-accent">
          <Lock className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {unlock?.title ??
              `${num(hidden)} more ${hidden === 1 ? 'opportunity' : 'opportunities'} on a bigger plan`}
          </p>
          <p className="text-xs text-fg-3">
            {unlock?.body ??
              `Your plan shows the top ${num(visible)}. Pro shows the top 25; Pro Plus and Enterprise show all of them.`}
          </p>
        </div>
        <Link
          href={href('/billing')}
          className="rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover"
        >
          {unlock?.cta.label ?? 'See plans'}
        </Link>
      </div>
      {previews.length > 0 ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {previews.map((preview) => (
            <li
              key={preview.slot}
              className="flex items-center gap-3 rounded-lg bg-bg-subtle px-3 py-2 text-sm"
            >
              <Lock className="size-3.5 shrink-0 text-fg-3" aria-hidden />
              <span className="min-w-0 truncate text-fg-3">Locked opportunity</span>
              {preview.genre ? (
                <span className="ml-auto shrink-0 text-2xs text-fg-3">{preview.genre}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ScoreRing({ score }: { score: number | null }) {
  const value = score ?? 0;
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-12 shrink-0" title="Opportunity score (0-100)">
      <svg viewBox="0 0 44 44" className="size-12 -rotate-90" aria-hidden>
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--color-surface-3)" strokeWidth="4" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--color-brand)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${(value / 100) * c} ${c}`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-sm tabular-nums">
        {score === null ? '—' : Math.round(score)}
      </span>
      <span className="sr-only">
        Opportunity score {score === null ? 'not available' : Math.round(score)}
      </span>
    </div>
  );
}

function OpportunityCard({ card, rank }: { card: MarketOpportunityCardDto; rank: number }) {
  const { href } = useOrg();
  const g = card.game;
  const ageDays = g.createdAt
    ? Math.round((Date.now() - Date.parse(g.createdAt)) / 86_400_000)
    : null;
  return (
    <article className="group relative grid gap-4 rounded-xl bg-surface p-4 hairline transition-shadow hover:shadow-pop md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="flex min-w-0 gap-3">
        <div className="relative aspect-video w-36 shrink-0 self-start overflow-hidden rounded-lg bg-surface-3">
          <GameImage game={g} className="size-full" />
          <span className="absolute top-1.5 left-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-black/60 px-1.5 font-mono text-2xs text-white">
            {rank}
          </span>
        </div>
        <div className="min-w-0 space-y-1">
          <h3 className="truncate text-sm font-medium">
            <Link
              href={href(`/market/${g.universeId}`)}
              className="outline-none after:absolute after:inset-0 after:content-[''] focus-visible:underline"
            >
              {g.name}
            </Link>
          </h3>
          <p className="truncate text-xs text-fg-3">
            {[g.creatorName, g.subgenre ?? g.genre].filter(Boolean).join(' · ')}
          </p>
          <div className="flex flex-wrap gap-1">
            {g.foundEarly ? (
              <span className="inline-flex h-5 items-center rounded-full bg-brand px-2 text-2xs font-medium text-white">
                Found early
              </span>
            ) : null}
            <MomentumChip momentum={g.momentum} />
          </div>
          <div className="relative z-10 pt-1">
            <SaveButton universeId={g.universeId} name={g.name} variant="button" />
          </div>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-3">
        <ScoreRing score={g.opportunity} />
        <div className="min-w-0 flex-1">
          <Spark
            values={card.daily.map((d) => d.avg)}
            width={240}
            height={56}
            className="w-full text-brand"
          />
          <p className="mt-1 text-2xs text-fg-3">
            {card.daily.length > 1
              ? `Daily average players, last ${card.daily.length} days`
              : 'History is still building'}
            {card.basis === '24h' ? (
              <span className="text-warn"> · scored on 24 h of readings, half confidence</span>
            ) : null}
          </p>
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        <dl className="grid grid-cols-4 gap-2 text-xs">
          {(
            [
              ['Playing', num(g.playing)],
              ['7 days', <Growth key="g" value={g.change7} />],
              ['24 hours', <Growth key="d" value={g.change1} />],
              ['Likes', likePct(g)],
              ['Peak read', num(g.peakPlaying)],
              ['To peak', card.daysToPeak === null ? '—' : `${Math.round(card.daysToPeak)}d`],
              ['Age', ageDays === null ? '—' : `${ageDays}d`],
              ['Found', formatDay(g.firstSeenAt).replace(/, \d{4}$/, '')],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="truncate text-2xs text-fg-3">{k}</dt>
              <dd className="truncate font-mono tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        <Reasons reasons={card.reasons} limit={3} />
      </div>
    </article>
  );
}
