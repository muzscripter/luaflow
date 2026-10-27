import { likeRatio, percentChange } from './scoring.js';

const DAY_MS = 86_400_000;
/** Peers are within this factor of the game's 7-day average players, either way. */
const SIZE_FACTOR = 4;
export const MAX_PEERS = 12;

export interface PeerRow {
  universeId: string;
  rootPlaceId: string;
  name: string;
  genre: string | null;
  avg7: number | null;
  prior7: number | null;
  upVotes: number | null;
  downVotes: number | null;
  robloxUpdatedAt: Date | null;
}

const median = (values: number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] ?? null)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

const round = (value: number | null, digits = 3) =>
  value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits;

const daysSince = (date: Date | null, now: Date) =>
  date === null ? null : Math.floor((now.getTime() - date.getTime()) / DAY_MS);

function describe(row: PeerRow, now: Date) {
  return {
    universeId: row.universeId,
    name: row.name,
    url: `https://www.roblox.com/games/${row.rootPlaceId}`,
    genre: row.genre,
    averagePlayers7d: round(row.avg7, 1),
    change7d: round(percentChange(row.avg7, row.prior7)),
    likeRatio: round(likeRatio(row.upVotes, row.downVotes)),
    daysSinceUpdate: daysSince(row.robloxUpdatedAt, now),
  };
}

/**
 * Public games like this one (same genre, within 4x its player count) and how they compare:
 * like ratio, player trend and how recently each updated. Public counts only; it says nothing
 * about anyone's retention or revenue.
 */
export function comparePeers(game: PeerRow, candidates: PeerRow[], now: Date) {
  const size = game.avg7;
  const peers = candidates
    .filter((row) => row.universeId !== game.universeId && row.avg7 !== null)
    .filter((row) => game.genre === null || row.genre === game.genre)
    .filter(
      (row) =>
        size === null ||
        size <= 0 ||
        ((row.avg7 ?? 0) >= size / SIZE_FACTOR && (row.avg7 ?? 0) <= size * SIZE_FACTOR),
    )
    .sort(
      (a, b) =>
        Math.abs(Math.log((a.avg7 ?? 1) / (size || 1))) -
        Math.abs(Math.log((b.avg7 ?? 1) / (size || 1))),
    )
    .slice(0, MAX_PEERS)
    .map((row) => describe(row, now));
  const growing = peers.filter((peer) => (peer.change7d ?? 0) > 0.1);
  const updatedWithin = (peer: { daysSinceUpdate: number | null }) =>
    peer.daysSinceUpdate !== null && peer.daysSinceUpdate <= 7;
  return {
    game: describe(game, now),
    peers,
    summary: {
      peers: peers.length,
      medianLikeRatio: round(
        median(peers.flatMap((p) => (p.likeRatio === null ? [] : [p.likeRatio]))),
      ),
      medianChange7d: round(
        median(peers.flatMap((p) => (p.change7d === null ? [] : [p.change7d]))),
      ),
      medianDaysSinceUpdate: median(
        peers.flatMap((p) => (p.daysSinceUpdate === null ? [] : [p.daysSinceUpdate])),
      ),
      shareUpdatedInLast7Days: peers.length
        ? round(peers.filter(updatedWithin).length / peers.length, 2)
        : null,
      growingPeers: growing.length,
      growingUpdatedInLast7Days: growing.length
        ? round(growing.filter(updatedWithin).length / growing.length, 2)
        : null,
    },
  };
}
