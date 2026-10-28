'use client';

import { useEffect, useState, type ReactNode } from 'react';
import InfiniteMenu, { type InfiniteMenuItem } from '@/components/site/reactbits/InfiniteMenu';
import { cn } from '@/lib/cn';
import type { ExampleGame } from '@/lib/example-games';
import { formatCompact } from '@/lib/format';

/*
 * Games on a draggable sphere of their square Roblox icons; the focused tile names the game and
 * opens it. Captions render in a solid bar under the canvas — never over thumbnails. Without
 * WebGL 2 the page shows `fallback` instead.
 */

export function ExperienceSphere({
  games,
  fallback,
  className,
  showCaptions = true,
}: {
  games: ExampleGame[];
  fallback: ReactNode;
  /** Sets the sphere's height; defaults to a fixed block. */
  className?: string;
  /** When false (intro overlay), hide the focused-game caption bar. */
  showCaptions?: boolean;
}) {
  const [mode, setMode] = useState<'pending' | 'sphere' | 'fallback'>('pending');

  useEffect(() => {
    const webgl = Boolean(document.createElement('canvas').getContext('webgl2'));
    setMode(webgl ? 'sphere' : 'fallback');
  }, []);

  const items: InfiniteMenuItem[] = games.flatMap((game) =>
    game.iconUrl
      ? [
          {
            image: game.iconUrl,
            title: game.name,
            description: `${game.studio} · ${formatCompact(game.playing)} playing now`,
            link: game.url,
          },
        ]
      : [],
  );

  if (mode === 'fallback' || items.length < 4) return <>{fallback}</>;

  return (
    <div
      className={cn(
        'relative h-[520px] w-full [mask-image:linear-gradient(to_bottom,transparent,black_16%,black_84%,transparent),linear-gradient(to_right,transparent,black_8%,black_92%,transparent)] [mask-composite:intersect] sm:h-[600px]',
        className,
      )}
    >
      {mode === 'sphere' ? (
        <InfiniteMenu
          items={items}
          count={84}
          tileSize={0.6}
          roundness={0.22}
          zoom={1.6}
          pullBack={1}
          stretch={0.2}
          inertia={0.6}
          autoplay={3}
          dim={0.55}
          intro
          showInfo={showCaptions}
          theme="dark"
          accentColor="#ffffff"
          renderInfo={(item, _index, moving) => (
            <div
              className={cn(
                'pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4 transition-opacity duration-300',
                moving && 'opacity-0',
              )}
            >
              <div className="max-w-lg rounded-xl bg-bg/90 px-4 py-3 text-center shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08),0_12px_32px_-16px_rgb(0_0_0/0.7)] backdrop-blur-md">
                {item.title ? (
                  <p className="text-[15px] font-semibold tracking-[-0.02em] text-fg">
                    {item.title}
                  </p>
                ) : null}
                {item.description ? (
                  <p className="mt-1 text-xs leading-5 text-fg-2">{item.description}</p>
                ) : null}
                {item.link ? (
                  <a
                    href={item.link}
                    target="_blank"
                    rel="noreferrer"
                    className="pointer-events-auto mt-2 inline-flex text-xs text-accent underline-offset-4 hover:underline"
                  >
                    Open on Roblox
                  </a>
                ) : null}
              </div>
            </div>
          )}
        />
      ) : null}
    </div>
  );
}
