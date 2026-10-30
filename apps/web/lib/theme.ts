'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { THEME_KEY as KEY, themeCookie } from './theme-script';

/*
 * The dashboard's light or dark look, chosen per browser. The choice is stored in localStorage
 * and applied to <html data-theme> before first paint by THEME_SCRIPT (see app/layout.tsx), so
 * the page never flashes the wrong colours. The marketing site has no data-theme and stays dark.
 */

export type ThemeChoice = 'system' | 'light' | 'classic' | 'dark';
export type Theme = 'light' | 'dark';

const EVENT = 'lf:theme';

function readChoice(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'light' || value === 'classic' || value === 'system' ? value : 'dark';
  } catch {
    return 'dark';
  }
}

function resolve(choice: ThemeChoice): Theme {
  if (choice === 'classic') return 'light';
  if (choice !== 'system') return choice;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

/** "Classic blue" is the light theme plus a palette flag (blue frame and sidebar). */
function apply(choice: ThemeChoice) {
  const { dataset } = document.documentElement;
  dataset.theme = resolve(choice);
  if (choice === 'classic') dataset.palette = 'classic';
  else delete dataset.palette;
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia('(prefers-color-scheme: light)');
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  media.addEventListener('change', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
    media.removeEventListener('change', onChange);
  };
}

export function useTheme(): {
  choice: ThemeChoice;
  theme: Theme;
  setChoice: (choice: ThemeChoice) => void;
} {
  const choice = useSyncExternalStore(subscribe, readChoice, () => 'dark' as const);
  const theme = useSyncExternalStore(
    subscribe,
    () => resolve(readChoice()),
    () => 'dark' as const,
  );
  const setChoice = useCallback((next: ThemeChoice) => {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // Storage off: the choice lasts for this page only.
    }
    // The server reads the cookie to render the next page in this theme from the first paint.
    document.cookie = themeCookie(next);
    apply(next);
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { choice, theme, setChoice };
}

/**
 * Keeps <html data-theme> in step while a dashboard page is open, and removes it on the way out
 * so the marketing site keeps its own look after a client-side navigation.
 */
export function ThemeController() {
  const { choice, theme } = useTheme();
  useEffect(() => {
    // Read the saved choice, not `theme`: while hydrating, `theme` is the server's guess ("dark"),
    // and writing it would flip a light page (and only part of it) until the next render.
    apply(readChoice());
    // `choice` and `theme` are the triggers: classic and light share a theme but differ in palette.
  }, [choice, theme]);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.theme;
      delete document.documentElement.dataset.palette;
    },
    [],
  );
  return null;
}
