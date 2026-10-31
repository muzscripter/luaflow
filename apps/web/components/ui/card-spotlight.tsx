'use client';

/*
 * Card Spotlight, from Aceternity UI (https://ui.aceternity.com/components/card-spotlight).
 * Changes for ShipLua:
 * - `cn` from '@/lib/cn'.
 * - Colours come from theme tokens (bg-surface, border-line, --spotlight) instead of bg-black and
 *   neutral-800, because this project replaces Tailwind's palette and the card has to work in
 *   light mode too.
 * - The source fills the spotlight with an animated dot canvas (three.js). That read as grain on
 *   the dashboard, so the spotlight is a plain soft glow that follows the pointer, with a faint
 *   ring at the edge. No canvas, nothing to load, and reduced motion only drops the fade.
 * - Keyboard focus inside the card lights it like a hover.
 */

import { useMotionValue, motion, useMotionTemplate } from 'motion/react';
import React, { type MouseEvent as ReactMouseEvent } from 'react';
import { cn } from '@/lib/cn';

export const CardSpotlight = ({
  children,
  radius = 350,
  color = 'var(--spotlight)',
  className,
  ...props
}: {
  radius?: number;
  color?: string;
  children: React.ReactNode;
} & React.HTMLAttributes<HTMLDivElement>) => {
  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  function handleMouseMove({ currentTarget, clientX, clientY }: ReactMouseEvent<HTMLDivElement>) {
    const { left, top } = currentTarget.getBoundingClientRect();

    mouseX.set(clientX - left);
    mouseY.set(clientY - top);
  }

  const glow = useMotionTemplate`
            radial-gradient(
              ${radius}px circle at ${mouseX}px ${mouseY}px,
              ${color},
              transparent 70%
            )
          `;
  return (
    <div
      className={cn(
        'group/spotlight relative rounded-md border border-line bg-surface [background-image:var(--glass-sheen)] p-10',
        className,
      )}
      onMouseMove={handleMouseMove}
      {...props}
    >
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -inset-px z-0 rounded-[inherit] opacity-0 transition duration-300 motion-reduce:transition-none group-hover/spotlight:opacity-100 group-focus-within/spotlight:opacity-100"
        style={{ backgroundImage: glow }}
      />
      {children}
    </div>
  );
};
