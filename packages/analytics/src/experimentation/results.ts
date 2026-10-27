import type { ExperimentMetric, ExperimentResultsDto } from '@luaflow/contracts';
import {
  meanEstimate,
  proportionEstimate,
  relativeLift,
  sampleSizeMean,
  sampleSizeProportion,
  sampleVariance,
  srmPValue,
  twoProportionZTest,
  welchTTest,
  type Estimate,
  type MeanSample,
  type ProportionSample,
} from './stats.js';

/** Fewer players than this in any variant and no comparison is shown. */
export const MIN_USERS_PER_VARIANT = 100;
export const ALPHA = 0.05;
export const SRM_ALPHA = 0.001;

/** Per-variant sums from experiment_exposures joined to player days and events. */
export interface VariantAggregate {
  variantKey: string;
  exposed: number;
  d1: ProportionSample;
  d7: ProportionSample;
  sessions: MeanSample;
  playtime: MeanSample;
  revenue: MeanSample;
  payers: ProportionSample;
  errors: ProportionSample;
}

type MetricSample =
  { kind: 'proportion'; sample: ProportionSample } | { kind: 'mean'; sample: MeanSample };

export const METRIC_LABELS: Record<ExperimentMetric, string> = {
  d1_retention: 'D1 retention',
  d7_retention: 'D7 retention',
  sessions_per_user: 'sessions per player',
  playtime_per_user: 'playtime per player',
  payer_conversion: 'payer conversion',
  revenue_per_user: 'Robux per player',
  error_rate: 'share of players with an error',
};

/** Lower is better only for errors. */
export function higherIsBetter(metric: ExperimentMetric): boolean {
  return metric !== 'error_rate';
}

export function metricSample(agg: VariantAggregate, metric: ExperimentMetric): MetricSample {
  switch (metric) {
    case 'd1_retention':
      return { kind: 'proportion', sample: agg.d1 };
    case 'd7_retention':
      return { kind: 'proportion', sample: agg.d7 };
    case 'payer_conversion':
      return { kind: 'proportion', sample: agg.payers };
    case 'error_rate':
      return { kind: 'proportion', sample: agg.errors };
    case 'sessions_per_user':
      return { kind: 'mean', sample: agg.sessions };
    case 'playtime_per_user':
      return { kind: 'mean', sample: agg.playtime };
    case 'revenue_per_user':
      return { kind: 'mean', sample: agg.revenue };
  }
}

function estimateOf(m: MetricSample): Estimate {
  return m.kind === 'proportion' ? proportionEstimate(m.sample) : meanEstimate(m.sample);
}

interface Comparison {
  estimate: Estimate;
  lift: number | null;
  liftCi: [number, number] | null;
  pValue: number | null;
}

function compare(control: MetricSample, variant: MetricSample): Comparison {
  const c = estimateOf(control);
  const v = estimateOf(variant);
  const { lift, ci } = relativeLift(c, v);
  const test =
    control.kind === 'proportion' && variant.kind === 'proportion'
      ? twoProportionZTest(control.sample, variant.sample)
      : welchTTest(control.sample as MeanSample, variant.sample as MeanSample);
  return { estimate: v, lift, liftCi: ci, pValue: test.pValue };
}

function publicEstimate(e: Estimate) {
  return { mean: e.mean, ci: e.ci, users: e.users };
}

function worse(metric: ExperimentMetric, c: Comparison): boolean {
  if (c.pValue === null || c.pValue >= ALPHA || c.estimate.mean === null) return false;
  if (c.lift === null) return false;
  return higherIsBetter(metric) ? c.lift < 0 : c.lift > 0;
}

function better(metric: ExperimentMetric, c: Comparison): boolean {
  if (c.pValue === null || c.pValue >= ALPHA || c.lift === null) return false;
  return higherIsBetter(metric) ? c.lift > 0 : c.lift < 0;
}

export interface ResultsExperiment {
  id: string;
  status: string;
  primaryMetric: ExperimentMetric;
  guardrailMetrics: ExperimentMetric[];
  plannedMde: number | null;
  variants: { key: string; name: string; isControl: boolean; allocation: number }[];
}

const pct = (x: number) => `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(1)}%`;
const pFmt = (p: number) => (p < 0.001 ? 'p < 0.001' : `p = ${p.toFixed(3)}`);

const RANDOMIZED =
  'Players were assigned to variants at random, so this is a correlation in a randomized test: a difference this large would be unusual by chance alone, but it is one test of one change.';

