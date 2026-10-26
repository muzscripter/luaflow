'use client';

import { useEffect } from 'react';

/**
 * Publishes the pointer position for the spotlight cards: --pxp (0–1 fraction of the width) on
 * <html> for the hue, and --sx/--sy (pixels, card-local) on the hovered .site-spotlight, or on every
 * card of a hovered .site-spotlight-group. One listener for the whole page, written at most once
 * per frame. Renders nothing.
 */
export function PointerTracker() {
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    let x = 0;
    let y = 0;
    let target: Element | null = null;
    const write = () => {
      frame = 0;
      root.style.setProperty('--pxp', (x / Math.max(window.innerWidth, 1)).toFixed(3));
      const group = target?.closest('.site-spotlight-group');
      const cards = group
        ? Array.from(group.querySelectorAll<HTMLElement>('.site-spotlight'))
        : [target?.closest<HTMLElement>('.site-spotlight')];
      for (const card of cards) {
        if (!card) continue;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--sx', `${(x - rect.left).toFixed(1)}px`);
        card.style.setProperty('--sy', `${(y - rect.top).toFixed(1)}px`);
      }
    };
    const onMove = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      target = event.target instanceof Element ? event.target : null;
      if (!frame) frame = requestAnimationFrame(write);
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
