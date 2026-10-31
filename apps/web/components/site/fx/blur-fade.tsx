'use client';

// Adapted from Magic UI's Blur Fade (https://magicui.design/docs/components/blur-fade, MIT).
// Changes: plain CSS transitions and one IntersectionObserver instead of the motion library (keeps
// ~50 KB of script off the marketing pages), and the blur only where it is cheap: fine pointers,
// motion allowed, not Brave (see .site-blur-fade in globals.css).

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Direction = 'up' | 'down' | 'left' | 'right';

interface BlurFadeProps {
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
}: BlurFadeProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(!inView);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    if (!('IntersectionObserver' in window)) {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: '-50px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown]);
  const distance = direction === 'right' || direction === 'down' ? -offset : offset;
  const style = {
    '--bf-x': direction === 'left' || direction === 'right' ? `${distance}px` : '0px',
    '--bf-y': direction === 'up' || direction === 'down' ? `${distance}px` : '0px',
    '--bf-blur': blur,
    '--bf-duration': `${duration}s`,
    '--bf-delay': `${0.04 + delay}s`,
  } as CSSProperties;
  return (
    <div
      ref={ref}
      style={style}
      data-shown={shown ? '' : undefined}
      className={cn('site-blur-fade', className)}
    >
      {children}
    </div>
  );
}
