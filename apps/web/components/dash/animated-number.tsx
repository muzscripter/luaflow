'use client';

import { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from './charts/motion';

const DURATION = 700;

/**
 * A number that glides from its last value to the new one when it changes (a live count ticking),
 * and counts up a little on first show. Reduced motion shows the value at once. Screen readers
 * always get the final value.
 */
export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString('en'),
  className,
}: {
  value: number;
  format?: (value: number) => string;
  className?: string;
}) {
  const reduce = usePrefersReducedMotion();
  const [shown, setShown] = useState(value);
  /** What is on screen now, so a change mid-glide starts from there. */
  const current = useRef<number | null>(null);

  useEffect(() => {
    if (reduce) {
      setShown(value);
      current.current = value;
      return;
    }
    // First show: start from 90% so the number never flashes zero.
    const start = current.current ?? value * 0.9;
    if (start === value) return;
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / DURATION);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = start + (value - start) * eased;
      current.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, reduce]);

  return (
    <span className={className}>
      <span aria-hidden className="tabular-nums">
        {format(shown)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
