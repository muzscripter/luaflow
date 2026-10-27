/**
 * A 2px line of recent values with the latest point marked. Decorative: the number beside it
 * carries the meaning, so the drawing is hidden from screen readers.
 */
export function Sparkline({
  values,
  width = 88,
  height = 26,
  className,
}: {
  values: number[];
  width?: number;
  height?: number;
  className?: string;
}) {
  if (values.length < 2) {
    return null;
  }
  const pad = 3;
  const max = Math.max(...values, 1);
  const step = (width - pad * 2) / (values.length - 1);
  const x = (i: number) => pad + i * step;
  const y = (v: number) => pad + (height - pad * 2) * (1 - v / max);
  const last = values.length - 1;
  const lastValue = values[last] ?? 0;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden
      className={className}
    >
      <polyline
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
      />
      <circle
        cx={x(last)}
        cy={y(lastValue)}
        r={2.5}
        fill="var(--color-accent)"
        stroke="var(--color-bg)"
        strokeWidth={1.5}
      />
    </svg>
  );
}
