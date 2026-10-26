'use client';

import { useRef, type ComponentProps, type PointerEvent } from 'react';
import { cn } from '@/lib/cn';

/*
 * Cursor-tracked light on a card, adapted from the glare in 21st.dev "Glare Card" by manuarora700
 * (https://21st.dev/@manuarora700/components/glare-card), the effect on Linear's site. The rainbow
 * foil and tilt are left out: only a soft white light inside the card and a brighter rim that
 * follow the pointer. Nothing moves on touch screens, and positions are written straight to CSS
 * variables, so React does not re-render on pointer moves.
 */
export function Spotlight({ className, children, ...props }: ComponentProps<'div'>) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse') return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty('--spot-x', `${x}px`);
      el.style.setProperty('--spot-y', `${y}px`);
    });
  }

  return (
    <div
      ref={ref}
      onPointerMove={onPointerMove}
      className={cn('group/spot relative isolate', className)}
      {...props}
    >
      {children}
      {/* Light on the surface. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100 motion-reduce:hidden"
        style={{
          background:
            'radial-gradient(420px circle at var(--spot-x, 50%) var(--spot-y, 0%), rgb(255 255 255 / 0.06), transparent 60%)',
        }}
      />
      {/* Brighter rim where the light is, cut to a 1px ring with a mask. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] p-px opacity-0 transition-opacity duration-300 group-hover/spot:opacity-100 motion-reduce:hidden"
        style={{
          background:
            'radial-gradient(260px circle at var(--spot-x, 50%) var(--spot-y, 0%), rgb(255 255 255 / 0.35), transparent 70%)',
          WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
        }}
      />
    </div>
  );
}
