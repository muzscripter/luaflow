import type { EventEmitter } from 'node:events';
import type { Paint } from './tui.js';
import { clip } from './tui.js';

/**
 * A numbered menu, like other agent CLIs: ↑/↓ move, a number key picks straight away, Enter
 * picks the highlighted one, Esc or Ctrl+C means "no answer". While it is open, readline's own
 * key handling is set aside so the keys don't end up in the input line.
 */

export interface Choice {
  label: string;
  hint?: string;
}

export function choiceLines(
  choices: Choice[],
  selected: number,
  paint: Paint,
  indent = '  ',
): string[] {
  return choices.map((choice, index) => {
    const on = index === selected;
    const text = `${index + 1}. ${choice.label}`;
    return `${indent}${on ? paint.accent('❯') : ' '} ${on ? paint.accent(text) : text}${choice.hint ? paint.dim(`  ${choice.hint}`) : ''}`;
  });
}

export interface Key {
  name?: string | undefined;
  sequence?: string | undefined;
  ctrl?: boolean | undefined;
}

export type MenuStep =
  | { kind: 'move'; selected: number }
  | { kind: 'pick'; index: number }
  | { kind: 'cancel' }
  | { kind: 'ignore' };

/** What one key does to a menu of `count` choices with `selected` highlighted. */
export function menuKey(key: Key, selected: number, count: number): MenuStep {
  if ((key.ctrl && key.name === 'c') || key.name === 'escape') return { kind: 'cancel' };
  if (key.name === 'up' || key.name === 'k') {
    return { kind: 'move', selected: (selected - 1 + count) % count };
  }
  if (key.name === 'down' || key.name === 'j' || key.name === 'tab') {
    return { kind: 'move', selected: (selected + 1) % count };
  }
  if (key.name === 'return' || key.name === 'enter') return { kind: 'pick', index: selected };
  const digit = Number(key.sequence);
  if (key.sequence && /^[1-9]$/.test(key.sequence) && digit <= count) {
    return { kind: 'pick', index: digit - 1 };
  }
  return { kind: 'ignore' };
}

/**
 * Shows the menu under the cursor and resolves with the picked index, or null on Esc / Ctrl+C.
 * The menu stays on screen with the pick highlighted; the key hint under it goes.
 */
export function pickChoice(input: {
  /** Where keypress events come from (stdin, with readline's keypress events on). */
  keys: EventEmitter;
  out: { write(text: string): unknown };
  choices: Choice[];
  paint: Paint;
  width: () => number;
  margin?: string;
  /** Gets the menu's final lines, for the agent's repaint after a resize. */
  record?: (line: string) => void;
  /**
   * Gets a function that draws the open menu again on a freshly cleared screen (after a
   * resize), and null once the menu is closed.
   */
  register?: (fresh: (() => void) | null) => void;
}): Promise<number | null> {
  const { keys, out, choices, paint, margin = '' } = input;
  let selected = 0;
  const hint = paint.dim(`  ↑/↓ to move · 1-${choices.length} or Enter to choose · Esc for No`);
  const lines = () =>
    [...choiceLines(choices, selected, paint), hint].map((line) =>
      clip(`${margin}${line}`, input.width()),
    );
  const drawFresh = () => out.write(`${lines().join('\n')}\n`);
  drawFresh();
  input.register?.(drawFresh);
  const rows = choices.length + 1;
  const redraw = (withHint: boolean) => {
    const shown = lines().slice(0, withHint ? rows : choices.length);
    out.write(`\x1b[${rows}A\r\x1b[J${shown.join('\n')}\n`);
  };
  const saved = keys.listeners('keypress');
  keys.removeAllListeners('keypress');
  return new Promise((resolve) => {
    const done = (value: number | null) => {
      keys.off('keypress', onKey);
      for (const listener of saved) keys.on('keypress', listener as (...args: unknown[]) => void);
      input.register?.(null);
      if (value !== null) selected = value;
      redraw(false);
      for (const line of lines().slice(0, choices.length)) input.record?.(line);
      resolve(value);
    };
    const onKey = (_text: string | undefined, key: Key | undefined) => {
      const step = menuKey(key ?? {}, selected, choices.length);
      if (step.kind === 'move') {
        selected = step.selected;
        redraw(true);
      } else if (step.kind === 'pick') done(step.index);
      else if (step.kind === 'cancel') done(null);
    };
    keys.on('keypress', onKey);
  });
}
