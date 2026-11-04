'use client';

import type {
  PriceBuyerGroupDto,
  PriceSimProductDto,
  PriceSimQuery,
  PriceSimResultDto,
  SaveExperimentRequest,
} from '@luaflow/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from './api';

/*
 * Price simulator: "At R$X, about N of today's buyers still buy". An estimate, built from the
 * game's real buyers, never a promise:
 *  - A buyer who already paid at least X for one item in this game is counted as likely to buy
 *    at X too (90%): they have shown they spend that much here.
 *  - Everyone else follows a simple sensitivity curve, (old / new) ^ k. k is larger for light
 *    spenders, phones and regions where Robux cost more of a week's pocket money, smaller for
 *    big spenders. The numbers below are rules of thumb, not measured for this game: that is
 *    what the A/B price test is for.
 *  - A cut keeps every current buyer and adds some new ones by the same curve, capped at double.
 */

/** Below this many buyers of a product the simulator says there is not enough data. */
export const MIN_PAYERS = 30;
/** Prices the slider offers, as multiples of today's price. */
export const MIN_FACTOR = 0.25;
export const MAX_FACTOR = 4;

const BASE_K: Record<PriceBuyerGroupDto['tier'], number> = { light: 1.6, regular: 1.1, big: 0.6 };
const PLATFORM_K: Record<PriceBuyerGroupDto['platform'], number> = {
  mobile: 0.2,
  console: 0.1,
  desktop: 0,
  other: 0.1,
};
const REGION_K: Record<PriceBuyerGroupDto['region'], number> = {
  na: 0,
  europe: 0,
  apac: 0.1,
  latam: 0.3,
  other: 0.3,
};
/** Share of buyers who already paid at least the new price that are counted as still buying. */
const PROVEN = 0.9;

export const TIER_LABEL: Record<PriceBuyerGroupDto['tier'], string> = {
  light: 'Light spenders (under R$500 in this game)',
  regular: 'Regular spenders (R$500 to R$4,999)',
  big: 'Big spenders (R$5,000 and up)',
};

export function sensitivity(group: Pick<PriceBuyerGroupDto, 'tier' | 'platform' | 'region'>) {
  return BASE_K[group.tier] + PLATFORM_K[group.platform] + REGION_K[group.region];
}

export interface PriceEstimate {
  price: number;
  /** Today's buyers who are estimated to still buy at the new price. */
  keep: number;
  /** New buyers a lower price might add (0 for a raise). */
  extra: number;
  /** Robux at today's price and estimated at the new one, same buyers, same period. */
  robuxNow: number;
  robuxThen: number;
  byTier: { tier: PriceBuyerGroupDto['tier']; buyers: number; keep: number }[];
}

export function simulatePrice(product: PriceSimProductDto, price: number): PriceEstimate {
  const old = product.price;
  const tiers = new Map<PriceBuyerGroupDto['tier'], { buyers: number; keep: number }>();
  let keep = 0;
  let extra = 0;
  for (const group of product.groups) {
    const k = sensitivity(group);
    let kept: number;
    if (price <= old) {
      kept = group.buyers;
      extra += group.buyers * Math.min(1, (old / price) ** k - 1);
    } else if (group.maxPaid >= price) {
      kept = group.buyers * PROVEN;
    } else {
      kept = group.buyers * (old / price) ** k;
    }
    keep += kept;
    const tier = tiers.get(group.tier) ?? { buyers: 0, keep: 0 };
    tier.buyers += group.buyers;
    tier.keep += kept;
    tiers.set(group.tier, tier);
  }
  // Grouped buyers can be fewer than the product's buyers when only the first 5,000 were read.
  const read = product.groups.reduce((sum, g) => sum + g.buyers, 0);
  const scale = read > 0 ? product.buyers / read : 0;
  const perBuyer = product.buyers > 0 ? product.purchases / product.buyers : 1;
  return {
    price,
    keep: Math.round(keep * scale),
    extra: Math.round(extra * scale),
    robuxNow: product.buyers * perBuyer * old,
    robuxThen: (keep + extra) * scale * perBuyer * price,
    byTier: (['light', 'regular', 'big'] as const).flatMap((tier) => {
      const t = tiers.get(tier);
      return t
        ? [{ tier, buyers: Math.round(t.buyers * scale), keep: Math.round(t.keep * scale) }]
        : [];
    }),
  };
}

/** Slider stops: round Robux prices between a quarter and 4× today's price. */
export function priceSteps(price: number): number[] {
  const steps = new Set<number>();
  const lo = Math.max(1, Math.round(price * MIN_FACTOR));
  const hi = Math.round(price * MAX_FACTOR);
  const step = price < 50 ? 1 : price < 200 ? 5 : price < 1000 ? 25 : 100;
  for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) steps.add(Math.max(1, p));
  steps.add(price);
  return [...steps].sort((a, b) => a - b);
}

/**
 * A one-click A/B price test, saved as a draft: half of new players get today's price, half the
 * new one, judged on Robux per player with buyer share as a guardrail. Starting it still needs a
 * person with release rights.
 */
export function priceTestDraft(
  product: PriceSimProductDto,
  label: string,
  price: number,
): SaveExperimentRequest {
  const slug = label.replace(/[^A-Za-z0-9]+/g, '').slice(0, 40) || 'Product';
  return {
    key: `Price_${slug}_${price}`.slice(0, 64),
    name: `Price test: ${label} R$${product.price} vs R$${price}`.slice(0, 100),
    description:
      `Roblox sets one price per item, so make a second ${
        product.productType === 'gamepass' ? 'game pass' : 'developer product'
      } at R$${price} and prompt it when ShipLua:GetVariant returns NewPrice. ` +
      'Players who already own the item are not affected.',
    hypothesis: `At R$${price}, Robux per player ${
      price > product.price ? 'holds or rises even with fewer buyers' : 'rises from more buyers'
    }.`,
    targetBuild: null,
    segmentId: null,
    enrollmentPercent: 100,
    primaryMetric: 'revenue_per_user',
    guardrailMetrics: ['payer_conversion'],
    plannedMde: null,
    plannedStartAt: null,
    plannedEndAt: null,
    variants: [
      {
        key: 'Current',
        name: `R$${product.price}`,
        isControl: true,
        allocation: 50,
        value: product.price,
      },
      { key: 'NewPrice', name: `R$${price}`, isControl: false, allocation: 50, value: price },
    ],
  };
}

export function usePriceSim(
  orgId: string,
  projectId: string,
  csrfToken: string,
  query: PriceSimQuery,
  enabled = true,
) {
  return useQuery({
    queryKey: ['orgs', orgId, 'projects', projectId, 'price-sim', query.from, query.to],
    queryFn: () =>
      apiFetch<PriceSimResultDto>(`/orgs/${orgId}/projects/${projectId}/analytics/price-sim`, {
        method: 'POST',
        body: query,
        csrfToken,
      }),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: 5 * 60_000,
  });
}
