'use client';

import Link from 'next/link';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * Liquid glass button: frosted, slightly refracting pill with a lit top edge and a soft inner
 * shadow. Chromium bends the backdrop through an SVG displacement filter; other browsers get the
 * same pill with a plain blur, which still reads as glass. The idea follows the open-source
 * liquid-glass work (e.g. liquid-glass-react, MIT); this is a small rewrite with no dependency.
 */

const SHELL =
  'group/liquid relative isolate inline-flex h-11 items-center justify-center gap-2 overflow-hidden rounded-full px-5 text-sm font-medium text-fg ' +
  'shadow-[inset_0_1px_0_rgb(255_255_255/0.25),inset_0_-1px_0_rgb(255_255_255/0.06),inset_0_-10px_20px_-12px_rgb(0_0_0/0.6),0_0_0_1px_rgb(255_255_255/0.12),0_8px_24px_-8px_rgb(0_0_0/0.7)] ' +
  'bg-white/[0.06] transition-[transform,background-color] duration-200 hover:bg-white/[0.1] active:scale-[0.98] ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand,#2f5bff)] focus-visible:ring-offset-2 focus-visible:ring-offset-bg';

function Layers({ filterId }: { filterId: string }) {
  return (
    <>
      <svg aria-hidden className="absolute size-0">
        <filter id={filterId} x="0%" y="0%" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.012 0.03"
            numOctaves="1"
            seed="4"
            result="noise"
          />
          <feGaussianBlur in="noise" stdDeviation="2" result="soft" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="soft"
            scale="18"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </svg>
      {/* Bent, blurred backdrop. */}
      <span
        aria-hidden
        className="absolute inset-0 -z-10 rounded-[inherit]"
        style={{
          backdropFilter: `url(#${filterId}) blur(6px) saturate(160%)`,
          WebkitBackdropFilter: 'blur(10px) saturate(160%)',
        }}
      />
      {/* Specular sheen across the top half. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-2 top-0 h-1/2 rounded-b-[40%] rounded-t-full bg-gradient-to-b from-white/25 to-transparent opacity-70 transition-opacity group-hover/liquid:opacity-100"
      />
    </>
  );
}

export function LiquidButton({
  className,
  children,
  ...props
}: ComponentProps<'button'> & { children: ReactNode }) {
  const filterId = `liquid-${useId().replace(/:/g, '')}`;
  return (
    <button className={cn(SHELL, className)} {...props}>
      <Layers filterId={filterId} />
      {children}
    </button>
  );
}

export function LiquidLink({
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { children: ReactNode }) {
  const filterId = `liquid-${useId().replace(/:/g, '')}`;
  return (
    <Link className={cn(SHELL, className)} {...props}>
      <Layers filterId={filterId} />
      {children}
    </Link>
  );
}
