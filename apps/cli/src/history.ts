import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * What the person typed before, kept in ~/.shiplua/history (owner-only, newest first, 200
 * lines) so ↑ and Ctrl+R work across sessions. Slash commands are kept too; secrets never reach
 * the prompt, but lines that look like keys are skipped anyway.
 */

export const KEEP = 200;
const file = (home: string) => join(home, 'history');
const LOOKS_SECRET = /\b(sk-ant-|shiplua_|lfs_|slk_)[A-Za-z0-9_-]{8,}/;

export function readHistory(home: string): string[] {
  try {
    return JSON.parse(readFileSync(file(home), 'utf8')) as string[];
  } catch {
    return [];
  }
}

export function addHistory(home: string, history: string[], line: string): string[] {
  const text = line.trim();
  if (!text || LOOKS_SECRET.test(text)) return history;
  const next = [text, ...history.filter((item) => item !== text)].slice(0, KEEP);
  try {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(file(home), JSON.stringify(next), { mode: 0o600 });
  } catch {
    // History is a convenience.
  }
  return next;
}

/** Ctrl+R: the entries containing `query`, newest first. */
export function searchHistory(history: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  return history.filter((item) => !q || item.toLowerCase().includes(q));
}

/** Shown in the input line for a line break inside a message (pasted text, or "\" + Enter). */
export const NEWLINE_MARK = '↵';

/** The message as sent: line-break marks back to real line breaks. */
export function fromInput(line: string): string {
  return line.split(` ${NEWLINE_MARK} `).join('\n').split(NEWLINE_MARK).join('\n');
}
