'use client';

import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { useEffect } from 'react';
import { isBrave } from './browser';

/**
 * Wheel scrolling with gentle inertia on the marketing pages (Lenis, MIT). Off for reduced motion
 * and on touch, where native scrolling already feels right, and in Brave, where it stutters. In-page links glide to their target,
 * and scrollable panels inside the page (consoles, code) keep their own scrolling.
 */
export function SmoothScroll() {
  useEffect(() => {
    // Brave: mark the page so CSS can drop costly blurs, and keep native scrolling there.
    if (isBrave()) document.documentElement.dataset.browser = 'brave';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || isBrave()) return;
    const lenis = new Lenis({
      autoRaf: true,
      anchors: { offset: -64 },
      lerp: 0.12,
      allowNestedScroll: true,
    });
    return () => lenis.destroy();
  }, []);
  return null;
}
