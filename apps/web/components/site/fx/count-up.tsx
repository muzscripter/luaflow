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
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!('IntersectionObserver' in window)) return;
    const final = formatCount(value, format, decimals);
    el.textContent = formatCount(0, format, decimals);
    let frame = 0;
    let timer = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 4);
        el.textContent = t < 1 ? formatCount(value * eased, format, decimals) : final;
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
