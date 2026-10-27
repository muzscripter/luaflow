/**
 * Frequentist statistics for experiment results. Pure functions, no I/O. Accuracy targets are
 * product ones (p-values to about 1e-7, enough to tell 0.049 from 0.051 and to flag 0.001), not
 * those of a statistics library.
 */

/** Two-sided 95% normal critical value. */
export const Z_975 = 1.959963984540054;
/** One-sided 80% normal quantile (power 0.8). */
export const Z_80 = 0.8416212335729143;

const EPS = 1e-14;
const MAX_ITER = 500;

/** ln Γ(x) for x > 0 (Lanczos, g = 7, n = 9). */
export function lnGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lnGamma(1 - x);
  const z = x - 1;
  let a = c[0] ?? 0;
  const t = z + 7.5;
  for (let i = 1; i < 9; i++) a += (c[i] ?? 0) / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularized lower incomplete gamma P(a, x). */
export function gammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  if (x < a + 1) {
    // Series.
    let sum = 1 / a;
    let term = sum;
    for (let n = 1; n < MAX_ITER; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * EPS) break;
    }
    return Math.min(1, sum * Math.exp(-x + a * Math.log(x) - lnGamma(a)));
  }
  return 1 - gammaQ(a, x);
}

/** Regularized upper incomplete gamma Q(a, x) = 1 - P(a, x), accurate in the far tail. */
export function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  if (x < a + 1) return 1 - gammaP(a, x);
  // Continued fraction (modified Lentz).
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < MAX_ITER; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < EPS) break;
  }
  return Math.max(0, Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h);
}

/** Standard normal CDF, through erfc(x) = Q(1/2, x²) so tails stay accurate. */
export function normalCdf(z: number): number {
  if (!Number.isFinite(z)) return z > 0 ? 1 : 0;
  const tail = 0.5 * gammaQ(0.5, (z * z) / 2);
  return z >= 0 ? 1 - tail : tail;
}

/** Two-sided p-value of a standard normal statistic. */
export function twoSidedNormalP(z: number): number {
  if (!Number.isFinite(z)) return 0;
  return Math.min(1, gammaQ(0.5, (z * z) / 2));
}

/** Continued fraction for the regularized incomplete beta function. */
function betaContinuedFraction(a: number, b: number, x: number): number {
  const tiny = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAX_ITER; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + aa / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function betaIncomplete(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(
    lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) return (front * betaContinuedFraction(a, b, x)) / a;
  return 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
}

/** Two-sided p-value of a Student t statistic with `df` degrees of freedom. */
export function twoSidedTP(t: number, df: number): number {
  if (!Number.isFinite(t)) return 0;
  if (!(df > 0)) return 1;
  // Beyond a few thousand degrees of freedom t is normal for every purpose here.
  if (df > 5_000) return twoSidedNormalP(t);
  return Math.min(1, betaIncomplete(df / (df + t * t), df / 2, 0.5));
}

/** Upper-tail p-value of a chi-square statistic. */
export function chiSquareP(statistic: number, df: number): number {
  if (!(df > 0)) return 1;
  if (statistic <= 0) return 1;
  return gammaQ(df / 2, statistic / 2);
}

// ───────────── Summaries ─────────────

/** A 0/1 metric per player: retention, conversion, "had an error". */
export interface ProportionSample {
  n: number;
  successes: number;
}

/** A numeric metric per player, kept as running sums. */
export interface MeanSample {
  n: number;
  sum: number;
  sumSquares: number;
}

export interface Estimate {
  mean: number | null;
  ci: [number, number] | null;
  /** Variance of the mean (squared standard error); null without data. */
  varianceOfMean: number | null;
  users: number;
}

/** Proportion with a Wilson 95% interval (sensible near 0 and 1 and for small n). */
export function proportionEstimate(sample: ProportionSample): Estimate {
  const { n, successes } = sample;
  if (n <= 0) return { mean: null, ci: null, varianceOfMean: null, users: 0 };
  const p = successes / n;
  const z2 = Z_975 * Z_975;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (Z_975 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return {
    mean: p,
    ci: [Math.max(0, center - half), Math.min(1, center + half)],
    varianceOfMean: (p * (1 - p)) / n,
    users: n,
  };
}

/** Unbiased sample variance from running sums; 0 for a single value. */
export function sampleVariance(sample: MeanSample): number {
  if (sample.n < 2) return 0;
  const mean = sample.sum / sample.n;
  return Math.max(0, (sample.sumSquares - sample.n * mean * mean) / (sample.n - 1));
}

/** Mean with a normal 95% interval. */
export function meanEstimate(sample: MeanSample): Estimate {
  if (sample.n <= 0) return { mean: null, ci: null, varianceOfMean: null, users: 0 };
  const mean = sample.sum / sample.n;
  const v = sampleVariance(sample) / sample.n;
  const half = Z_975 * Math.sqrt(v);
  return { mean, ci: [mean - half, mean + half], varianceOfMean: v, users: sample.n };
}

// ───────────── Tests ─────────────

export interface TestResult {
  statistic: number | null;
  pValue: number | null;
}

/** Pooled two-proportion z test (two-sided). */
export function twoProportionZTest(
  control: ProportionSample,
  variant: ProportionSample,
): TestResult {
  if (control.n <= 0 || variant.n <= 0) return { statistic: null, pValue: null };
  const p1 = control.successes / control.n;
  const p2 = variant.successes / variant.n;
  const pooled = (control.successes + variant.successes) / (control.n + variant.n);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / control.n + 1 / variant.n));
  if (se === 0) return { statistic: 0, pValue: 1 };
  const z = (p2 - p1) / se;
  return { statistic: z, pValue: twoSidedNormalP(z) };
}

