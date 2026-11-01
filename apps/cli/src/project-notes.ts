import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * SHIPLUA.md: the person's own notes for this game (genre, rules like "never touch DataStore
 * keys", naming style), read from the folder shiplua runs in or the nearest parent with one.
 * They go to the model at the start of each conversation as the person's instructions.
 */

export const NOTES_FILE = 'SHIPLUA.md';
/** Enough for real notes; a huge file would eat every reply's credits. */
export const MAX_NOTES = 8_000;

export interface ProjectNotes {
  path: string;
  text: string;
  lines: number;
  truncated: boolean;
}

/** The nearest SHIPLUA.md, at most `levels` folders up; null when there is none. */
export function findNotes(cwd: string, levels = 4): ProjectNotes | null {
  let dir = resolve(cwd);
  for (let i = 0; i <= levels; i++) {
    const path = join(dir, NOTES_FILE);
    if (existsSync(path)) {
      try {
        const raw = readFileSync(path, 'utf8');
        const text = raw.slice(0, MAX_NOTES).trim();
        return {
          path,
          text,
          lines: text ? text.split('\n').length : 0,
          truncated: raw.length > MAX_NOTES,
        };
      } catch {
        return null;
      }
    }
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

/** The text sent with the first message of a conversation. */
export function notesPrompt(notes: ProjectNotes): string {
  return `The person's notes for this game, from ${NOTES_FILE} (their own rules: follow them unless they conflict with safety or approval rules):\n\n${notes.text}`;
}

/** `/memory add <text>`: appends a line to SHIPLUA.md (made in the working folder if needed). */
export function addNote(cwd: string, text: string, existing: ProjectNotes | null): string {
  const path = existing?.path ?? join(resolve(cwd), NOTES_FILE);
  const header = existsSync(path)
    ? ''
    : `# ${NOTES_FILE}\n\nNotes shipLua reads at the start of every chat in this folder.\n\n`;
  const before = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const gap = before && !before.endsWith('\n') ? '\n' : '';
  appendFileSync(path, `${header}${gap}- ${text.replace(/\s+/g, ' ').trim()}\n`);
  return path;
}
