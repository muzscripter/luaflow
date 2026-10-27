'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

/*
 * The shell's layout state: sidebar expanded or an icon rail, its width, the AI panel and focus
 * mode. Remembered on this browser, so the app opens the way you left it.
 */

const KEY = 'lf:shell';

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 340;
export const SIDEBAR_DEFAULT = 240;
export const SIDEBAR_RAIL = 52;
export const AI_MIN = 320;
export const AI_MAX = 640;
export const AI_DEFAULT = 400;

interface Saved {
  collapsed: boolean;
  sidebarWidth: number;
  aiOpen: boolean;
  aiWidth: number;
}

const DEFAULTS: Saved = {
  collapsed: false,
  sidebarWidth: SIDEBAR_DEFAULT,
  aiOpen: false,
  aiWidth: AI_DEFAULT,
};

interface ShellLayout extends Saved {
  /**
   * Sidebar, AI panel and banners hidden: the page under its top bar, which keeps the way out.
   * Not remembered across visits.
   */
  focus: boolean;
  paletteOpen: boolean;
  /** A question to start in the AI panel, handed over by the palette. */
  agentPrompt: string | null;
  setCollapsed: (value: boolean) => void;
  toggleSidebar: () => void;
  setSidebarWidth: (value: number) => void;
  setAiOpen: (value: boolean) => void;
  toggleAi: () => void;
  setAiWidth: (value: number) => void;
  setFocus: (value: boolean) => void;
  toggleFocus: () => void;
  setPaletteOpen: (value: boolean) => void;
  askAgent: (text: string) => void;
  takeAgentPrompt: () => string | null;
}

const ShellLayoutContext = createContext<ShellLayout | null>(null);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function read(): Saved {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null;
    if (!saved) return DEFAULTS;
    return {
      collapsed: saved.collapsed === true,
      sidebarWidth: clamp(Number(saved.sidebarWidth) || SIDEBAR_DEFAULT, SIDEBAR_MIN, SIDEBAR_MAX),
      aiOpen: saved.aiOpen === true,
      aiWidth: clamp(Number(saved.aiWidth) || AI_DEFAULT, AI_MIN, AI_MAX),
    };
  } catch {
    return DEFAULTS;
  }
}

/** True when the key press came from somewhere you type, so single-key shortcuts stay out. */
export function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return Boolean(
    target?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]'),
  );
}

export function ShellLayoutProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [focus, setFocus] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [agentPrompt, setAgentPrompt] = useState<string | null>(null);

  useEffect(() => {
    setSaved(read());
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      // non-essential
    }
  }, [saved, loaded]);

  const patch = useCallback((next: Partial<Saved>) => setSaved((s) => ({ ...s, ...next })), []);

  // Shortcuts that work on every page: ⌘K palette, [ sidebar, ⌘J agent, ⌘\ focus.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && !event.altKey && key === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      } else if (mod && !event.altKey && key === 'j') {
        event.preventDefault();
        setSaved((s) => ({ ...s, aiOpen: !s.aiOpen }));
      } else if (mod && key === '\\') {
        event.preventDefault();
        setFocus((value) => !value);
      } else if (!mod && !event.altKey && event.key === '[' && !isTyping(event)) {
        event.preventDefault();
        setSaved((s) => ({ ...s, collapsed: !s.collapsed }));
      } else if (event.key === 'Escape' && !isTyping(event)) {
        setFocus(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const value = useMemo<ShellLayout>(
    () => ({
      ...saved,
      focus,
      paletteOpen,
      agentPrompt,
      setCollapsed: (collapsed) => patch({ collapsed }),
      toggleSidebar: () => setSaved((s) => ({ ...s, collapsed: !s.collapsed })),
      setSidebarWidth: (width) =>
        patch({ sidebarWidth: clamp(Math.round(width), SIDEBAR_MIN, SIDEBAR_MAX) }),
      setAiOpen: (aiOpen) => patch({ aiOpen }),
      toggleAi: () => setSaved((s) => ({ ...s, aiOpen: !s.aiOpen })),
      setAiWidth: (width) => patch({ aiWidth: clamp(Math.round(width), AI_MIN, AI_MAX) }),
      setFocus,
      toggleFocus: () => setFocus((v) => !v),
      setPaletteOpen,
      askAgent: (text) => {
        setAgentPrompt(text);
        setFocus(false);
        patch({ aiOpen: true });
      },
      takeAgentPrompt: () => {
        const text = agentPrompt;
        if (text !== null) setAgentPrompt(null);
        return text;
      },
    }),
    [saved, focus, paletteOpen, agentPrompt, patch],
  );

  return <ShellLayoutContext.Provider value={value}>{children}</ShellLayoutContext.Provider>;
}

export function useShellLayout(): ShellLayout {
  const value = useContext(ShellLayoutContext);
  if (!value) throw new Error('useShellLayout outside ShellLayoutProvider');
  return value;
}
