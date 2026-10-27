/** A drop table's top tier with an optional pity system. Chances are fractions (0.01 = 1%). */
export interface PityConfig {
  /** Chance of the top tier on a normal open. */
  baseChance: number;
  /** Guaranteed on this open if nothing dropped before it (hard pity). */
  hardPity?: number | null | undefined;
  /** From this open on, the chance climbs by softStep per open (soft pity). */
  softStart?: number | null | undefined;
  softStep?: number | undefined;
  /** Added to the chance after every miss, reset on a hit (rising odds). */
  risePerMiss?: number | undefined;
}

export interface PityResult {
  /** Chance of the top tier on each open, given no hit yet (index 0 is the first open). */
  perOpen: number[];
  /** Chance to have hit by each open. */
  cumulative: number[];
  expectedOpens: number;
  /** One hit per this many opens on average, as a share. */
  effectiveRate: number;
  /** Opens by which half of players have hit, and nine in ten. */
  median: number;
  p90: number;
  /** The most opens anyone can need, or null when there is no guarantee. */
  worstCase: number | null;
}

const MAX_OPENS = 5000;

/** Per-open chance, survival and averages for a pity setup. Pure arithmetic, no randomness. */
export function simulatePity(config: PityConfig): PityResult {
  const base = Math.min(Math.max(config.baseChance, 0), 1);
  const hard = config.hardPity && config.hardPity > 0 ? Math.floor(config.hardPity) : null;
  const perOpen: number[] = [];
  const cumulative: number[] = [];
  let survive = 1;
  let expected = 0;
  let median = 0;
  let p90 = 0;
  const limit = hard ?? MAX_OPENS;
  for (let n = 1; n <= limit; n += 1) {
    let chance = base + (config.risePerMiss ?? 0) * (n - 1);
    if (config.softStart && n >= config.softStart) {
      chance += (config.softStep ?? 0) * (n - config.softStart + 1);
    }
    if (hard !== null && n === hard) chance = 1;
    chance = Math.min(Math.max(chance, 0), 1);
    perOpen.push(chance);
    expected += survive;
    survive *= 1 - chance;
    cumulative.push(1 - survive);
    if (!median && 1 - survive >= 0.5) median = n;
    if (!p90 && 1 - survive >= 0.9) p90 = n;
    if (survive <= 1e-9) break;
  }
  return {
    perOpen,
    cumulative,
    expectedOpens: expected,
    effectiveRate: expected > 0 ? 1 / expected : 0,
    median: median || limit,
    p90: p90 || limit,
    worstCase: hard ?? (perOpen.at(-1) === 1 ? perOpen.length : null),
  };
}
