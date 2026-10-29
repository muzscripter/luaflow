'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState, type ReactNode } from 'react';
import { isBrave } from '@/components/site/fx/browser';
import { prefersLiteSphere } from '@/components/site/fx/lite-sphere';
import type { InfiniteMenuItem } from '@/components/site/reactbits/InfiniteMenu';
import { cn } from '@/lib/cn';
import type { ExampleGame } from '@/lib/example-games';
import { formatCompact } from '@/lib/format';

// The WebGL sphere is its own chunk, fetched only when it will actually run.
const InfiniteMenu = dynamic(() => import('@/components/site/reactbits/InfiniteMenu'), {
  ssr: false,
});

/*
 * Games on a draggable sphere of their square Roblox icons; the focused tile names the game and
 * opens it. Captions overlay the focused experience. Without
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
  /** When false (intro overlay), hide the focused-game caption. */
  showCaptions?: boolean;
}) {
  const [mode, setMode] = useState<'pending' | 'sphere' | 'fallback'>('pending');

  useEffect(() => {
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean };
      deviceMemory?: number;
    };
    const lite = prefersLiteSphere({
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      saveData: nav.connection?.saveData === true,
      brave: isBrave(),
      coarse: window.matchMedia('(pointer: coarse)').matches,
      cores: nav.hardwareConcurrency,
      memoryGb: nav.deviceMemory,
    });
    const webgl = !lite && Boolean(document.createElement('canvas').getContext('webgl2'));
    setMode(webgl ? 'sphere' : 'fallback');
  }, []);

  const items: InfiniteMenuItem[] = games.flatMap((game) =>
    game.iconUrl
      ? [
          {
            image: game.iconUrl,
            title: game.name,
            description: `${formatCompact(game.playing)} playing`,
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
          renderInfo={(item) => (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
              <div className="max-w-[70%] text-center [text-shadow:0_2px_12px_var(--color-bg)]">
                <a
                  href={item.link}
                  target="_blank"
                  rel="noreferrer"
                  className="pointer-events-auto text-lg font-semibold text-fg hover:underline sm:text-2xl"
                >
                  {item.title}
                </a>
                <p className="mt-1 text-sm text-fg">{item.description}</p>
              </div>
            </div>
          )}
        />
      ) : null}
    </div>
  );
}
