'use client';

import { simulatePity } from '@luaflow/playbook';
import { useId, useMemo, useState } from 'react';
import { Field, Input } from '@/components/ui/field';
import { Panel } from '@/components/ui/misc';

const num = (text: string) => {
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : 0;
};
const round = (value: number) =>
  value >= 100 ? Math.round(value).toLocaleString('en') : value.toFixed(1);

/** Chance per open as bars: flat without pity, climbing with soft pity, a wall at hard pity. */
function ChanceBars({ perOpen }: { perOpen: number[] }) {
  const shown = perOpen.slice(0, 120);
  if (shown.length === 0) return null;
  const width = 600;
  const height = 80;
  const bar = width / shown.length;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="mt-4 h-20 w-full"
    >
      {shown.map((chance, i) => {
        const h = Math.max(1, chance * height);
        return (
          <rect
            key={i}
            x={i * bar}
            y={height - h}
            width={Math.max(bar - 1, 0.5)}
            height={h}
            className={chance >= 1 ? 'fill-accent' : 'fill-fg-3/50'}
          />
        );
      })}
    </svg>
  );
}

/**
 * How a top tier drop behaves with hard pity, soft pity or rising odds. Arithmetic only: it
 * shows the average and the worst case, so a team can see what a counter does before building it.
 */
export function PityCalculator() {
  const id = useId();
  const [base, setBase] = useState('1');
  const [hard, setHard] = useState('90');
  const [softStart, setSoftStart] = useState('75');
  const [softStep, setSoftStep] = useState('6');
  const [rise, setRise] = useState('0');
  const result = useMemo(
    () =>
      simulatePity({
        baseChance: num(base) / 100,
        hardPity: num(hard) || null,
        softStart: num(softStart) || null,
        softStep: num(softStep) / 100,
        risePerMiss: num(rise) / 100,
      }),
    [base, hard, softStart, softStep, rise],
  );
  const plain = num(base) > 0 ? 100 / num(base) : null;
  const fields = [
    { key: 'base', label: 'Base chance (%)', value: base, set: setBase, hint: 'Top tier per open' },
    { key: 'hard', label: 'Hard pity at open', value: hard, set: setHard, hint: '0 for none' },
    {
      key: 'soft',
      label: 'Soft pity from open',
      value: softStart,
      set: setSoftStart,
      hint: '0 for none',
    },
    {
      key: 'step',
      label: 'Soft pity step (%)',
      value: softStep,
      set: setSoftStep,
      hint: 'Added per open',
    },
    { key: 'rise', label: 'Rising odds (%)', value: rise, set: setRise, hint: 'Added per miss' },
  ] as const;
  return (
    <Panel
      title="Pity calculator"
      description="Try a drop rate with and without pity. Nothing here is saved."
    >
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {fields.map((field) => (
          <Field
            key={field.key}
            label={field.label}
            htmlFor={`${id}-${field.key}`}
            hint={field.hint}
          >
            <Input
              id={`${id}-${field.key}`}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={field.value}
              onChange={(event) => field.set(event.target.value)}
            />
          </Field>
        ))}
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <dt className="text-2xs text-fg-3">Average opens per drop</dt>
          <dd className="mt-1 text-lg font-medium text-fg tabular-nums">
            {round(result.expectedOpens)}
          </dd>
          {plain ? <dd className="text-2xs text-fg-3">{round(plain)} without pity</dd> : null}
        </div>
        <div>
          <dt className="text-2xs text-fg-3">Real drop rate</dt>
          <dd className="mt-1 text-lg font-medium text-fg tabular-nums">
            {(result.effectiveRate * 100).toFixed(2)}%
          </dd>
        </div>
        <div>
          <dt className="text-2xs text-fg-3">Half of players by</dt>
          <dd className="mt-1 text-lg font-medium text-fg tabular-nums">
            open {result.median.toLocaleString('en')}
          </dd>
          <dd className="text-2xs text-fg-3">9 in 10 by open {result.p90.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt className="text-2xs text-fg-3">Worst case</dt>
          <dd className="mt-1 text-lg font-medium text-fg tabular-nums">
            {result.worstCase === null ? 'No limit' : `${result.worstCase} opens`}
          </dd>
        </div>
      </dl>
      <ChanceBars perOpen={result.perOpen} />
      <p className="mt-2 text-xs leading-5 text-fg-3">
        Chance of the top tier on each open, given nothing dropped yet. If you sell opens for Robux,
        the odds you disclose should match what players really get, including pity.
      </p>
    </Panel>
  );
}
