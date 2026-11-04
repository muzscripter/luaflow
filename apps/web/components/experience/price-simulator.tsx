'use client';

import type { GameStoreDto, PriceSimProductDto } from '@luaflow/contracts';
import { useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useOrg } from '@/components/app/org-context';
import { rangeDays } from '@/components/dash/range';
import { DashCard, MoreFold, VerdictChip } from '@/components/dash';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/toaster';
import { apiFetch } from '@/lib/api';
import { errorMessage } from '@/lib/api-errors';
import { useExperimentationMutations } from '@/lib/experimentation';
import { shiftDay } from '@/lib/game-metrics';
import {
  MIN_PAYERS,
  priceSteps,
  priceTestDraft,
  simulatePrice,
  TIER_LABEL,
  usePriceSim,
} from '@/lib/price-sim';
import { useExperience } from './experience-context';
import { useMetricWindow } from './game-metrics';

const robux = (n: number) => `R$${Math.round(n).toLocaleString('en')}`;

/**
 * Price simulator (needs the SDK): pick a product, move the price, and read how many of today's
 * real buyers would likely still buy, as an estimate. One click drafts an A/B price test.
 */
export function PriceSimulator() {
  const { org, csrfToken } = useOrg();
  const { project, href } = useExperience();
  const { range } = useMetricWindow();
  const query = useMemo(() => {
    const to = new Date().toISOString().slice(0, 10);
    return { from: shiftDay(to, -(Math.max(28, rangeDays(range)) - 1)), to };
  }, [range]);
  const sim = usePriceSim(org.id, project.id, csrfToken, query);
  const store = useQuery({
    queryKey: ['orgs', org.id, 'projects', project.id, 'store'] as const,
    queryFn: () => apiFetch<GameStoreDto>(`/orgs/${org.id}/store?projectId=${project.id}`),
    staleTime: 60_000,
  });
  const names = useMemo(() => {
    const map = new Map<string, { name: string; managed: boolean }>();
    for (const item of [
      ...(store.data?.gamePasses.items ?? []),
      ...(store.data?.developerProducts.items ?? []),
    ]) {
      map.set(item.id, { name: item.name, managed: item.managedPricing });
    }
    return map;
  }, [store.data]);
  const label = (p: PriceSimProductDto) =>
    (p.productId && names.get(p.productId)?.name) || p.name.replace(/:/g, ' ');

  const products = sim.data?.products ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const product = products.find((p) => p.name === picked) ?? products[0];

  return (
    <DashCard
      title="Price simulator"
      description={`From this game’s real buyers in the last ${Math.max(28, rangeDays(range))} days. An estimate, not a promise.`}
      padding="none"
    >
      {sim.isPending ? (
        <p className="px-3 py-4 text-sm text-fg-3">Reading this game’s buyers…</p>
      ) : !sim.data || sim.data.payers === 0 || !product ? (
        <div className="flex flex-wrap items-center gap-3 px-3 py-4">
          <p className="flex-1 text-sm text-fg-2">
            No purchases from the shipLua SDK yet. Track purchases with the SDK and this fills in.
          </p>
          <Button asChild size="sm" variant="secondary">
            <Link href={href('integration')}>Set up the SDK</Link>
          </Button>
        </div>
      ) : (
        <>
          <label className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 text-xs text-fg-3">
            Item
            <span className="min-w-56">
              <Select
                aria-label="Item to price"
                value={product.name}
                onChange={(e) => setPicked(e.target.value)}
              >
                {products.map((p) => (
                  <option key={p.name} value={p.name}>
                    {label(p)} · {robux(p.price)} · {p.buyers.toLocaleString('en')} buyers
                  </option>
                ))}
              </Select>
            </span>
          </label>
          {product.buyers < MIN_PAYERS ? (
            <p className="px-3 py-4 text-sm text-fg-2">
              Not enough data yet: {product.buyers} {product.buyers === 1 ? 'player' : 'players'}{' '}
              bought {label(product)} in this range, and the estimate needs about {MIN_PAYERS}. Pick
              a longer range or a bigger seller.
            </p>
          ) : (
            <Simulation
              key={product.name}
              product={product}
              label={label(product)}
              managed={Boolean(product.productId && names.get(product.productId)?.managed)}
            />
          )}
        </>
      )}
    </DashCard>
  );
}

