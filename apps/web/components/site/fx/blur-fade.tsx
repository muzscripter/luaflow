'use client';

// Adapted from Magic UI's Blur Fade (https://magicui.design/docs/components/blur-fade, MIT).
// Changes: reduced motion is handled in CSS (no server/client mismatch) and the AnimatePresence
// wrapper is dropped, since nothing here exits.

import { motion, useInView, type MotionProps, type Variants } from 'motion/react';
import { useRef, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Direction = 'up' | 'down' | 'left' | 'right';

interface BlurFadeProps extends MotionProps {
  children: ReactNode;
  className?: string;
  duration?: number;
  delay?: number;
  /** Distance travelled in pixels. */
  offset?: number;
  direction?: Direction;
  /** Wait until scrolled into view instead of animating on mount. */
  inView?: boolean;
  blur?: string;
}

export function BlurFade({
  children,
  className,
  duration = 0.5,
  delay = 0,
  offset = 8,
  direction = 'up',
  inView = true,
  blur = '6px',
  ...props
}: BlurFadeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: '-50px' });
  const axis = direction === 'left' || direction === 'right' ? 'x' : 'y';
  const start = direction === 'right' || direction === 'down' ? -offset : offset;
  const variants: Variants = {
    hidden: { [axis]: start, opacity: 0, filter: `blur(${blur})` },
    visible: { [axis]: 0, opacity: 1, filter: 'blur(0px)' },
  };

  return (
    <motion.div
      ref={ref}
      initial="hidden"
      animate={!inView || seen ? 'visible' : 'hidden'}
      variants={variants}
      transition={{ delay: 0.04 + delay, duration, ease: 'easeOut' }}
      className={cn(
        'motion-reduce:!opacity-100 motion-reduce:![filter:none] motion-reduce:![transform:none]',
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}
