import { bucketOf } from '../hashing.js';

export interface AssignableExperiment {
  key: string;
  enrollmentPercent: number;
  /** In a stable order (creation order); allocations add up to 100. */
  variants: readonly { key: string; allocation: number }[];
}

/**
 * The variant a player gets, or null when not enrolled. Enrollment and variant use independent
 * hashes, so raising the enrollment share adds players without moving anyone already enrolled
 * to another variant. Same inputs give the same answer on every server.
 */
export function assign(experiment: AssignableExperiment, player: string): string | null {
  if (bucketOf(`${experiment.key}:enroll`, player) >= experiment.enrollmentPercent * 100) {
    return null;
  }
  const bucket = bucketOf(experiment.key, player);
  let upper = 0;
  for (const variant of experiment.variants) {
    upper += variant.allocation * 100;
    if (bucket < upper) return variant.key;
  }
  return null;
}

/** Whether a player falls inside a rule's rollout share for a config key. */
export function inRollout(configKey: string, player: string, rolloutPercent: number): boolean {
  return bucketOf(`${configKey}:rollout`, player) < rolloutPercent * 100;
}

/**
 * Compares build labels like "1.10.2", "v2.0" or "2026.10.27-b3": numeric runs compare as
 * numbers, other runs as text. Returns <0, 0 or >0.
 */
export function compareBuilds(a: string, b: string): number {
  const parts = (s: string) =>
    s
      .toLowerCase()
      .replace(/^v/, '')
      .match(/\d+|[a-z]+/g) ?? [];
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i];
    const y = pb[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) {
      const diff = Number(x) - Number(y);
      if (diff !== 0) return diff;
    } else if (nx !== ny) {
      // A number outranks a pre-release tag at the same position ("1.0.1" > "1.0.rc").
      return nx ? 1 : -1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

/** Eligible when the experiment has no target build, or the server's build is that or later. */
export function buildEligible(targetBuild: string | null, build: string | undefined): boolean {
  if (!targetBuild) return true;
  if (!build) return false;
  return compareBuilds(build, targetBuild) >= 0;
}

/** Control first, then by key: the stable order assignment buckets are laid out in. */
export function orderVariants<T extends { key: string; isControl: boolean }>(variants: T[]): T[] {
  return [...variants].sort((a, b) =>
    a.isControl === b.isControl
      ? a.key < b.key
        ? -1
        : a.key > b.key
          ? 1
          : 0
      : a.isControl
        ? -1
        : 1,
  );
}
