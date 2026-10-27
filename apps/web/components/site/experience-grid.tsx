import { Eye, Star, ThumbsUp } from 'lucide-react';
import { CountUp } from '@/components/site/fx/count-up';
import type { ExampleGame } from '@/lib/example-games';
import { formatCompact } from '@/lib/format';

/*
 * The example games ranked by players right now, as cards that slide in one after another when
 * the grid scrolls into view. Every number is Roblox's own public count.
 */

function Card({ game, rank }: { game: ExampleGame; rank: number }) {
  return (
    <li>
      <a
        href={game.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex h-full gap-4 rounded-2xl bg-surface p-3 pr-4 transition-[background-color,transform,box-shadow] duration-300 hairline hover:-translate-y-1 hover:bg-surface-2 hover:shadow-[0_24px_48px_-24px_rgb(47_91_255/0.45)]"
      >
        <span className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-bg shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
          {game.iconUrl ? (
            // Roblox serves icons from its CDN; next/image would proxy them for no gain.
            <img
              src={game.iconUrl}
              alt=""
              width={160}
              height={160}
              loading="lazy"
              decoding="async"
              className="size-full object-cover transition-transform duration-500 group-hover:scale-110"
            />
          ) : null}
          <span className="absolute top-1 left-1 rounded-md bg-black/60 px-1.5 font-mono text-2xs text-fg backdrop-blur-sm">
            {rank}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="truncate text-[15px] font-medium text-fg">{game.name}</span>
          <span className="truncate text-xs text-fg-4">{game.studio}</span>
          <span className="mt-2 flex items-center gap-1.5 text-sm text-fg-2">
            <span
              aria-hidden
              className="size-1.5 rounded-full bg-ok motion-safe:animate-pulse-dot"
            />
            <CountUp
              value={game.playing}
              format="compact"
              delay={rank * 60}
              className="tabular-nums"
            />
            <span className="text-fg-3">playing</span>
          </span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-2xs text-fg-4">
            {game.likeRatio !== null ? (
              <span className="flex items-center gap-1" title="Likes">
                <ThumbsUp className="size-3" aria-hidden />
                {Math.round(game.likeRatio * 100)}%
              </span>
            ) : null}
            {game.favorites !== null ? (
              <span className="flex items-center gap-1" title="Favorites">
                <Star className="size-3" aria-hidden />
                {formatCompact(game.favorites)}
              </span>
            ) : null}
            {game.visits !== null ? (
              <span className="flex items-center gap-1" title="Visits">
                <Eye className="size-3" aria-hidden />
                {formatCompact(game.visits)}
              </span>
            ) : null}
          </span>
        </span>
      </a>
    </li>
  );
}

export function ExperienceGrid({ games }: { games: ExampleGame[] }) {
  const ranked = [...games].sort((a, b) => b.playing - a.playing);
  return (
    <ul className="site-stagger grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {ranked.map((game, index) => (
        <Card key={game.universeId} game={game} rank={index + 1} />
      ))}
    </ul>
  );
}
