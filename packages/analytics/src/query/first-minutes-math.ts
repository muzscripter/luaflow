/*
 * First 10 minutes: each new player's tracked events in their first 10 minutes, turned into a
 * short path of named steps, then the most common path with the drop at each step. Pure, so the
 * grouping is tested without a database.
 */

export interface FirstMinutesEvent {
  playerKey: string;
  category: string;
  name: string;
}

/** Steps kept per player: the first few things they did, which is what the first 10 minutes is. */
export const MAX_STEPS = 6;
/** Below this median of distinct steps, the game tracks too little to read paths. */
export const MIN_MEDIAN_STEPS = 3;

const IGNORED = new Set(['error', 'performance', 'exposure']);

/** "Tutorial:Step3:Done" → "Tutorial: Step3"; purchases and joins get fixed names. */
export function stepLabel(category: string, name: string): string | null {
  if (IGNORED.has(category)) return null;
  if (category === 'session_start') return 'Joined';
  if (category === 'session_end') return null;
  if (category === 'purchase') return 'Bought something';
  const parts = name
    .split(':')
    .map((p) => p.trim())
    .filter(Boolean);
  if (category === 'progression') {
    // The SDK writes Start/Complete/Fail first: keep it, it matters for the path.
    return parts.slice(0, 3).join(': ') || null;
  }
  return parts.slice(0, 2).join(': ') || null;
}

/** Each player's path: first time they did each kind of thing, in order, at most MAX_STEPS. */
export function playerPaths(events: FirstMinutesEvent[]): Map<string, string[]> {
  const paths = new Map<string, string[]>();
  for (const e of events) {
    const label = stepLabel(e.category, e.name);
    if (!label) continue;
    const path = paths.get(e.playerKey) ?? [];
    if (!paths.has(e.playerKey)) paths.set(e.playerKey, path);
    if (path.length < MAX_STEPS && !path.includes(label)) path.push(label);
  }
  return paths;
}

export function firstMinutes(
  events: FirstMinutesEvent[],
  newPlayers: number,
): {
  steps: { label: string; players: number; leftHere: number }[];
  paths: { steps: string[]; players: number }[];
  medianSteps: number;
  tooFewEvents: boolean;
} {
  const paths = [...playerPaths(events).values()];
  // Players who were seen but tracked nothing still joined; count them as "Joined" and left.
  const silent = Math.max(0, newPlayers - paths.length);
  const all = [...paths, ...Array.from({ length: silent }, () => [] as string[])];

  // The main path: at each position, the most common next step among players still on it.
  const steps: { label: string; players: number; leftHere: number }[] = [];
  let on = all;
  for (let i = 0; i < MAX_STEPS && on.length > 0; i++) {
    const counts = new Map<string, number>();
    for (const p of on) {
      const next = p[i];
      if (next) counts.set(next, (counts.get(next) ?? 0) + 1);
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (!top) break;
    const [label] = top;
    const reached = on.filter((p) => p[i] === label);
    const leftHere = reached.filter((p) => p.length === i + 1).length;
    steps.push({ label, players: reached.length, leftHere });
    on = reached.filter((p) => p.length > i + 1);
  }

  const pathCounts = new Map<string, { steps: string[]; players: number }>();
  for (const p of paths) {
    const key = p.join('\u0000');
    const entry = pathCounts.get(key) ?? { steps: p, players: 0 };
    entry.players++;
    pathCounts.set(key, entry);
  }
  const top = [...pathCounts.values()].sort((a, b) => b.players - a.players).slice(0, 5);

  const lengths = all.map((p) => p.length).sort((a, b) => a - b);
  const mid = Math.floor(lengths.length / 2);
  const medianSteps =
    lengths.length === 0
      ? 0
      : lengths.length % 2
        ? lengths[mid]!
        : (lengths[mid - 1]! + lengths[mid]!) / 2;
  return {
    steps,
    paths: top,
    medianSteps,
    tooFewEvents: newPlayers > 0 && medianSteps < MIN_MEDIAN_STEPS,
  };
}
