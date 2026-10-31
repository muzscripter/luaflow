'use client';

import { useEffect, useRef } from 'react';

/*
 * A number that counts up from zero the first time it scrolls into view. The server renders the
 * final text, so without JavaScript or with reduced motion the real value simply shows. Frames
 * write textContent directly; React never re-renders while it counts.
 */

export type CountFormat = 'compact' | 'integer' | 'decimal' | 'percent' | 'minutes';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-US');

export function formatCount(value: number, format: CountFormat, decimals = 1): string {
  switch (format) {
    case 'compact':
      return compact.format(value);
    case 'integer':
      return integer.format(Math.round(value));
    case 'decimal':
      return value.toFixed(decimals);
    case 'percent':
      return `${value.toFixed(decimals)}%`;
    case 'minutes':
      return `${Math.round(value)}m`;
  }
}

export function CountUp({
  value,
  format,
  decimals,
  delay = 0,
  duration = 1400,
  className,
}: {
  value: number;
  format: CountFormat;
  decimals?: number;
  /** Milliseconds to wait after it comes into view, to line up with an entrance animation. */
  delay?: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    // Touch devices show the final number at once: the count repaints the largest text on the
    // page for nearly two seconds, which phones pay for in paint time and LCP.
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches)
      return;
    if (!('IntersectionObserver' in window)) return;
    const final = formatCount(value, format, decimals);
    // Keep the SSR final value visible — never paint 0 before the animation starts.
    el.textContent = final;
    let frame = 0;
    let timer = 0;
    const run = () => {
      // Animate from the final value's neighbourhood so the mockup never flashes zero.
      const from = value;
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 4);
        // Ease from ~92% of the final up to 100% — readable throughout.
        const current = from * (0.92 + 0.08 * eased);
        el.textContent = t < 1 ? formatCount(current, format, decimals) : final;
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        timer = window.setTimeout(run, delay);
      },
      { rootMargin: '0px 0px -5% 0px' },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      el.textContent = final;
    };
  }, [value, format, decimals, delay, duration]);

  return (
    <span ref={ref} className={className}>
      {formatCount(value, format, decimals)}
    </span>
  );
}