/** Welch's unequal-variance t test (two-sided) with Welch–Satterthwaite degrees of freedom. */
export function welchTTest(
  control: MeanSample,
  variant: MeanSample,
): TestResult & { df: number | null } {
  if (control.n < 2 || variant.n < 2) return { statistic: null, pValue: null, df: null };
  const v1 = sampleVariance(control) / control.n;
  const v2 = sampleVariance(variant) / variant.n;
  const se2 = v1 + v2;
  const diff = variant.sum / variant.n - control.sum / control.n;
  if (se2 === 0) {
    return diff === 0
      ? { statistic: 0, pValue: 1, df: control.n + variant.n - 2 }
      : { statistic: null, pValue: null, df: null };
  }
  const t = diff / Math.sqrt(se2);
  const df = (se2 * se2) / ((v1 * v1) / (control.n - 1) + (v2 * v2) / (variant.n - 1));
  return { statistic: t, pValue: twoSidedTP(t, df), df };
}

/**
 * Relative lift (variant / control - 1) with a 95% interval by the delta method:
 * Var(m₁/m₀) ≈ Var(m₁)/m₀² + m₁²·Var(m₀)/m₀⁴.
 */
export function relativeLift(
  control: Estimate,
  variant: Estimate,
): { lift: number | null; ci: [number, number] | null } {
  if (
    control.mean === null ||
    variant.mean === null ||
    control.varianceOfMean === null ||
    variant.varianceOfMean === null ||
    control.mean === 0
  ) {
    return { lift: null, ci: null };
  }
  const m0 = control.mean;
  const m1 = variant.mean;
  const ratio = m1 / m0;
  const variance =
    variant.varianceOfMean / (m0 * m0) + (m1 * m1 * control.varianceOfMean) / m0 ** 4;
  const half = Z_975 * Math.sqrt(variance);
  return { lift: ratio - 1, ci: [ratio - 1 - half, ratio - 1 + half] };
}

/**
 * Sample ratio mismatch: chi-square goodness of fit of observed exposures against the planned
 * allocation (weights need not sum to 1). Null without exposures.
 */
export function srmPValue(observed: readonly number[], weights: readonly number[]): number | null {
  const total = observed.reduce((a, b) => a + b, 0);
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || weightSum <= 0 || observed.length !== weights.length || observed.length < 2) {
    return null;
  }
  let statistic = 0;
  for (let i = 0; i < observed.length; i++) {
    const expected = (total * (weights[i] ?? 0)) / weightSum;
    if (expected <= 0) continue;
    statistic += ((observed[i] ?? 0) - expected) ** 2 / expected;
  }
  return chiSquareP(statistic, observed.length - 1);
}

// ───────────── Planning ─────────────

/**
 * Players per variant to detect a relative change `mde` from baseline rate `p` at alpha 0.05
 * (two-sided) and power 0.8.
 */
export function sampleSizeProportion(baseline: number, mde: number): number | null {
  if (!(baseline > 0 && baseline < 1) || !(mde > 0)) return null;
  const p2 = baseline * (1 + mde);
  if (p2 >= 1) return null;
  const delta = p2 - baseline;
  const z = Z_975 + Z_80;
  const n = (z * z * (baseline * (1 - baseline) + p2 * (1 - p2))) / (delta * delta);
  return Math.ceil(n);
}

/**
 * Players per variant to detect a relative change `mde` in a mean with standard deviation `sd`
 * at alpha 0.05 (two-sided) and power 0.8.
 */
export function sampleSizeMean(mean: number, sd: number, mde: number): number | null {
  if (mean === 0 || !(sd > 0) || !(mde > 0)) return null;
  const delta = Math.abs(mean) * mde;
  const z = Z_975 + Z_80;
  return Math.ceil((2 * z * z * sd * sd) / (delta * delta));
}
