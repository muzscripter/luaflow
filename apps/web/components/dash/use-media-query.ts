import { useSyncExternalStore } from 'react';

/** Whether a media query matches. The server and first paint use `serverValue`. */
export function useMediaQuery(query: string, serverValue = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** Tailwind's lg breakpoint. */
export const LG_QUERY = '(min-width: 64rem)';
