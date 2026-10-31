'use client';

import 'lenis/dist/lenis.css';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { isBrave } from './browser';

/**
 * Wheel scrolling with gentle inertia on the marketing pages (Lenis, MIT). Off for reduced motion
 * and on touch, where native scrolling already feels right, and in Brave, where it stutters. In-page links glide to their target,
 * and scrollable panels inside the page (consoles, code) keep their own scrolling.
 */
export function SmoothScroll() {
  const pathname = usePathname();
  useEffect(() => {
    // Brave: mark the page so CSS can drop costly blurs, and keep native scrolling there.
    if (isBrave()) document.documentElement.dataset.browser = 'brave';
    // The sticky interactive sphere needs native scrolling; touch keeps browser pan gestures.
    if (
      pathname === '/experiences' ||
      window.matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse), (hover: none)')
        .matches ||
      navigator.maxTouchPoints > 0 ||
      isBrave()
    )
      return;
    // Loaded only where it runs, so phones and Brave never download or parse it.
    let lenis: { destroy(): void } | null = null;
    let cancelled = false;
    void import('lenis').then(({ default: Lenis }) => {
      if (cancelled) return;
      lenis = new Lenis({
        autoRaf: true,
        anchors: { offset: -64 },
        lerp: 0.12,
        allowNestedScroll: true,
      });
    });
    return () => {
      cancelled = true;
      lenis?.destroy();
    };
  }, [pathname]);
  return null;
}
