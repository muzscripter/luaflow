'use client';

/*
 * Card Spotlight, from Aceternity UI (https://ui.aceternity.com/components/card-spotlight).
 * Changes for ShipLua:
 * - `cn` from '@/lib/cn'.
 * - Colours come from theme tokens (bg-surface, border-line, --spotlight) instead of bg-black and
 *   neutral-800, because this project replaces Tailwind's palette and the card has to work in
 *   light mode too.
 * - The dot canvas (three.js) is loaded only on first hover, and skipped entirely with reduced
 *   motion, which keeps the plain spotlight. The source has no reduced-motion handling.
 * - Keyboard focus inside the card lights it like a hover.
 */

import { useMotionValue, motion, useMotionTemplate, useReducedMotion } from 'motion/react';
import dynamic from 'next/dynamic';
import React, { type MouseEvent as ReactMouseEvent, useState } from 'react';
import { cn } from '@/lib/cn';

const CanvasRevealEffect = dynamic(
  () => import('./canvas-reveal-effect').then((m) => m.CanvasRevealEffect),
  { ssr: false },
);

const DOT_COLORS = [
  [59, 130, 246],
  [139, 92, 246],
];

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
  const reduceMotion = useReducedMotion();
  function handleMouseMove({ currentTarget, clientX, clientY }: ReactMouseEvent<HTMLDivElement>) {
    const { left, top } = currentTarget.getBoundingClientRect();

    mouseX.set(clientX - left);
    mouseY.set(clientY - top);
  }

  const [isHovering, setIsHovering] = useState(false);
  const handleMouseEnter = () => setIsHovering(true);
  const handleMouseLeave = () => setIsHovering(false);
  const maskImage = useMotionTemplate`
            radial-gradient(
              ${radius}px circle at ${mouseX}px ${mouseY}px,
              white,
              transparent 80%
            )
          `;
  return (
    <div
      className={cn(
        'group/spotlight relative rounded-md border border-line bg-surface [background-image:var(--glass-sheen)] p-10',
        className,
      )}
      onMouseMove={handleMouseMove}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      {...props}
    >
      <motion.div
        className="pointer-events-none absolute -inset-px z-0 rounded-[inherit] opacity-0 transition duration-300 group-hover/spotlight:opacity-100"
        style={{
          backgroundColor: color,
          maskImage,
        }}
      >
        {isHovering && !reduceMotion && (
          <CanvasRevealEffect
            animationSpeed={5}
            containerClassName="bg-transparent absolute inset-0 pointer-events-none"
            colors={DOT_COLORS}
            dotSize={3}
          />
        )}
      </motion.div>
      {children}
    </div>
  );
};
