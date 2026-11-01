import type { TrendStage } from '@luaflow/contracts';
import { formatChange } from './market';

type Basis = '7d' | '24h';

/** "+12% w/w" or "+12% vs yesterday", by what the number compares. */
export function growthLabel(change: number | null, basis: Basis): string {
  if (change === null)
    return basis === '7d' ? 'No weekly comparison yet' : 'No daily comparison yet';
  return `${formatChange(change)} ${basis === '7d' ? 'w/w' : 'vs yesterday'}`;
}

/** What the page says about the comparison it is using. */
export function basisNote(basis: Basis, weeklyInDays: number | null): string {
  if (basis === '7d') return 'This week against the week before.';
  return weeklyInDays === null
    ? 'Daily comparison'
    : `Daily comparison (weekly in ${weeklyInDays} ${weeklyInDays === 1 ? 'day' : 'days'})`;
}

/** A single game's best available change, labelled. */
export function gameGrowth(
  game: { change7: number | null; change1: number | null },
  weeklyInDays: number | null,
): string {
  if (game.change7 !== null) return growthLabel(game.change7, '7d');
  if (game.change1 !== null) return growthLabel(game.change1, '24h');
  return basisNote('24h', weeklyInDays);
}

/**
 * "Early" on a trend card: the rise began within the last week (stage emerging), or there is no
 * comparable week yet and the growth is day over day. Both come from computed stats, not the AI.
 */
export function isEarlyTrend(card: { stage: TrendStage; basis: Basis }): boolean {
  return card.stage === 'emerging' || card.basis === '24h';
}

export const STAGE_LABEL: Record<TrendStage, string> = {
  emerging: 'Emerging',
  growing: 'Growing',
  peaking: 'Peaking',
  dying: 'Fading',
};

const DAY = 86_400_000;

/** "Growing since Oct 12 · 9 days" from the computed start date. */
export function sinceLabel(since: string, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - Date.parse(`${since}T00:00:00Z`)) / DAY));
  const date = new Date(`${since}T00:00:00Z`).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return `Since ${date} · ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** "3 mo" style age from the Roblox creation date. */
export function ageLabel(createdAt: string | null, now = Date.now()): string {
  if (!createdAt) return '—';
  const days = Math.max(0, Math.floor((now - Date.parse(createdAt)) / DAY));
  if (days < 1) return 'today';
  if (days < 60) return `${days}d`;
  if (days < 730) return `${Math.floor(days / 30)} mo`;
  return `${Math.floor(days / 365)} y`;
}
