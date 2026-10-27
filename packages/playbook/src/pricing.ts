/** Roblox keeps about 30% of a pass or product sale. Check the Creator Hub before relying on it. */
export const CREATOR_SHARE = 0.7;

export const PRICE_BANDS = [
  {
    id: 'starter',
    label: 'Starter',
    min: 1,
    max: 149,
    sells: 'A small cosmetic or boost that gets a first purchase',
  },
  {
    id: 'convenience',
    label: 'Convenience',
    min: 150,
    max: 449,
    sells: 'Time: auto collect, storage, speed',
  },
  {
    id: 'power',
    label: 'Luck and power',
    min: 450,
    max: 949,
    sells: 'Multipliers, luck and boosts',
  },
  {
    id: 'identity',
    label: 'Identity',
    min: 950,
    max: Number.POSITIVE_INFINITY,
    sells: 'VIP, exclusive areas, unique cosmetics',
  },
] as const;
export type PriceBandId = (typeof PRICE_BANDS)[number]['id'];

export interface LadderReview {
  items: { price: number; band: PriceBandId; net: number; endsInNine: boolean }[];
  missingBands: PriceBandId[];
  notes: string[];
}

export const bandFor = (price: number): PriceBandId =>
  (PRICE_BANDS.find((band) => price >= band.min && price <= band.max) ?? PRICE_BANDS[3]).id;

/** Reviews a set of Robux prices against the four step ladder. Advice only; prices are yours. */
export function reviewPriceLadder(prices: number[]): LadderReview {
  const clean = [
    ...new Set(prices.filter((p) => Number.isFinite(p) && p > 0).map(Math.round)),
  ].sort((a, b) => a - b);
  const items = clean.map((price) => ({
    price,
    band: bandFor(price),
    net: Math.floor(price * CREATOR_SHARE),
    endsInNine: price % 10 === 9,
  }));
  const present = new Set(items.map((item) => item.band));
  const missingBands = PRICE_BANDS.map((band) => band.id).filter((id) => !present.has(id));
  const notes: string[] = [];
  if (items.length === 0) {
    notes.push('Add your game pass and product prices to see the ladder.');
    return { items, missingBands, notes };
  }
  if (!present.has('starter')) {
    notes.push(
      'No starter item under 150 Robux. A cheap first purchase exists to break the threshold, not to make profit.',
    );
  }
  if (!present.has('convenience')) {
    notes.push('Nothing sells convenience (time saved), which players resent least.');
  }
  const unCharmed = items.filter((item) => item.band !== 'identity' && !item.endsInNine);
  if (unCharmed.length > 0) {
    notes.push(
      `${unCharmed.map((item) => item.price).join(', ')}: prices below the identity band usually read better ending in 9 (for example 499 rather than 500).`,
    );
  }
  const ninesAtTop = items.filter((item) => item.band === 'identity' && item.endsInNine);
  if (ninesAtTop.length > 0) {
    notes.push(
      `${ninesAtTop.map((item) => item.price).join(', ')}: status items often read as more premium at a round price (1000 rather than 999).`,
    );
  }
  if (missingBands.length === 0 && notes.length === 0) {
    notes.push('Every band is covered. Compare payer conversion and spend per payer to tune it.');
  }
  return { items, missingBands, notes };
}
