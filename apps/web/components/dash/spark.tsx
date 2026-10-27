/**
 * A small decorative line of recent values for KPI tiles. Values from `tentativeFrom` onward are
 * drawn dashed and lighter, so projected points never read as settled. Hidden from screen
 * readers: the number beside it carries the meaning.
 */
export function Spark({
  values,
  tentativeFrom,
  width = 80,
  height = 24,
  className,
}: {
  values: readonly number[];
  tentativeFrom?: number;
  width?: number;
  height?: number;
  className?: string;
}) {
  if (values.length < 2) {
    return null;
  }
  const pad = 2;
  const min = Math.min(...values, 0);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = (width - pad * 2) / (values.length - 1);
  const point = (v: number, i: number) =>
    `${pad + i * step},${pad + (height - pad * 2) * (1 - (v - min) / span)}`;
  const split =
    tentativeFrom !== undefined && tentativeFrom > 0 && tentativeFrom < values.length
      ? tentativeFrom
      : values.length;
  const solid = values.slice(0, split).map(point);
  const dashed = values.slice(split - 1).map((v, i) => point(v, i + split - 1));
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden
      className={className}
    >
      <polyline
        fill="none"
        stroke="var(--color-chart-1)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        points={solid.join(' ')}
      />
      {split < values.length ? (
        <polyline
          fill="none"
          stroke="var(--color-chart-1)"
          strokeOpacity={0.55}
          strokeWidth={1.5}
          strokeDasharray="2 2"
          vectorEffect="non-scaling-stroke"
          points={dashed.join(' ')}
        />
      ) : null}
    </svg>
  );
}
