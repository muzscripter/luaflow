'use client';

import dynamic from 'next/dynamic';
import { cn } from '@/lib/cn';
import { useTheme } from '@/lib/theme';

// WebGL is client-only and not needed for first paint, so it loads after the page.
const GradientWaves = dynamic(
  () => import('@/components/glossy/gradient-waves').then((m) => m.GradientWaves),
  { ssr: false },
);

/**
 * React Bits Gradient Waves as a quiet backdrop for a hero or welcome surface in the app, in the
 * homepage's ShipLua blues (navy, brand blue, light-blue crests); pale blue in light mode, faded into the page at the
 * bottom. It sits behind content (z-index -1 inside an `isolate` parent), never takes pointer
 * events, and pauses itself off screen, in background tabs and for reduced motion. Use at most
 * one per screen.
 */
export function AppWaves({ className }: { className?: string }) {
  const { theme } = useTheme();
  const light = theme === 'light';
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden [mask-image:linear-gradient(to_bottom,black_35%,transparent)]',
        className,
      )}
    >
      <GradientWaves
        key={theme}
        className="size-full"
        lightMode={light}
        horizonColor={light ? '#dbe4ff' : '#0a1a5c'}
        waveColor={light ? '#6f8dff' : '#1d3fd6'}
        crestColor={light ? '#c8d6ff' : '#9cc2ff'}
        speed={0.18}
        amplitude={2}
        brightness={1}
        opacity={light ? 0.6 : 0.9}
        grain={0.08}
        quality="low"
        dpr={1}
        intro={false}
        mouseInteraction={false}
        swellOnClick={false}
      />
    </div>
  );
}
