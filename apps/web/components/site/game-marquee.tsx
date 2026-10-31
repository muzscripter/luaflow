import type { ExampleGame } from '@/lib/example-games';
import { formatCompact } from '@/lib/format';

/*
 * A slow, endless row of games: square Roblox icon, name and live players. Pure CSS: the list is
 * drawn twice and the track slides by half its width, pausing on hover and standing still (and
 * scrollable) for reduced motion. Edges fade out instead of clipping.
 */

/** Tiles in the first screenful load at once; the rest wait until they are near. */
const EAGER_TILES = 2;

function Tile({
  game,
  hidden = false,
  eager = false,
}: {
  game: ExampleGame;
  hidden?: boolean;
  eager?: boolean;
}) {
  return (
    <li className="mr-2 w-40 shrink-0 sm:w-44" aria-hidden={hidden || undefined}>
      <a
        href={game.url}
        target="_blank"
        rel="noopener noreferrer"
        tabIndex={hidden ? -1 : undefined}
        className="group block rounded-2xl p-2 transition-colors hover:bg-white/[0.04]"
      >
        <span className="block overflow-hidden rounded-xl bg-surface shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
          {(game.iconSmallUrl ?? game.iconUrl) ? (
            // Roblox serves icons from its CDN; next/image would proxy them for no gain.
            <img
              src={game.iconSmallUrl ?? game.iconUrl ?? undefined}
              alt=""
              width={256}
              height={256}
              loading={eager ? 'eager' : 'lazy'}
              decoding="async"
              className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            />
          ) : (
            <span className="block aspect-square w-full" />
          )}
        </span>
        <span className="mt-3 block truncate text-sm font-medium text-fg">{game.name}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-3">
          <span aria-hidden className="size-1.5 rounded-full bg-ok" />
          {formatCompact(game.playing)} playing now
        </span>
      </a>
    </li>
  );
}

export function GameMarquee({ games }: { games: ExampleGame[] }) {
  if (games.length === 0) return null;
  return (
    <div className="site-marquee group/marquee relative overflow-x-auto motion-safe:overflow-hidden">
      <ul className="site-marquee-track flex w-max py-2">
        {games.map((game, index) => (
          <Tile key={game.universeId} game={game} eager={index < EAGER_TILES} />
        ))}
        {games.map((game) => (
          <Tile key={`copy-${game.universeId}`} game={game} hidden />
        ))}
      </ul>
    </div>
  );
}
