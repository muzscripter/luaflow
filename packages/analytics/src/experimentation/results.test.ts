import { ExperimentResultsSchema } from '@luaflow/contracts';
import { describe, expect, it } from 'vitest';
import { computeResults, type ResultsExperiment, type VariantAggregate } from './results.js';

const experiment: ResultsExperiment = {
  id: '0190f0b8-0000-7000-8000-000000000009',
  status: 'RUNNING',
  primaryMetric: 'd1_retention',
  guardrailMetrics: ['error_rate', 'revenue_per_user'],
  plannedMde: 0.1,
  variants: [
    { key: 'control', name: 'Control', isControl: true, allocation: 50 },
    { key: 'short', name: 'Short tutorial', isControl: false, allocation: 50 },
  ],
};

function agg(
  key: string,
  exposed: number,
  d1: number,
  over: Partial<VariantAggregate> = {},
): VariantAggregate {
  return {
    variantKey: key,
    exposed,
    d1: { n: exposed, successes: d1 },
    d7: { n: 0, successes: 0 },
    sessions: { n: exposed, sum: exposed * 2, sumSquares: exposed * 5 },
    playtime: { n: exposed, sum: exposed * 600, sumSquares: exposed * 600 * 600 * 2 },
    revenue: { n: exposed, sum: exposed * 10, sumSquares: exposed * 400 },
    payers: { n: exposed, successes: Math.round(exposed * 0.05) },
    errors: { n: exposed, successes: Math.round(exposed * 0.02) },
    ...over,
  };
}

const at = new Date('2026-10-27T12:00:00Z');
const run = (a: VariantAggregate[], e: ResultsExperiment = experiment) => {
  const result = computeResults(e, a, at);
  // Always a valid contract payload.
  ExperimentResultsSchema.parse(result);
  return result;
};

describe('experiment verdicts', () => {
  it('waits for 100 players per variant', () => {
    const r = run([agg('control', 80, 20), agg('short', 500, 200)]);
    expect(r.verdict).toBe('collecting');
    expect(r.summary).not.toMatch(/significant|better|worse/i);
    expect(run([], { ...experiment, status: 'COMPLETED' }).verdict).toBe('not_enough_data');
  });

  it('flags sample ratio mismatch before reading results', () => {
    const r = run([agg('control', 5000, 1000), agg('short', 5600, 1500)]);
    expect(r.srm.mismatch).toBe(true);
    expect(r.verdict).toBe('srm_warning');
  });

  it('reports a better variant only with p < 0.05, in plain randomized-test language', () => {
    const r = run([agg('control', 5000, 1000), agg('short', 5000, 1150)]);
    expect(r.verdict).toBe('variant_better');
    const short = r.variants.find((v) => v.key === 'short');
    expect(short?.pValue).toBeLessThan(0.05);
    expect(short?.lift).toBeCloseTo(0.15, 6);
    expect(short?.liftCi?.[0]).toBeGreaterThan(0);
    expect(r.summary).toContain('correlation in a randomized test');
    expect(r.variants[0]?.isControl).toBe(true);
    expect(r.variants[0]?.lift).toBeNull();
  });

  it('reports a worse variant', () => {
    const r = run([agg('control', 5000, 1000), agg('short', 5000, 850)]);
    expect(r.verdict).toBe('variant_worse');
  });

  it('says no detectable difference without claiming equality', () => {
    const r = run([agg('control', 5000, 1000), agg('short', 5000, 1010)]);
    expect(r.verdict).toBe('no_detectable_difference');
    expect(r.summary).toMatch(/not proof/);
    expect(r.summary).not.toMatch(/correlation in a randomized test/);
    expect(r.requiredPerVariant).toBe(6507);
    expect(r.summary).toContain('6,507');
  });

  it('puts a harmed guardrail ahead of a primary win', () => {
    const r = run([
      agg('control', 5000, 1000),
      agg('short', 5000, 1150, { errors: { n: 5000, successes: 200 } }),
    ]);
    expect(r.verdict).toBe('guardrail_harm');
    const g = r.variants[1]?.guardrails.find((x) => x.metric === 'error_rate');
    expect(g?.harmed).toBe(true);
    expect(g?.lift).toBeGreaterThan(0);
    // Fewer errors is not harm.
    const fine = run([
      agg('control', 5000, 1000, { errors: { n: 5000, successes: 200 } }),
      agg('short', 5000, 1150, { errors: { n: 5000, successes: 100 } }),
    ]);
    expect(fine.verdict).toBe('variant_better');
  });

  it('uses Welch t for mean metrics', () => {
    const r = run(
      [
        agg('control', 2000, 400, { revenue: { n: 2000, sum: 20_000, sumSquares: 2000 * 500 } }),
        agg('short', 2000, 400, { revenue: { n: 2000, sum: 24_000, sumSquares: 2000 * 644 } }),
      ],
      { ...experiment, primaryMetric: 'revenue_per_user', guardrailMetrics: [] },
    );
    const short = r.variants[1];
    expect(short?.primary.mean).toBe(12);
    expect(short?.lift).toBeCloseTo(0.2, 6);
    expect(short?.pValue).toBeLessThan(0.05);
    expect(r.verdict).toBe('variant_better');
  });
});

