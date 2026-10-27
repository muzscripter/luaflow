export interface BucketRange {
  min: number;
  max: number;
}

/**
 * Lower edges of equal-width buckets over [min, p99]. Values at or above the last edge fall in
 * the last bucket, so the long tail above p99 never squashes the chart. Integer metrics get
 * whole-number edges and never more buckets than distinct values in the range.
 */
export function bucketEdges(
  min: number,
  p99: number,
  max: number,
  count: number,
  integer: boolean,
): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return [];
  if (integer) {
    const lo = Math.floor(min);
    let cap = Math.ceil(p99);
    if (cap <= lo) cap = Math.ceil(max);
    const distinct = cap - lo + 1;
    const n = Math.max(1, Math.min(count, distinct));
    const width = Math.max(1, Math.ceil(distinct / n));
    const edges: number[] = [];
    for (let i = 0; i < n; i++) {
      const edge = lo + i * width;
      if (edge > cap) break;
      edges.push(edge);
    }
    return edges;
  }
  let cap = p99;
  if (cap <= min) cap = max;
  if (cap <= min) return [min];
  const width = (cap - min) / count;
  return Array.from({ length: count }, (_, i) => min + i * width);
}

/** Display ranges: integers show inclusive bounds, others half-open ones; the last ends at max. */
export function bucketRanges(
  edges: readonly number[],
  max: number,
  integer: boolean,
): BucketRange[] {
  return edges.map((edge, i) => {
    const next = edges[i + 1];
    if (next === undefined) return { min: edge, max: Math.max(edge, max) };
    return { min: edge, max: integer ? next - 1 : next };
  });
}

/** Index (0-based) of the bucket a value falls in, matching SQL width_bucket over the edges. */
export function bucketIndex(edges: readonly number[], value: number): number {
  let index = 0;
  for (let i = 0; i < edges.length; i++) {
    if (value >= (edges[i] ?? Infinity)) index = i;
    else break;
  }
  return index;
}
