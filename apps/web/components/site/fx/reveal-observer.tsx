'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Shows each .site-reveal (or .site-stagger) element once, the first time it scrolls into view, by setting
 * data-shown. Replaces a scroll-driven CSS animation that recalculated styles on every scroll
 * frame. Rescans on navigation. Renders nothing.
 */
export function RevealObserver() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute('data-shown', '');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    const viewport = window.innerHeight;
    for (const element of document.querySelectorAll(
      '.site-reveal:not([data-shown]), .site-stagger:not([data-shown])',
    )) {
      // Children of a stagger block arrive one after another (--i sets each one's delay).
      if (element.classList.contains('site-stagger')) {
        Array.from(element.children).forEach((child, index) => {
          if (child instanceof HTMLElement) child.style.setProperty('--i', String(index));
        });
      }
      // Already on screen: show it now, so nothing flashes when the hidden state switches on.
      const { top, bottom } = element.getBoundingClientRect();
      if (top < viewport && bottom > 0) element.setAttribute('data-shown', '');
      else observer.observe(element);
    }
    root.setAttribute('data-reveal', '');
    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
