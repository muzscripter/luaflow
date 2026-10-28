'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/** Layouts persist between routes, including the app's independent scroll container. */
export function ScrollReset() {
  const pathname = usePathname();
  useEffect(() => {
    const reset = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.getElementById('app-panel')?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    const restore = () => {
      reset();
      if (window.location.hash) {
        try {
          document
            .getElementById(decodeURIComponent(window.location.hash.slice(1)))
            ?.scrollIntoView({ behavior: 'instant' });
        } catch {
          /* Malformed fragments still start at the top. */
        }
      }
    };
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  return null;
}
