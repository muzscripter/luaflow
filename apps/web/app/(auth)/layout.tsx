import type { ShowcaseGameDto } from '@luaflow/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand';
import { Providers } from '@/components/providers';
import { getShowcase } from '@/lib/showcase';

const whole = new Intl.NumberFormat('en');

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const showcase = await getShowcase();
  const game = showcase?.games.find((g) => g.thumbnailUrl) ?? null;
  return (
    <Providers>
      <div className="flex min-h-dvh">
        <div className="relative flex min-w-0 flex-1 flex-col">
          <header className="flex w-full items-center px-4 py-5 sm:px-8">
            <Link href="/" aria-label="ShipLua home" className="rounded-sm">
              <Wordmark />
            </Link>
          </header>
          <main
            id="main"
            className="flex flex-1 items-start justify-center px-4 pt-6 pb-16 sm:pt-14"
          >
            <div className="w-full max-w-sm">{children}</div>
          </main>
        </div>
        {game ? <GamePanel game={game} demo={showcase?.isDemo ?? false} /> : null}
      </div>
    </Providers>
  );
}

/**
 * A studio's game, live, beside the form. Only games whose studio agreed to be shown reach the
 * showcase, and the player count is Roblox's own public number.
 */
function GamePanel({ game, demo }: { game: ShowcaseGameDto; demo: boolean }) {
  return (
    <aside
      aria-label={`${game.name} by ${game.studio}`}
      className="sticky top-0 hidden h-dvh w-[46%] max-w-[760px] shrink-0 p-3 lg:block"
    >
      <figure className="relative size-full overflow-hidden rounded-xl bg-surface hairline">
        {/* Roblox CDN picture, allowed by the CSP; next/image would only re-proxy it. */}
        <img
          src={game.thumbnailUrl ?? ''}
          alt=""
          className="absolute inset-0 size-full object-cover"
        />
        <span
          aria-hidden
          className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-black/10"
        />
        <figcaption className="absolute inset-x-0 bottom-0 p-8">
          <p className="max-w-md text-[28px] leading-tight font-semibold tracking-[-0.03em] text-balance text-white">
            Your games, tasks, audits and releases in one workspace.
          </p>
          <div className="mt-6 flex items-center gap-3 border-t border-white/15 pt-5 text-sm">
            {game.iconUrl ? <img src={game.iconUrl} alt="" className="size-9 rounded-md" /> : null}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-white">{game.name}</span>
              <span className="block truncate text-white/60">
                {game.studio}
                {demo ? ', sample numbers' : ''}
              </span>
            </span>
            {game.playing !== null ? (
              <span className="text-right">
                <span className="flex items-center justify-end gap-1.5 text-lg font-semibold text-white tabular-nums">
                  <span aria-hidden className="size-1.5 animate-pulse-dot rounded-full bg-ok" />
                  {whole.format(game.playing)}
                </span>
                <span className="block text-xs text-white/60">playing now</span>
              </span>
            ) : null}
          </div>
        </figcaption>
      </figure>
    </aside>
  );
}
