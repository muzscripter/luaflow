/*
 * Keyboard shortcuts on every page. "g" then a letter jumps to a page (like Linear and GitHub);
 * "?" shows the list. The global ⌘ shortcuts live in the shell layout; this file lists them too
 * so the sheet stays complete.
 */

export interface GoShortcut {
  key: string;
  label: string;
  /** Studio path, passed to the org's href(). '' is Home. */
  path: string;
}

export const GO_SHORTCUTS: readonly GoShortcut[] = [
  { key: 'h', label: 'Home', path: '' },
  { key: 'g', label: 'Games', path: '/experiences' },
  { key: 'i', label: 'Inbox', path: '/inbox' },
  { key: 'a', label: 'AI', path: '/ai' },
  { key: 'n', label: 'Agents', path: '/agents' },
  { key: 't', label: 'Tasks', path: '/tasks' },
  { key: 'u', label: 'Updates', path: '/updates' },
  { key: 'm', label: 'Market', path: '/market' },
  { key: 's', label: 'Settings', path: '/settings' },
];

export const GLOBAL_SHORTCUTS: readonly { keys: string[]; label: string }[] = [
  { keys: ['⌘', 'K'], label: 'Search, commands, and ask about a chart' },
  { keys: ['⌘', 'J'], label: 'Open or close the Brain panel' },
  { keys: ['⌘', '\\'], label: 'Focus mode' },
  { keys: ['['], label: 'Collapse the sidebar' },
  { keys: ['?'], label: 'Show these shortcuts' },
];

/** How long after "g" the second key still counts. */
export const SEQUENCE_MS = 1200;

/**
 * Feed keys in; returns the shortcut a "g x" pair completes, else null. `pending` is when "g"
 * was pressed, or null.
 */
export function readGo(
  key: string,
  at: number,
  pending: number | null,
): { pending: number | null; go: GoShortcut | null } {
  if (pending !== null && at - pending <= SEQUENCE_MS) {
    return { pending: null, go: GO_SHORTCUTS.find((s) => s.key === key) ?? null };
  }
  return { pending: key === 'g' ? at : null, go: null };
}
