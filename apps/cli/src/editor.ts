import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * "e" on a proposed change: opens the new text in the person's editor ($VISUAL, $EDITOR, else
 * Notepad on Windows and nano or vi elsewhere), waits for it to close, and returns what they
 * saved. The temporary file is removed afterwards. Null when the editor could not start.
 */

export function editorCommand(env: NodeJS.ProcessEnv = process.env): string[] {
  const chosen = (env.VISUAL ?? env.EDITOR ?? '').trim();
  if (chosen) return chosen.split(/\s+/);
  if (process.platform === 'win32') return ['notepad'];
  return [spawnSync('which', ['nano']).status === 0 ? 'nano' : 'vi'];
}

export function editText(text: string, name = 'change.luau', run = spawnSync): string | null {
  const dir = mkdtempSync(join(tmpdir(), 'shiplua-edit-'));
  const file = join(dir, name.replace(/[^\w.-]/g, '_'));
  try {
    writeFileSync(file, text);
    const [command = 'vi', ...args] = editorCommand();
    const result = run(command, [...args, file], { stdio: 'inherit' });
    if (result.error || result.status !== 0) return null;
    const saved = readFileSync(file, 'utf8');
    // Editors add a final line break; keep the text's own ending.
    return !text.endsWith('\n') && saved.endsWith('\n') ? saved.replace(/\r?\n$/, '') : saved;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