describe('reading a result honestly', () => {
  const started = new Date('2026-10-13T12:00:00Z');
  const ended = new Date('2026-10-27T12:00:00Z');
  const done: ResultsExperiment = {
    ...experiment,
    status: 'COMPLETED',
    startedAt: started,
    endedAt: ended,
  };

  it('warns against stopping a running test on an early win', () => {
    const r = run([agg('control', 5000, 1000), agg('short', 5000, 1150)], {
      ...experiment,
      startedAt: new Date('2026-10-24T12:00:00Z'),
    });
    expect(r.verdict).toBe('variant_better');
    expect(r.caveats.join(' ')).toMatch(/still running/);
    expect(r.caveats.join(' ')).toMatch(/ran 3 days/i);
    // No decision while it runs.
    expect(r.suggestedDecision).toBeNull();
  });

  it('suggests shipping a clear winner only once the test ended', () => {
    const r = run([agg('control', 7000, 1400), agg('short', 7000, 1610)], done);
    expect(r.caveats).toEqual([]);
    expect(r.suggestedDecision).toMatchObject({ decision: 'SHIP_VARIANT', variantKey: 'short' });
  });

  it('calls an under-sized test that ended inconclusive, and says why', () => {
    const r = run([agg('control', 3000, 600), agg('short', 3000, 610)], done);
    expect(r.verdict).toBe('no_detectable_difference');
    expect(r.suggestedDecision?.decision).toBe('INCONCLUSIVE');
    expect(r.caveats.join(' ')).toMatch(/below the 6,507 planned/);
  });

  it('makes no suggestion without enough players or with a broken split', () => {
    expect(run([agg('control', 50, 10), agg('short', 50, 30)], done).suggestedDecision).toBeNull();
    expect(
      run([agg('control', 5000, 1000), agg('short', 5600, 1500)], done).suggestedDecision,
    ).toBeNull();
  });

  it('keeps control when a guardrail is harmed', () => {
    const r = run(
      [
        agg('control', 5000, 1000),
        agg('short', 5000, 1150, { errors: { n: 5000, successes: 200 } }),
      ],
      done,
    );
    expect(r.suggestedDecision?.decision).toBe('KEEP_CONTROL');
  });

  it('notes the extra chance of a fluke with several variants', () => {
    const three: ResultsExperiment = {
      ...done,
      variants: [
        { key: 'control', name: 'Control', isControl: true, allocation: 34 },
        { key: 'a', name: 'A', isControl: false, allocation: 33 },
        { key: 'b', name: 'B', isControl: false, allocation: 33 },
      ],
    };
    const r = run([agg('control', 6800, 1360), agg('a', 6600, 1450), agg('b', 6600, 1320)], three);
    expect(r.verdict).toBe('variant_better');
    expect(r.caveats.join(' ')).toMatch(/2 variants were each compared/);
  });
});
