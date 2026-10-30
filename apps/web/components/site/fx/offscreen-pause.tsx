'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Endless decorative animations on marketing pages; paused while scrolled out of view. */
const SELECTOR = '.site-marquee, .connect-beam, [data-pause-offscreen]';

/** Marks animated decorations `data-offscreen` when off screen; CSS pauses them (globals.css). */
export function OffscreenPause() {
  const pathname = usePathname();
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) delete (entry.target as HTMLElement).dataset.offscreen;
        else (entry.target as HTMLElement).dataset.offscreen = '';
      }
    });
    document.querySelectorAll(SELECTOR).forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [pathname]);
  return null;
}
