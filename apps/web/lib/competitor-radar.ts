import type { MarketCardDto } from '@luaflow/contracts';

/*
 * Competitor radar: similar games from Market that grew this week, and what visibly changed on
 * their public pages. Only facts Market stored: a growth number, an update date, a chart rank.
 * "What they changed" is what Roblox shows publicly, never a guess about their code.
 */

export interface RadarRow {
  universeId: string;
  name: string;
  iconUrl: string | null;
  thumbnailUrl: string | null;
  /** +0.24 for +24% on last week. */
  change7: number;
  playing: number | null;
  /** Plain facts, newest first. Empty when the page shows nothing new. */
  changed: string[];
}

/** Growth under this is noise for a radar. */
const GREW = 0.1;
const MAX_ROWS = 5;
const DAY = 86_400_000;

const days = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / DAY));

function facts(card: MarketCardDto, now: number): string[] {
  const out: string[] = [];
  if (card.updatedAt && card.updateDriven) {
    const d = days(card.updatedAt, now);
    out.push(
      `Published an update ${d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}, so the growth may come from it`,
    );
  }
  if (card.chartRank) out.push(`On a Roblox chart at #${card.chartRank}`);
  if (card.momentum === 'breakout') out.push('Breaking out: much faster growth than usual');
  if (card.foundEarly) out.push('Small when Market first saw it, much bigger now');
  if (card.why && !out.length) out.push(card.why);
  return out;
}

export function competitorRadar(
  similar: readonly MarketCardDto[],
  ownUniverseId: string | null,
  now: number,
): RadarRow[] {
  return similar
    .filter((c) => c.universeId !== ownUniverseId && c.change7 !== null && c.change7 >= GREW)
    .sort((a, b) => (b.change7 ?? 0) - (a.change7 ?? 0))
    .slice(0, MAX_ROWS)
    .map((c) => ({
      universeId: c.universeId,
      name: c.name,
      iconUrl: c.iconUrl,
      thumbnailUrl: c.thumbnailUrl,
      change7: c.change7 ?? 0,
      playing: c.playing,
      changed: facts(c, now),
    }));
}

/** The question "Ask what to learn" sends to Brain. */
export function radarPrompt(game: string, rows: readonly RadarRow[]): string {
  const list = rows
    .map(
      (r) =>
        `${r.name} (+${Math.round(r.change7 * 100)}% this week${r.changed[0] ? `; ${r.changed[0]}` : ''})`,
    )
    .join('; ');
  return `These games similar to ${game} grew this week: ${list}. Look at their public Roblox pages and Market data. What did they likely change, and which one idea fits ${game} best? Keep what Market measured apart from your guess.`;
}
