'use client';

import { useEffect, useRef, useState } from 'react';
import { ExperienceSphere } from '@/components/site/experience-sphere';
import { CountUp } from '@/components/site/fx/count-up';
import { GameMarquee } from '@/components/site/game-marquee';
import type { ExampleGame } from '@/lib/example-games';

/*
 * The Experiences page: the sphere fills the screen and stays pinned while the title and the big
 * live numbers sit in the middle. Scrolling fades the text away and leaves the sphere centred
 * to drag around. The focused experience caption sits on the sphere after the intro fades.
 */

export function ExperienceStage({ games }: { games: ExampleGame[] }) {
  const stage = useRef<HTMLElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const [intro, setIntro] = useState(true);

  const playing = games.reduce((total, game) => total + game.playing, 0);
  const visits = games.reduce((total, game) => total + (game.visits ?? 0), 0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = stage.current;
      const text = copy.current;
      if (!el || !text) return;
      const progress = Math.min(
        1,
        Math.max(0, -el.getBoundingClientRect().top / (window.innerHeight * 0.45)),
      );
      text.style.opacity = String(1 - progress);
      text.style.transform = `translate3d(0, ${(-progress * 80).toFixed(1)}px, 0) scale(${(1 - progress * 0.06).toFixed(3)})`;
      // Keep intro (and hide sphere captions) until the heading is fully gone.
      setIntro(progress < 0.92);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <section ref={stage} className="relative h-[185svh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_78%_72%_at_50%_52%,#000_58%,transparent_100%)] [&_canvas]:touch-pan-y">
          <ExperienceSphere
            games={games}
            showCaptions={!intro}
            className="h-full sm:h-full"
            fallback={
              <div className="flex h-full items-end pb-16">
                <GameMarquee games={games} />
              </div>
            }
          />
        </div>

        <div
          ref={copy}
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center will-change-transform"
        >
          {/* Dim the art and add a centre scrim so heading/stats never read through thumbnails. */}
          <div aria-hidden className="absolute inset-0 bg-bg/60" />
          <div
            aria-hidden
            className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,var(--color-bg)_0%,color-mix(in_srgb,var(--color-bg)_70%,transparent)_45%,transparent_80%)]"
          />
          <div className="relative z-10 flex max-w-3xl flex-col items-center">
            <p className="t-eyebrow motion-safe:animate-fade-up">Experiences</p>
            <h1 className="t-hero relative mt-3 max-w-[16ch] motion-safe:animate-fade-up motion-safe:[animation-delay:80ms]">
              Popular on Roblox right now
            </h1>
            <dl className="relative mt-10 grid w-full grid-cols-[auto_auto] justify-center items-end gap-x-10 gap-y-6 sm:w-auto sm:grid-cols-[auto_auto_auto] sm:gap-x-10 lg:gap-x-12 motion-safe:animate-fade-up motion-safe:[animation-delay:160ms]">
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <dt className="sr-only">Playing right now</dt>
                <dd className="text-4xl font-bold tracking-[-0.04em] text-fg tabular-nums min-[430px]:text-5xl sm:text-5xl lg:text-7xl">
                  <CountUp value={playing} format="integer" delay={250} duration={1800} />
                </dd>
                <dd className="mt-2 flex items-center justify-center gap-1.5 text-sm text-fg-2">
                  <span
                    aria-hidden
                    className="size-1.5 rounded-full bg-ok motion-safe:animate-pulse-dot"
                  />
                  playing right now
                </dd>
              </div>
              {visits > 0 ? (
                <div className="min-w-0">
                  <dt className="sr-only">Total visits</dt>
                  <dd className="text-3xl font-bold tracking-[-0.03em] text-fg tabular-nums sm:text-5xl">
                    <CountUp value={visits} format="compact" delay={400} duration={1800} />
                  </dd>
                  <dd className="mt-2 text-sm text-fg-2">visits</dd>
                </div>
              ) : null}
              <div className="min-w-0">
                <dt className="sr-only">Games</dt>
                <dd className="text-3xl font-bold tracking-[-0.03em] text-fg tabular-nums sm:text-5xl">
                  {games.length}
                </dd>
                <dd className="mt-2 text-sm text-fg-2">games</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
