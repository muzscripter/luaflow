'use client';

import { useRef, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

/*
 * A light hover tilt. The card's box is measured once on enter, each pointer move writes one
 * transform in the next frame, and the glare is a fixed gradient that only moves; nothing
 * repaints, so hovering stays cheap even over the shader behind the section. Touch and reduced
 * motion get a flat card.
 */

const MAX_DEG = 7;

export function TiltCard({ className, children }: { className?: string; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const glare = useRef<HTMLSpanElement>(null);
  const rect = useRef<DOMRect | null>(null);
  const frame = useRef(0);
  const enabled = useRef(false);

  const apply = (nx: number, ny: number, lifted: boolean) => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = card.current;
      if (!el) return;
      el.style.transform = lifted
        ? `perspective(900px) rotateX(${(-ny * MAX_DEG).toFixed(2)}deg) rotateY(${(nx * MAX_DEG).toFixed(2)}deg) scale(1.02)`
        : '';
      const light = glare.current;
      if (light) {
        light.style.transform = `translate3d(${(nx * 25).toFixed(1)}%, ${(ny * 25).toFixed(1)}%, 0)`;
        light.style.opacity = lifted ? '1' : '0';
      }
    });
  };

  const onEnter = (event: PointerEvent<HTMLDivElement>) => {
    enabled.current =
      event.pointerType === 'mouse' &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!enabled.current) return;
    rect.current = event.currentTarget.getBoundingClientRect();
  };

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = rect.current;
    if (!enabled.current || !box) return;
    const nx = ((event.clientX - box.left) / box.width) * 2 - 1;
    const ny = ((event.clientY - box.top) / box.height) * 2 - 1;
    apply(Math.max(-1, Math.min(1, nx)), Math.max(-1, Math.min(1, ny)), true);
  };

  const onLeave = () => {
    rect.current = null;
    if (enabled.current) apply(0, 0, false);
  };

  return (
    <div onPointerEnter={onEnter} onPointerMove={onMove} onPointerLeave={onLeave}>
      <div
        ref={card}
        className={cn(
          'relative isolate overflow-hidden rounded-2xl shadow-[0_30px_60px_-30px_rgb(0_0_0/0.9)] transition-transform duration-200 ease-out',
          className,
        )}
      >
        {children}
        <span
          ref={glare}
          aria-hidden
          className="pointer-events-none absolute -inset-1/4 bg-[radial-gradient(circle_at_50%_50%,rgb(255_255_255/0.16),transparent_45%)] opacity-0 transition-opacity duration-300"
        />
      </div>
    </div>
  );
}
