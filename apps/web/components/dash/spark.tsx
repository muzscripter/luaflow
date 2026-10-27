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
  const point = (v: number, i: number): [number, number] => [
    pad + i * step,
    pad + (height - pad * 2) * (1 - (v - min) / span),
  ];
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
      <path
        fill="none"
        stroke="var(--color-chart-1)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        d={smoothPath(solid)}
      />
      {split < values.length ? (
        <path
          fill="none"
          stroke="var(--color-chart-1)"
          strokeOpacity={0.55}
          strokeWidth={1.5}
          strokeDasharray="2 2"
          vectorEffect="non-scaling-stroke"
          d={smoothPath(dashed)}
        />
      ) : null}
    </svg>
  );
}

/**
 * A smooth curve through the points: Catmull-Rom turned into cubic Béziers, with the control
 * points' heights clamped between their neighbours so the line never overshoots a real value.
 */
export function smoothPath(points: readonly [number, number][]): string {
  const first = points[0];
  if (!first) return '';
  let d = `M${first[0]},${first[1]}`;
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 2] ?? points[i - 1]!;
    const p1 = points[i - 1]!;
    const p2 = points[i]!;
    const p3 = points[i + 1] ?? p2;
    const lo = Math.min(p1[1], p2[1]);
    const hi = Math.max(p1[1], p2[1]);
    const c1y = Math.min(hi, Math.max(lo, p1[1] + (p2[1] - p0[1]) / 6));
    const c2y = Math.min(hi, Math.max(lo, p2[1] - (p3[1] - p1[1]) / 6));
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${c1y} ${p2[0] - (p3[0] - p1[0]) / 6},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}
