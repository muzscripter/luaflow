'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';

const BrainDemo = dynamic(() => import('./brain-demo').then((m) => m.BrainDemo), {
  ssr: false,
});

/**
 * The home page's Brain demo, loaded only as it nears the screen so its code and animations
 * don't cost anything above the fold. The placeholder keeps its height so nothing jumps.
 */
export function LazyBrainDemo() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || !('IntersectionObserver' in window)) {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref}>{near ? <BrainDemo /> : <div aria-hidden className="min-h-[560px]" />}</div>
  );
}
