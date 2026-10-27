import { createContext, useContext, useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** True when the user asked for less motion. Server renders assume reduced (no animation). */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => true,
  );
}

/** Whether chart series should animate in. */
export const useChartAnimation = () => !usePrefersReducedMotion();

/**
 * The height a chart should take. ChartFrame provides its height; in the focus dialog it
 * provides '100%' so the chart fills the viewport.
 */
export const ChartHeightContext = createContext<number | '100%' | undefined>(undefined);

export function useChartHeight(explicit: number | undefined, fallback = 200): number | '100%' {
  const fromFrame = useContext(ChartHeightContext);
  if (fromFrame === '100%') {
    return fromFrame;
  }
  return explicit ?? fromFrame ?? fallback;
}
