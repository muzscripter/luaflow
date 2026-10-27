'use client';

import { useEffect, useState, type ReactNode } from 'react';
import InfiniteMenu, { type InfiniteMenuItem } from '@/components/site/reactbits/InfiniteMenu';
import { cn } from '@/lib/cn';
import type { ExampleGame } from '@/lib/example-games';
import { formatCompact } from '@/lib/format';

/*
 * Games on a draggable sphere of their square Roblox icons; the focused tile names the game and
 * opens it. Icons match the square tiles, so nothing is cropped or stretched. Without WebGL 2 the
 * page shows `fallback` instead. With reduced motion the sphere still shows, but it only moves
 * when dragged (InfiniteMenu turns off autoplay and the intro spin itself).
 */

export function ExperienceSphere({
  games,
  fallback,
  className,
}: {
  games: ExampleGame[];
  fallback: ReactNode;
  /** Sets the sphere's height; defaults to a fixed block. */
  className?: string;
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
          showInfo
          theme="dark"
          accentColor="#ffffff"
        />
      ) : null}
    </div>
  );
}