/** Builds the results payload from per-variant sums. Pure: the SQL lives elsewhere. */
export function computeResults(
  experiment: ResultsExperiment,
  aggregates: VariantAggregate[],
  computedAt: Date,
): ExperimentResultsDto {
  const byKey = new Map(aggregates.map((a) => [a.variantKey, a]));
  const empty = (key: string): VariantAggregate => ({
    variantKey: key,
    exposed: 0,
    d1: { n: 0, successes: 0 },
    d7: { n: 0, successes: 0 },
    sessions: { n: 0, sum: 0, sumSquares: 0 },
    playtime: { n: 0, sum: 0, sumSquares: 0 },
    revenue: { n: 0, sum: 0, sumSquares: 0 },
    payers: { n: 0, successes: 0 },
    errors: { n: 0, successes: 0 },
  });
  const control = experiment.variants.find((v) => v.isControl) ?? experiment.variants[0];
  const controlAgg = control ? (byKey.get(control.key) ?? empty(control.key)) : empty('control');
  const primary = experiment.primaryMetric;

  const variants = experiment.variants.map((variant) => {
    const agg = byKey.get(variant.key) ?? empty(variant.key);
    const own = estimateOf(metricSample(agg, primary));
    const isControl = variant.key === control?.key;
    const cmp = isControl
      ? null
      : compare(metricSample(controlAgg, primary), metricSample(agg, primary));
    return {
      key: variant.key,
      name: variant.name,
      isControl,
      users: own.users,
      exposed: agg.exposed,
      primary: publicEstimate(own),
      lift: cmp?.lift ?? null,
      liftCi: cmp?.liftCi ?? null,
      pValue: cmp?.pValue ?? null,
      guardrails: experiment.guardrailMetrics.map((metric) => {
        const g = isControl
          ? null
          : compare(metricSample(controlAgg, metric), metricSample(agg, metric));
        return {
          metric,
          estimate: publicEstimate(g?.estimate ?? estimateOf(metricSample(agg, metric))),
          lift: g?.lift ?? null,
          pValue: g?.pValue ?? null,
          harmed: g ? worse(metric, g) : false,
        };
      }),
      comparison: cmp,
    };
  });

  const srmP = srmPValue(
    experiment.variants.map((v) => byKey.get(v.key)?.exposed ?? 0),
    experiment.variants.map((v) => v.allocation),
  );
  const srm = { pValue: srmP, mismatch: srmP !== null && srmP < SRM_ALPHA };
  const requiredPerVariant = requiredSample(experiment, controlAgg);

  const label = METRIC_LABELS[primary];
  const treatments = variants.filter((v) => !v.isControl);
  const minUsers = Math.min(...variants.map((v) => v.users));
  let verdict: ExperimentResultsDto['verdict'];
  let summary: string;

  if (variants.length === 0 || minUsers < MIN_USERS_PER_VARIANT) {
    verdict = experiment.status === 'RUNNING' ? 'collecting' : 'not_enough_data';
    const need = requiredPerVariant
      ? ` About ${requiredPerVariant.toLocaleString('en-US')} per variant are needed to detect the planned effect.`
      : '';
    summary =
      `Each variant needs at least ${MIN_USERS_PER_VARIANT} players with ${label} data before ShipLua compares them; the smallest has ${Number.isFinite(minUsers) ? minUsers : 0}.` +
      need +
      ' No difference can be read from these numbers yet.';
  } else if (srm.mismatch) {
    verdict = 'srm_warning';
    summary = `Exposures do not match the planned split (sample ratio mismatch, ${pFmt(srmP ?? 0)}). Usually assignment or exposure logging is broken for one variant, so the comparison cannot be trusted until that is fixed. Check that every variant logs its exposure the same way.`;
  } else if (treatments.some((v) => v.guardrails.some((g) => g.harmed))) {
    verdict = 'guardrail_harm';
    const harmed = treatments.flatMap((v) =>
      v.guardrails
        .filter((g) => g.harmed)
        .map(
          (g) =>
            `${v.name}: ${METRIC_LABELS[g.metric]} ${g.lift !== null ? pct(g.lift) : 'changed'} (${pFmt(g.pValue ?? 0)})`,
        ),
    );
    summary = `A guardrail metric got significantly worse than control: ${harmed.join('; ')}. ${RANDOMIZED} Look at this before shipping, whatever the primary metric says.`;
  } else {
    const winners = treatments.filter((v) => v.comparison && better(primary, v.comparison));
    const losers = treatments.filter((v) => v.comparison && worse(primary, v.comparison));
    const describe = (v: (typeof treatments)[number]) =>
      `${v.name} changed ${label} by ${pct(v.lift ?? 0)} versus control (95% interval ${pct(v.liftCi?.[0] ?? 0)} to ${pct(v.liftCi?.[1] ?? 0)}, ${pFmt(v.pValue ?? 1)})`;
    if (winners.length > 0) {
      verdict = 'variant_better';
      summary = `${winners.map(describe).join('; ')}. ${RANDOMIZED}`;
    } else if (losers.length > 0) {
      verdict = 'variant_worse';
      summary = `${losers.map(describe).join('; ')}. ${RANDOMIZED} Keeping control is the safer choice.`;
    } else {
      verdict = 'no_detectable_difference';
      const enough =
        requiredPerVariant !== null && minUsers < requiredPerVariant
          ? ` The test is still below the ${requiredPerVariant.toLocaleString('en-US')} players per variant planned for, so a real but small effect could be missed.`
          : '';
      summary = `No variant differs from control on ${label} by more than chance would explain (every p ≥ 0.05). That is not proof the variants are equal, only that this test cannot tell them apart.${enough}`;
    }
  }

  return {
    experimentId: experiment.id,
    primaryMetric: primary,
    variants: variants.map(({ comparison: _c, ...rest }) => rest),
    srm,
    requiredPerVariant,
    verdict,
    summary,
    computedAt: computedAt.toISOString(),
    // SDK data from the experience's own servers; ShipLua has no demo source for experiments.
    isDemo: false,
  };
}

function requiredSample(experiment: ResultsExperiment, control: VariantAggregate): number | null {
  if (experiment.plannedMde === null) return null;
  const m = metricSample(control, experiment.primaryMetric);
  if (m.kind === 'proportion') {
    if (m.sample.n < 30) return null;
    return sampleSizeProportion(m.sample.successes / m.sample.n, experiment.plannedMde);
  }
  if (m.sample.n < 30) return null;
  return sampleSizeMean(
    m.sample.sum / m.sample.n,
    Math.sqrt(sampleVariance(m.sample)),
    experiment.plannedMde,
  );
}
