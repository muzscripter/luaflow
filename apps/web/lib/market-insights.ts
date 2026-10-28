import type { MarketCardDto } from '@luaflow/contracts';
import { formatCompact } from './format';

export interface CompareInsights {
  /** Plain statements of how the games differ, biggest gaps first. */
  differences: string[];
  /** What to look at next, each tied to a difference above. */
  recommendations: string[];
}

const DAY_MS = 86_400_000;
const n = (v: number) => formatCompact(Math.round(v));
const pct = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))}%`;
const size = (g: MarketCardDto) => g.avg7 ?? g.playing;
const favRate = (g: MarketCardDto) =>
  g.visits && g.visits >= 10_000 && g.favorites !== null ? g.favorites / g.visits : null;
const days = (iso: string | null, now: number) =>
  iso ? Math.max(0, Math.round((now - Date.parse(iso)) / DAY_MS)) : null;
const ago = (d: number) => (d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`);
const years = (d: number) =>
  d >= 730
    ? `${Math.round(d / 365)} years`
    : d >= 60
      ? `${Math.round(d / 30)} months`
      : `${d} days`;

/**
 * Head-to-head reading of compared games, from the numbers on their cards only. The largest
 * game is the reference; every other game is compared with it. Nothing is said without both
 * numbers.
 */
export function compareInsights(
  games: readonly MarketCardDto[],
  now = Date.now(),
): CompareInsights {
  const differences: string[] = [];
  const recommendations: string[] = [];
  if (games.length < 2) return { differences, recommendations };
  const ranked = [...games].sort((a, b) => (size(b) ?? -1) - (size(a) ?? -1));
  const lead = ranked[0];
  if (!lead) return { differences, recommendations };

  for (const other of ranked.slice(1)) {
    const a = size(lead);
    const b = size(other);
    if (a !== null && b !== null && b > 0) {
      const ratio = a / b;
      differences.push(
        ratio >= 1.15
          ? `${lead.name} has ${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}× the players of ${other.name} (${n(a)} vs ${n(b)} on average).`
          : `${lead.name} and ${other.name} are about the same size (${n(a)} vs ${n(b)} players on average).`,
      );
    }

    if (lead.change7 !== null && other.change7 !== null) {
      const gap = other.change7 - lead.change7;
      if (Math.abs(gap) >= 0.05) {
        const faster = gap > 0 ? other : lead;
        const slower = gap > 0 ? lead : other;
        differences.push(
          `${faster.name} is growing faster this week: ${pct(faster.change7 ?? 0)} against ${pct(slower.change7 ?? 0)}.`,
        );
        if (faster === other) {
          const updated = days(other.updatedAt, now);
          recommendations.push(
            updated !== null && updated <= 14
              ? `${other.name} is catching up and was updated ${ago(updated)}: read its update notes and play what changed.`
              : `${other.name} is catching up on ${lead.name}: play its first ten minutes and note what pulls players in.`,
          );
        }
      }
    }

    if (lead.likeRatio !== null && other.likeRatio !== null) {
      const gap = lead.likeRatio - other.likeRatio;
      if (Math.abs(gap) >= 0.03) {
        const liked = gap > 0 ? lead : other;
        const less = gap > 0 ? other : lead;
        differences.push(
          `${liked.name} is better liked: ${Math.round((liked.likeRatio ?? 0) * 100)}% against ${Math.round((less.likeRatio ?? 0) * 100)}%.`,
        );
        if (gap >= 0.08 || gap <= -0.08) {
          recommendations.push(
            `The like gap is wide: compare the first session of both, where most dislikes come from (difficulty spikes, paywalls, unclear goals).`,
          );
        }
      }
    }

    const fa = favRate(lead);
    const fb = favRate(other);
    if (fa !== null && fb !== null && Math.max(fa, fb) / Math.max(Math.min(fa, fb), 1e-9) >= 1.5) {
      const keeps = fa > fb ? lead : other;
      differences.push(
        `${keeps.name} turns more visits into favorites (${(Math.max(fa, fb) * 1000).toFixed(1)} vs ${(Math.min(fa, fb) * 1000).toFixed(1)} per 1,000 visits).`,
      );
      recommendations.push(
        `Look at what ${keeps.name} gives players to come back for: daily rewards, progression, collections or friends.`,
      );
    }

    for (const g of [lead, other]) {
      if (g.playing !== null && g.peakPlaying && g.peakPlaying >= 100) {
        const share = g.playing / g.peakPlaying;
        if (share < 0.4) {
          differences.push(
            `${g.name} is at ${Math.round(share * 100)}% of the highest count we read (${n(g.peakPlaying)}).`,
          );
        }
      }
    }

    const ageA = days(lead.createdAt, now);
    const ageB = days(other.createdAt, now);
    if (ageA !== null && ageB !== null && Math.abs(ageA - ageB) >= 60) {
      const newer = ageA < ageB ? lead : other;
      differences.push(`${newer.name} is ${years(Math.abs(ageA - ageB))} newer.`);
    }
  }

  // With three or four games the same advice can come up for each pair; say it once.
  const unique = (list: string[]) => [...new Set(list)];
  const recs = unique(recommendations);
  recs.push(
    'Play both back to back on the same device and write down the first three things each asks you to do.',
  );
  return { differences: unique(differences), recommendations: recs.slice(0, 5) };
}
