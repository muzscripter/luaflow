import type { Paint } from './tui.js';

/**
 * The "/" commands of shiplua chat. Typing "/" at the prompt shows this menu under the input
 * line, narrowed as you type; Tab completes, Enter runs. A unique prefix is enough ("/cr").
 */

export interface SlashCommand {
  name: string;
  /** What the menu says next to it. */
  help: string;
  /** Shown after the name in /help, e.g. "[id]". */
  arg?: string;
}

export const SLASH_COMMANDS: readonly SlashCommand[] = [
  { name: '/model', help: 'Which model answers (by plan)', arg: '[name]' },
  { name: '/plan', help: 'Plan first, build after you OK it (on/off)' },
  { name: '/games', help: 'Your games, and pick the one to work on', arg: '[number]' },
  { name: '/features', help: 'What shipLua can do here, and what is locked' },
  { name: '/why', help: 'Ask why, like an analyst (with the numbers)', arg: '[question]' },
  { name: '/watch', help: 'What the status line watches' },
  { name: '/undo', help: 'Undo the last change you applied in Studio' },
  { name: '/resume', help: 'Pick up a past session', arg: '[number]' },
  { name: '/credits', help: 'Credits used and left this month' },
  { name: '/cost', help: 'What this session has used so far' },
  { name: '/doctor', help: 'Check sign-in, Studio, plugin and SDK, with fixes' },
  { name: '/memory', help: 'Your SHIPLUA.md notes for this game', arg: '[add <note>]' },
  { name: '/alerts', help: 'Bell when a long reply ends (on/off)' },
  { name: '/clear', help: 'Start a new conversation' },
  { name: '/help', help: 'All commands' },
  { name: '/exit', help: 'Leave shipLua' },
];

/** Rows the menu may take under the prompt; the prompt keeps this much room free. */
export const MENU_ROWS = 8;

/** The commands that start with what was typed ("/" lists them all). */
export function matching(typed: string): SlashCommand[] {
  const word = typed.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
  if (!word.startsWith('/')) return [];
  return SLASH_COMMANDS.filter((command) => command.name.startsWith(word));
}

export type Resolved =
  | { kind: 'command'; name: string; arg: string }
  | { kind: 'unknown'; typed: string }
  | { kind: 'ambiguous'; options: string[] };

/** "/cr" → /credits; "/quit" → /exit; anything not starting with "/" is not a command. */
export function resolveSlash(input: string): Resolved | null {
  const text = input.trim();
  if (!text.startsWith('/')) return null;
  const [word = '', ...rest] = text.split(/\s+/);
  const arg = rest.join(' ');
  const lower = word.toLowerCase();
  if (lower === '/quit') return { kind: 'command', name: '/exit', arg };
  const exact = SLASH_COMMANDS.find((command) => command.name === lower);
  if (exact) return { kind: 'command', name: exact.name, arg };
  const found = matching(lower);
  if (found.length === 1 && found[0]) return { kind: 'command', name: found[0].name, arg };
  if (found.length > 1) return { kind: 'ambiguous', options: found.map((c) => c.name) };
  return { kind: 'unknown', typed: word };
}

/** readline's Tab completion for "/" commands. */
export function completer(line: string): [string[], string] {
  if (!line.startsWith('/') || line.includes(' ')) return [[], line];
  const found = matching(line).map((command) => `${command.name} `);
  return [found, line];
}

/** The menu rows for what was typed: the first match marked and highlighted, the rest grey. */
export function menuLines(typed: string, paint: Paint, width = 80): string[] {
  const found = matching(typed);
  if (found.length === 0) return [paint.dim('  No command starts with that. /help lists them.')];
  const rows = found.slice(0, MENU_ROWS).map((command, index) => {
    const name = command.name.padEnd(11);
    const help = command.help.slice(0, Math.max(10, width - 16));
    return index === 0
      ? `${paint.accent('›')} ${paint.accent(name)} ${help}`
      : `  ${name} ${paint.dim(help)}`;
  });
  if (found.length > MENU_ROWS)
    rows[MENU_ROWS - 1] = paint.dim(`  … ${found.length - MENU_ROWS + 1} more, keep typing`);
  return rows;
}

export function helpLines(paint: Paint): string[] {
  return SLASH_COMMANDS.map(
    (command) =>
      `  ${paint.strong(`${command.name}${command.arg ? ` ${command.arg}` : ''}`.padEnd(20))} ${paint.dim(command.help)}`,
  );
}

/**
 * /why turns a question into an analyst request: diagnose_game first, outside causes, the math,
 * then next steps one at a time. The question stays the person's own words, marked as data.
 */
export function whyPrompt(question: string): string | null {
  const text = question.trim();
  if (!text) return null;
  return [
    `/why ${text.slice(0, 500)}`,
    'Answer this like a Roblox game analyst for the game I am working on: call diagnose_game with my question first, say what you check as you go, quote the math, look at outside causes, then offer the next steps one at a time and change nothing until I say yes.',
  ].join('\n');
}