function Simulation({
  product,
  label,
  managed,
}: {
  product: PriceSimProductDto;
  label: string;
  managed: boolean;
}) {
  const { org, csrfToken, can } = useOrg();
  const { project, href } = useExperience();
  const router = useRouter();
  const toast = useToast();
  const mutations = useExperimentationMutations(org.id, project.id, csrfToken);
  const steps = useMemo(() => priceSteps(product.price), [product.price]);
  const [index, setIndex] = useState(() => steps.indexOf(product.price));
  const price = steps[index] ?? product.price;
  const e = simulatePrice(product, price);
  const change = e.robuxNow > 0 ? (e.robuxThen - e.robuxNow) / e.robuxNow : 0;
  const same = price === product.price;
  const verdict = same ? 'unknown' : change > 0.03 ? 'good' : change < -0.03 ? 'fix' : 'watch';

  const draftTest = () =>
    mutations.saveExperiment.mutate(
      { body: priceTestDraft(product, label, price) },
      {
        onSuccess: (experiment) => {
          toast({ title: 'Price test drafted', description: 'Check it, then start it.' });
          router.push(`${href('experiments')}/${experiment.id}`);
        },
        onError: (error) =>
          toast({ title: 'Price test not drafted', description: errorMessage(error) }),
      },
    );

  return (
    <div className="space-y-3 px-3 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs text-fg-3">Price</span>
        <input
          type="range"
          aria-label={`New price for ${label}`}
          min={0}
          max={steps.length - 1}
          value={index}
          onChange={(event) => setIndex(Number(event.target.value))}
          className="min-w-40 flex-1 accent-[var(--color-accent)]"
        />
        <span className="w-20 text-right text-lg font-semibold text-fg tabular-nums">
          {robux(price)}
        </span>
      </div>
      <p className="text-sm text-fg">
        {same ? null : (
          <span className="mr-2 inline-flex rounded-sm bg-surface-3 px-1.5 py-0.5 align-middle text-2xs font-medium text-fg-2 hairline">
            Estimate
          </span>
        )}
        {same ? (
          <>
            Today: {product.buyers.toLocaleString('en')} buyers at {robux(product.price)}. Move the
            price to see an estimate.
          </>
        ) : price > product.price ? (
          <>
            At {robux(price)}, about <strong>{e.keep.toLocaleString('en')}</strong> of today’s{' '}
            {product.buyers.toLocaleString('en')} buyers still buy.
          </>
        ) : (
          <>
            At {robux(price)}, all {product.buyers.toLocaleString('en')} of today’s buyers still
            buy, and maybe <strong>{e.extra.toLocaleString('en')}</strong> more.
          </>
        )}
      </p>
      {same ? null : (
        <div className="flex flex-wrap items-center gap-2">
          <VerdictChip
            verdict={verdict}
            label={
              verdict === 'good'
                ? 'Likely more Robux'
                : verdict === 'fix'
                  ? 'Likely fewer Robux'
                  : 'About the same Robux'
            }
          />
          <span className="text-xs text-fg-3 tabular-nums">
            {robux(e.robuxNow)} → about {robux(e.robuxThen)} for the same period (
            {change >= 0 ? '+' : ''}
            {Math.round(change * 100)}%), before Roblox’s cut
          </span>
        </div>
      )}
      <MoreFold foldKey="lf:price-sim-why" label="How this is estimated" hint="By spender tier">
        <ul className="space-y-1 text-xs text-fg-2">
          {e.byTier.map((t) => (
            <li key={t.tier} className="flex gap-2">
              <span className="w-24 shrink-0 text-right text-fg tabular-nums">
                {t.keep.toLocaleString('en')} of {t.buyers.toLocaleString('en')}
              </span>
              <span>{TIER_LABEL[t.tier]}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-2xs leading-5 text-fg-3">
          Buyers who already paid this much for one item here are counted as likely to keep buying.
          Others drop off faster for light spenders, phones and regions where Robux cost more. These
          are rules of thumb, not measured for this game: an A/B test measures it.
        </p>
      </MoreFold>
      {managed ? (
        <p className="text-2xs text-status-warn">
          Roblox already adjusts this item’s price by region, so a test may work against that.
        </p>
      ) : null}
      {can('experiment.manage') && !same ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <Button size="sm" disabled={mutations.saveExperiment.isPending} onClick={draftTest}>
            <FlaskConical aria-hidden />
            Test {robux(price)} vs {robux(product.price)}
          </Button>
          <span className="text-2xs text-fg-3">
            Drafts an A/B test, half of players each. Nothing changes until someone starts it.
          </span>
        </div>
      ) : null}
    </div>
  );
}
